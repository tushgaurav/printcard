import { useEffect, useState } from 'react'
import type { PrintModel, Shape } from '../print/model'
import type { FilamentVolume } from '../print/materials'

type Analysis = { highlights?: Shape[]; volumes?: FilamentVolume[]; error?: string }
type Request = { format: 'detail'; width: number } | { format: 'volumes'; width?: never }

/** Only load the geometry engine once a print check is open. Closing the
 * dialog or changing the input releases the worker and its WASM heap. */
export function usePrintAnalysis(model: PrintModel, { format, width }: Request) {
  const [report, setReport] = useState<Analysis>()
  useEffect(() => {
    setReport(undefined)
    let job: Worker | undefined
    const fail = () => {
      job?.terminate()
      setReport({ error: 'Could not analyze the card. Try reloading the page.' })
    }
    const timer = window.setTimeout(
      () => {
        try {
          job = new Worker(new URL('./export.worker.ts', import.meta.url), { type: 'module' })
          job.onmessage = ({ data }: MessageEvent<Analysis>) => {
            setReport(data)
            job?.terminate()
          }
          job.onerror = fail
          job.postMessage({ model, format, width })
        } catch {
          fail()
        }
      },
      format === 'detail' ? 80 : 0,
    )
    return () => {
      window.clearTimeout(timer)
      job?.terminate()
    }
  }, [model, format, width])
  return report
}
