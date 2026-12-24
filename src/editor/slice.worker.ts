import { checkLetters, type Reference } from '../print/letterCoverage'
import { inspectSlice } from '../print/sliced'

export type SliceTask = { bytes: ArrayBuffer; references: Reference[]; original?: Reference }

self.onmessage = ({ data }: MessageEvent<SliceTask>) => {
  try {
    const report = inspectSlice(new TextDecoder().decode(data.bytes))
    const current = checkLetters(report, data.references)
    // Files exported before the lettering fix can still be inspected with
    // the original outlines. Always prefer a match to the active project.
    const original = !current && data.original ? checkLetters(report, [data.original]) : undefined
    self.postMessage(
      { report, letters: current ?? original, original: !!original },
      { transfer: report.layers.map((layer) => layer.paths.buffer) },
    )
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : 'Could not read this file.',
    })
  }
}
