import { checkLetters, type Reference } from '../print/letterCoverage'
import { inspectSlice, MAX_SLICE_BYTES } from '../print/sliced'

self.onmessage = async ({ data }: MessageEvent<{ file: File; references: Reference[] }>) => {
  try {
    if (data.file.size > MAX_SLICE_BYTES) throw new Error('Choose a G-code file up to 16 MB.')
    const report = inspectSlice(await data.file.text())
    const letters = checkLetters(report, data.references)
    self.postMessage(
      { report, letters },
      { transfer: report.layers.map((layer) => layer.paths.buffer) },
    )
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : 'Could not read this file.',
    })
  }
}
