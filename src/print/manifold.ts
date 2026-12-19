import Module from 'manifold-3d'
import type { ManifoldToplevel } from 'manifold-3d'

export type Wasm = ManifoldToplevel

let wasmUrl: string | undefined
let loading: Promise<Wasm> | undefined

/**
 * Point the loader at the manifold.wasm asset. Call before the first export when the bundler
 * moves the file, e.g. in Vite: `import url from 'manifold-3d/manifold.wasm?url'`. Node and
 * unbundled ESM find the file next to manifold.js without this.
 */
export function setManifoldWasmUrl(url: string | URL): void {
  if (loading) throw new Error('setManifoldWasmUrl must be called before the first export')
  wasmUrl = String(url)
}

/** Load and set up the Manifold WASM module once per realm (worker). */
export function loadManifold(): Promise<Wasm> {
  if (!loading) {
    const url = wasmUrl
    loading = Module(url ? { locateFile: () => url } : undefined).then(
      (wasm) => {
        wasm.setup()
        return wasm
      },
      (error: unknown) => {
        loading = undefined
        throw error
      },
    )
  }
  return loading
}

/**
 * Tracks WASM-backed objects so every intermediate is freed, including on error paths.
 * Manifold and CrossSection memory is not garbage collected.
 */
export class Arena {
  private items: { delete(): void }[] = []

  keep<T extends { delete(): void }>(item: T): T {
    this.items.push(item)
    return item
  }

  dispose(): void {
    const items = this.items
    this.items = []
    for (let i = items.length - 1; i >= 0; i--) {
      try {
        items[i].delete()
      } catch {
        // Already deleted or never constructed; nothing else to free.
      }
    }
  }
}
