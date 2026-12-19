import wasmUrl from 'manifold-3d/manifold.wasm?url'
import { exportPrint, setManifoldWasmUrl } from '../print/export'
import type { PrintFormat, PrintModel } from '../print/model'

setManifoldWasmUrl(wasmUrl)
self.onmessage = async ({ data }: { data: { model: PrintModel; format: PrintFormat } }) => {
  try {
    const bytes = await exportPrint(data.model, data.format)
    self.postMessage({ bytes }, { transfer: [bytes.buffer] })
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : 'Unable to create a print file.',
    })
  }
}
