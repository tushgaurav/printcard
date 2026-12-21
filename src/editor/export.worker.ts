import wasmUrl from 'manifold-3d/manifold.wasm?url'
import { exportPrint, setManifoldWasmUrl } from '../print/export'
import { checkDetails, measureFilaments } from '../print/geometry'
import type { PrintFormat, PrintModel } from '../print/model'

// The portable build embeds the binary at Manifold's own URL reference.
// Passing it again through locateFile would bundle the same bytes twice.
if (import.meta.env.MODE !== 'portable') setManifoldWasmUrl(wasmUrl)
type Task = { model: PrintModel } & (
  { format: PrintFormat | 'volumes' } | { format: 'detail'; width: number }
)
self.onmessage = async ({ data }: MessageEvent<Task>) => {
  try {
    if (data.format === 'volumes') {
      self.postMessage({ volumes: await measureFilaments(data.model) })
      return
    }
    if (data.format === 'detail') {
      self.postMessage({ highlights: await checkDetails(data.model, data.width) })
      return
    }
    const bytes = await exportPrint(data.model, data.format)
    self.postMessage({ bytes }, { transfer: [bytes.buffer] })
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : 'Unable to create a print file.',
    })
  }
}
