import type { CrossSection, Manifold, Vec2 } from 'manifold-3d'
import type { Ink, PrintModel, Shape } from './model'
import { Arena, loadManifold, type Wasm } from './manifold'
import { INKS, normalizeColor, PrintExportError, validateModel } from './validate'
import {
  filamentPlan,
  ROLE_NAMES,
  ROLES,
  type Filament,
  type FilamentVolume,
  type Role,
} from './materials'

/**
 * Noise tolerance in mm. Art is closed (grow, shrink) then opened (shrink, grow) by this radius:
 * hairline gaps and slivers under 2 × SLIVER disappear, art within 2 × SLIVER of the card edge
 * snaps to it, shapes that only touch at a point (diagonal QR modules) are pulled ~8 µm apart so
 * every edge stays 2-manifold, and convex art corners are rounded by an invisible 10 µm.
 */
export const SLIVER = 0.01
/** Vertices closer than this to the line through their neighbours are dropped (mm). */
export const SIMPLIFY = 1e-4
/** Maximum chord deviation of the card's rounded corners (mm). */
export const ARC_TOLERANCE = 0.005
/** Engraved multicolor cards print the pocket floors in the ink color, this deep (mm). */
export const ENGRAVED_INK_DEPTH = 0.6

/**
 * Width of the band just outside the card that art is cleaned together with. Art and land are
 * then cut by the exact card outline, so every slab shares the same edge vertices: rounding the
 * card corners again (even by nanometres) would leave float32-sized steps between slabs.
 */
const EDGE_BAND = 0.25
const ROUND_SEGMENTS = 8
const MITER_LIMIT = 4
const Z_EPS = 1e-7

export interface MeshData {
  /** x, y, z per vertex in mm, card front facing +z, card bottom at z = 0. */
  positions: Float32Array
  /** Three vertex indices per triangle, counter-clockwise seen from outside. */
  indices: Uint32Array
}

export interface Body {
  name: string
  roles: Role[]
  filament: number
  color: string
  mesh: MeshData
}

export interface PrintGeometry {
  filaments: Filament[]
  bodies: Body[]
}

/** merged: one solid; role: a body per base/text/accent; filament: roles sharing a color merged. */
export type Grouping = 'merged' | 'role' | 'filament'

interface Layer {
  region: CrossSection
  z0: number
  z1: number
}

type Region = CrossSection | null

async function withBuilder<T>(model: PrintModel, read: (builder: Builder) => T) {
  const wasm = await loadManifold()
  const arena = new Arena()
  try {
    return read(new Builder(wasm, arena, model))
  } finally {
    arena.dispose()
  }
}

export function buildGeometry(model: PrintModel, grouping: Grouping): Promise<PrintGeometry> {
  return withBuilder(model, (builder) => builder.build(grouping))
}

export async function measureFilaments(model: PrintModel): Promise<FilamentVolume[]> {
  validateModel(model, '3mf')
  return withBuilder(model, (builder) => builder.volumes())
}

/** Estimate where a line of constant width can't fit on the top layer.
 * This tests the same clipped, cleaned regions used to build the solids.
 * Each returned shape is independently filled, in card coordinates (y down).
 * It deliberately leaves actual toolpath generation to the slicer. */
export async function checkDetails(model: PrintModel, lineWidth: number): Promise<Shape[]> {
  validateModel(model, '3mf')
  if (!Number.isFinite(lineWidth) || lineWidth < 0.05 || lineWidth > 2)
    throw new PrintExportError('Choose a line width from 0.05 to 2 mm.')
  const wasm = await loadManifold()
  const arena = new Arena()
  try {
    const regions = new Builder(wasm, arena, model).topLayer()
    const highlights: Shape[] = []
    // Allow a few microns for numeric noise and the edge cleanup pass.
    const r = lineWidth * 0.5 - 0.002
    // Work per island so a broad neighbour cannot conceal a loose dot.
    const islands = (region: CrossSection) => region.decompose().map((part) => arena.keep(part))
    const mark = (region: CrossSection) => {
      highlights.push(
        region.toPolygons().map((ring) => ring.map(([x, y]) => [x, model.height - y])),
      )
    }
    for (const region of regions.flatMap(islands)) {
      // Inset for possible line centres, then grow to cover printable ink.
      // A small extra reach leaves ordinary square corners unmarked, even
      // though a perfectly round bead can't quite reach their tips.
      const centres = arena.keep(region.offset(-r, 'Round', MITER_LIMIT, 24))
      if (centres.isEmpty()) {
        mark(region)
        continue
      }
      const cover = arena.keep(centres.offset(r * 1.43, 'Round', MITER_LIMIT, 24))
      const lost = arena.keep(region.subtract(cover))
      for (const part of islands(lost)) {
        // Ignore a tiny clipped tip on an otherwise printable shape. Keep
        // long hairlines and isolated marks regardless of their area.
        const { min, max } = part.bounds()
        if (Math.hypot(max[0] - min[0], max[1] - min[1]) >= lineWidth * 0.75) mark(part)
      }
    }
    return highlights
  } finally {
    arena.dispose()
  }
}

class Builder {
  private readonly CS: Wasm['CrossSection']
  private readonly t: number
  private readonly r: number
  private readonly card: CrossSection
  /** Card grown by EDGE_BAND: art is clipped to this before cleaning. */
  private readonly bounds: CrossSection
  /** bounds − card: stands in for "outside the card" while cleaning. */
  private readonly edge: CrossSection

  constructor(
    private readonly wasm: Wasm,
    private readonly arena: Arena,
    private readonly model: PrintModel,
  ) {
    this.CS = wasm.CrossSection
    this.t = model.thickness
    this.r = model.relief
    const { width: w, height: h } = model
    const radius = Math.min(Math.max(model.radius, 0), w / 2, h / 2)
    const b = EDGE_BAND
    this.card = this.keep(new this.CS([roundedRect(0, 0, w, h, radius)]))
    this.bounds = this.keep(new this.CS([roundedRect(-b, -b, w + 2 * b, h + 2 * b, radius + b)]))
    this.edge = this.keep(this.bounds.subtract(this.card))
  }

  private inkRegions() {
    return Object.fromEntries(
      INKS.map((ink) => [ink, this.artRegion(this.model.art?.[ink] ?? [])]),
    ) as Record<Ink, Region>
  }

  /** Integrate the actual 3MF cross sections without triangulating the solids.
   * Each slab has constant area and roles are already disjoint. */
  volumes(): FilamentVolume[] {
    const inks = this.inkRegions()
    const layers =
      this.model.mode === 'single'
        ? { base: this.monoLayers(inks), text: [], accent: [] }
        : this.multiLayers(inks)
    const present = ROLES.filter((role) => layers[role].length > 0)
    return filamentPlan(this.model, present).map((slot) => ({
      ...slot,
      volume: slot.roles
        .flatMap((role) => layers[role])
        .reduce((sum, { region, z0, z1 }) => sum + region.area() * (z1 - z0), 0),
    }))
  }

  /** At the top of an engraving only the material between cuts prints.
   * Inlays include both the base and the colored inserts. A shared spool
   * can span adjacent patches of the same color. */
  topLayer(): CrossSection[] {
    const inks = this.inkRegions()
    const top = this.model.finish === 'raised' ? this.t + this.r : this.t
    const surface = (layers: Layer[]) =>
      layers.filter((layer) => Math.abs(top - layer.z1) < Z_EPS).map((layer) => layer.region)
    if (this.model.mode === 'single') return surface(this.monoLayers(inks))
    const byRole = this.multiLayers(inks)
    return filamentPlan(this.model).flatMap(({ roles }) => {
      const regions = surface(roles.flatMap((role) => byRole[role]))
      const section = regions.length > 1 ? this.merge(regions) : regions[0]
      return section ? [section] : []
    })
  }

  build(grouping: Grouping): PrintGeometry {
    const model = this.model
    const inks = this.inkRegions()

    if (grouping === 'merged' || model.mode === 'single') {
      const color = normalizeColor(model.colors.base, 'base')
      const mesh = this.mesh(this.solid(this.monoLayers(inks)))
      if (!mesh) throw new PrintExportError('The card produced no printable geometry')
      return {
        filaments: [{ index: 1, color, roles: ['base'] }],
        bodies: [
          { name: model.title?.trim() || 'Card', roles: ['base'], filament: 1, color, mesh },
        ],
      }
    }

    const byRole = this.multiLayers(inks)
    const present = ROLES.filter((role) => byRole[role].length > 0)
    const filaments = filamentPlan(model, present)
    const groups: Role[][] =
      grouping === 'role' ? present.map((role) => [role]) : filaments.map((f) => f.roles)
    const bodies: Body[] = []
    for (const roles of groups) {
      const mesh = this.mesh(this.solid(roles.flatMap((role) => byRole[role])))
      if (!mesh) continue
      const filament = filaments.find((f) => f.roles.includes(roles[0]))!
      bodies.push({
        name: roles.map((role) => ROLE_NAMES[role]).join(' + '),
        roles,
        filament: filament.index,
        color: filament.color,
        mesh,
      })
    }
    if (!bodies.length) throw new PrintExportError('The card produced no printable geometry')
    return { filaments, bodies }
  }

  // --- 2D regions (mm, y up) -------------------------------------------------------------

  private keep<T extends { delete(): void }>(item: T): T {
    return this.arena.keep(item)
  }

  /** Even-odd per shape, unioned across shapes, flipped to y-up. Null when empty. */
  private artRegion(shapes: Shape[]): Region {
    const h = this.model.height
    const pieces: CrossSection[] = []
    for (const shape of shapes) {
      if (!Array.isArray(shape)) continue
      const contours: Vec2[][] = []
      for (const ring of shape) {
        if (!Array.isArray(ring)) continue
        const pts: Vec2[] = []
        for (const p of ring) {
          const x = p?.[0]
          const y = p?.[1]
          if (!Number.isFinite(x) || !Number.isFinite(y)) continue
          const q: Vec2 = [x, h - y]
          const last = pts[pts.length - 1]
          if (last && Math.abs(last[0] - q[0]) < 1e-9 && Math.abs(last[1] - q[1]) < 1e-9) continue
          pts.push(q)
        }
        while (pts.length > 1) {
          const [a, b] = [pts[0], pts[pts.length - 1]]
          if (Math.abs(a[0] - b[0]) >= 1e-9 || Math.abs(a[1] - b[1]) >= 1e-9) break
          pts.pop()
        }
        if (pts.length >= 3) contours.push(pts)
      }
      if (contours.length) pieces.push(this.keep(this.CS.evenOdd(contours)))
    }
    if (!pieces.length) return null
    const region = pieces.length === 1 ? pieces[0] : this.keep(this.CS.union(pieces))
    return this.nonEmpty(region)
  }

  private nonEmpty(region: Region): Region {
    return region && !region.isEmpty() && region.area() > 1e-9 ? region : null
  }

  private union(regions: Region[]): Region {
    const live = regions.filter((r): r is CrossSection => r !== null)
    if (live.length <= 1) return live[0] ?? null
    return this.keep(this.CS.union(live))
  }

  /** Miter closing: fills gaps under 2 × SLIVER and keeps every corner, including the card's. */
  private close(region: CrossSection): CrossSection {
    const grown = this.keep(region.offset(SLIVER, 'Miter', MITER_LIMIT))
    return this.keep(grown.offset(-SLIVER, 'Miter', MITER_LIMIT))
  }

  /**
   * Printable art inside the card: (art ∪ outside band) closed, opened with a round regrow, then
   * cut by the exact card outline. Text priority is applied by `minus`.
   */
  private cleanArt(art: Region, minus: Region = null): Region {
    if (!art) return null
    let region = this.keep(art.intersect(this.bounds))
    if (minus) region = this.keep(region.subtract(minus))
    if (!this.nonEmpty(region)) return null
    region = this.keep(region.add(this.edge))
    const grown = this.keep(region.offset(SLIVER, 'Miter', MITER_LIMIT))
    const eroded = this.keep(grown.offset(-2 * SLIVER, 'Miter', MITER_LIMIT))
    if (eroded.isEmpty()) return null
    const regrown = this.keep(eroded.offset(SLIVER, 'Round', MITER_LIMIT, ROUND_SEGMENTS))
    let clean = this.keep(regrown.simplify(SIMPLIFY))
    let inside = this.keep(clean.intersect(this.card))
    // Exactly tangent curves can still share a vertex; pull them apart if so.
    for (let attempt = 0; attempt < 3 && hasPinch(inside); attempt++) {
      clean = this.keep(clean.offset(-SLIVER / 4, 'Miter', MITER_LIMIT))
      inside = this.keep(clean.intersect(this.card))
    }
    if (minus) inside = this.keep(inside.subtract(minus))
    return this.nonEmpty(inside)
  }

  /** Card top that is not art: card − closing(art ∪ outside band), so thin land vanishes. */
  private land(art: Region): Region {
    if (!art) return this.card
    let pocket = this.close(this.keep(art.add(this.edge)))
    let land = this.keep(this.card.subtract(pocket))
    for (let attempt = 0; attempt < 3 && hasPinch(land); attempt++) {
      pocket = this.keep(pocket.offset(SLIVER / 4, 'Miter', MITER_LIMIT))
      land = this.keep(this.card.subtract(pocket))
    }
    return this.nonEmpty(land)
  }

  // --- layer stacks ------------------------------------------------------------------------

  /** Single-color geometry; also the merged STL for multicolor raised and engraved cards. */
  private monoLayers(inks: Record<Ink, Region>): Layer[] {
    const { t, r, card } = this
    const art = this.cleanArt(this.union([inks.text, inks.accent]))
    if (this.model.finish === 'raised') {
      return compact([{ region: card, z0: 0, z1: t }, art && { region: art, z0: t, z1: t + r }])
    }
    // Engraved (inlay never reaches here: merged STL and single inlay are rejected upstream).
    const land = this.land(art)
    return compact([{ region: card, z0: 0, z1: t - r }, land && { region: land, z0: t - r, z1: t }])
  }

  private multiLayers(inks: Record<Ink, Region>): Record<Role, Layer[]> {
    const { t, r, card } = this
    // Text wins where the layers overlap.
    const text = this.cleanArt(inks.text)
    const accent = this.cleanArt(inks.accent, text)
    const ink = (region: Region, z0: number, z1: number) => compact([region && { region, z0, z1 }])
    const finish = this.model.finish
    if (finish === 'raised') {
      return {
        base: [{ region: card, z0: 0, z1: t }],
        text: ink(text, t, t + r),
        accent: ink(accent, t, t + r),
      }
    }
    const land = this.land(this.union([text, accent]))
    // Inlay: ink fills the top `relief`. Engraved: ink only colors the pocket floor.
    const floor = finish === 'inlay' ? r : Math.min(ENGRAVED_INK_DEPTH, (t - r) / 2)
    const [z0, z1] = finish === 'inlay' ? [t - r, t] : [t - r - floor, t - r]
    return {
      base: compact([{ region: card, z0: 0, z1: z0 }, land && { region: land, z0, z1: t }]),
      text: ink(text, z0, z1),
      accent: ink(accent, z0, z1),
    }
  }

  /** Union of regions sharing a slab (roles on one filament), with hairline seams closed. */
  private merge(regions: CrossSection[]): Region {
    const union = this.union(regions)
    if (!union) return null
    const closed = this.close(union)
    return hasPinch(closed) ? union : closed
  }

  /**
   * Extrude a stack of layers into one solid. Layers are split into z-slabs; each slab's region
   * is the union of the layers covering it, so slabs only touch along nested horizontal faces.
   */
  private solid(layers: Layer[]): Manifold | null {
    const live = layers.filter((l) => l.z1 - l.z0 > Z_EPS)
    if (!live.length) return null
    const zs = [...new Set(live.flatMap((l) => [l.z0, l.z1]))].sort((a, b) => a - b)
    const levels = zs.filter((z, i) => i === 0 || z - zs[i - 1] > Z_EPS)
    const slabs: { z0: number; z1: number; members: Layer[] }[] = []
    for (let i = 0; i + 1 < levels.length; i++) {
      const [za, zb] = [levels[i], levels[i + 1]]
      const members = live.filter((l) => l.z0 <= za + Z_EPS && l.z1 >= zb - Z_EPS)
      if (!members.length) continue
      const last = slabs[slabs.length - 1]
      const same =
        last &&
        Math.abs(last.z1 - za) <= Z_EPS &&
        last.members.length === members.length &&
        last.members.every((m) => members.includes(m))
      if (same) last.z1 = zb
      else slabs.push({ z0: za, z1: zb, members })
    }
    const solids: Manifold[] = []
    for (const slab of slabs) {
      const region =
        slab.members.length === 1
          ? slab.members[0].region
          : this.merge(slab.members.map((m) => m.region))
      if (!region) continue
      const prism = this.keep(region.extrude(slab.z1 - slab.z0))
      solids.push(this.keep(prism.translate([0, 0, slab.z0])))
    }
    if (!solids.length) return null
    return solids.length === 1 ? solids[0] : this.keep(this.wasm.Manifold.union(solids))
  }

  private mesh(solid: Manifold | null): MeshData | null {
    if (!solid) return null
    const status = solid.status()
    if (status !== 'NoError') throw new PrintExportError(`Geometry kernel error: ${status}`)
    if (solid.isEmpty()) return null
    let mesh = extractMesh(solid)
    if (countDegenerate(mesh) > 0) {
      // Float32 rounding collapsed a sliver triangle; collapse such edges in double first.
      mesh = extractMesh(this.keep(solid.simplify(1e-4)))
    }
    return mesh
  }
}

/** Counter-clockwise rounded rectangle, corners within ARC_TOLERANCE of true circles. */
function roundedRect(x: number, y: number, w: number, h: number, r: number): Vec2[] {
  if (r < 1e-4)
    return [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ]
  const step = 2 * Math.acos(1 - Math.min(ARC_TOLERANCE, r / 2) / r)
  const n = Math.min(64, Math.max(2, Math.ceil(Math.PI / 2 / step)))
  const centers: Vec2[] = [
    [x + w - r, y + r],
    [x + w - r, y + h - r],
    [x + r, y + h - r],
    [x + r, y + r],
  ]
  const ring: Vec2[] = []
  centers.forEach(([cx, cy], corner) => {
    for (let i = 0; i <= n; i++) {
      const a = ((corner - 1 + i / n) * Math.PI) / 2
      const p: Vec2 = [cx + r * Math.cos(a), cy + r * Math.sin(a)]
      const last = ring[ring.length - 1]
      if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-6) ring.push(p)
    }
  })
  const [first, last] = [ring[0], ring[ring.length - 1]]
  if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= 1e-6) ring.pop()
  return ring
}

function compact(layers: (Layer | null | undefined | false)[]): Layer[] {
  return layers.filter((l): l is Layer => !!l)
}

function hasPinch(region: CrossSection): boolean {
  const seen = new Set<string>()
  for (const polygon of region.toPolygons())
    for (const [x, y] of polygon) {
      const key = x + ',' + y
      if (seen.has(key)) return true
      seen.add(key)
    }
  return false
}

/** Indexed float32 mesh with Manifold's property-split vertices merged back and unused ones dropped. */
function extractMesh(solid: Manifold): MeshData {
  const mesh = solid.getMesh()
  const np = mesh.numProp
  const props = mesh.vertProperties
  const count = props.length / np
  const target = new Uint32Array(count)
  for (let i = 0; i < count; i++) target[i] = i
  const from = mesh.mergeFromVert ?? []
  const to = mesh.mergeToVert ?? []
  for (let i = 0; i < from.length; i++) target[from[i]] = to[i]
  const remap = new Int32Array(count).fill(-1)
  const tri = mesh.triVerts
  const indices = new Uint32Array(tri.length)
  const positions: number[] = []
  let next = 0
  for (let i = 0; i < tri.length; i++) {
    const v = target[tri[i]]
    if (remap[v] < 0) {
      remap[v] = next++
      positions.push(props[v * np], props[v * np + 1], props[v * np + 2])
    }
    indices[i] = remap[v]
  }
  return { positions: Float32Array.from(positions), indices }
}

/** Triangles whose float32 area is effectively zero (would be dropped or flipped by slicers). */
export function countDegenerate(mesh: MeshData, minArea = 1e-10): number {
  const { positions: p, indices } = mesh
  let bad = 0
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3
    const b = indices[i + 1] * 3
    const c = indices[i + 2] * 3
    const ux = p[b] - p[a]
    const uy = p[b + 1] - p[a + 1]
    const uz = p[b + 2] - p[a + 2]
    const vx = p[c] - p[a]
    const vy = p[c + 1] - p[a + 1]
    const vz = p[c + 2] - p[a + 2]
    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx
    if (Math.sqrt(nx * nx + ny * ny + nz * nz) / 2 < minArea) bad++
  }
  return bad
}
