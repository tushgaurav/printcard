// The portable build supplies data URLs so the editor can run from file://.
// Hosted builds keep the original, individually cacheable static files.
declare const __PRINTCARD_ASSETS__: Record<string, string>
const embedded = typeof __PRINTCARD_ASSETS__ === 'undefined' ? undefined : __PRINTCARD_ASSETS__

export function cardAsset(path: string) {
  return embedded?.[path] ?? '.' + path
}
