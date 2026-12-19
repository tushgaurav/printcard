/** All coordinates are millimetres. Origin at the top left, x right, y down. */
export type Point = [number, number]
/** A closed loop. The first point need not be repeated. */
export type Ring = Point[]
/** An even-odd fill, including any holes. Shapes within a layer are unioned. */
export type Shape = Ring[]
export type Ink = 'text' | 'accent'
export type Finish = 'raised' | 'engraved' | 'inlay'
export interface PrintModel {
  title: string
  width: number
  height: number
  radius: number
  /** Base thickness, excluding raised artwork. */
  thickness: number
  /** Height above or depth into the front surface. Always less than thickness. */
  relief: number
  finish: Finish
  /** Single-color uses the base color everywhere. Inlay requires multicolor. */
  mode: 'single' | 'multi'
  /** sRGB #rrggbb. Identical colors can share a filament. */
  colors: Record<'base' | Ink, string>
  /** Clip to the rounded card bounds. Text wins where the two layers overlap. */
  art: Record<Ink, Shape[]>
}
export type PrintFormat = 'stl' | '3mf' | 'parts'
