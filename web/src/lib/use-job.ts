import { useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"

import { api, type JobView } from "@/lib/api"

const FINISHED_MESSAGES = {
  simulate: {
    success: "Aktivitas baru sudah ditambahkan ke OLTP. Jalankan ETL untuk memuatnya ke data warehouse.",
    failed: "Simulasi gagal. Lihat output konsol.",
  },
  etl: {
    success: "ETL selesai. Semua halaman sekarang menampilkan data warehouse terbaru.",
    failed: "ETL gagal dan semua perubahan di-rollback. Lihat output konsol.",
  },
}

/**
 * Starts a background job (simulation / ETL run) and follows its console output.
 * When the job ends, every cached query is refreshed so all pages show the new data.
 */
export function useJob() {
  const queryClient = useQueryClient()
  const [job, setJob] = useState<JobView | null>(null)
  const lines = useRef<string[]>([])

  // pick up a job that is already running (e.g. after a page reload)
  useEffect(() => {
    api<JobView | null>("/jobs/current")
      .then((j) => {
        if (j) {
          lines.current = j.lines
          setJob(j)
        }
      })
      .catch(() => undefined)
  }, [])

  const running = job?.status === "running"
  const jobId = job?.id

  useEffect(() => {
    if (!running) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    const tick = async () => {
      try {
        const j = await api<JobView>(`/jobs/current?since=${lines.current.length}`)
        if (cancelled || !j) return
        lines.current = [...lines.current, ...j.lines]
        setJob({ ...j, lines: lines.current })
        if (j.status !== "running") {
          await queryClient.invalidateQueries()
          const message = FINISHED_MESSAGES[j.kind][j.status]
          if (j.status === "success") toast.success(message)
          else toast.error(message)
          return
        }
      } catch {
        // the API may be busy for a moment; try again on the next tick
      }
      if (!cancelled) timer = setTimeout(tick, 700)
    }
    timer = setTimeout(tick, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [running, jobId, queryClient])

  const start = useCallback(async (path: string, body: object) => {
    try {
      const j = await api<JobView>(path, { method: "POST", body: JSON.stringify(body) })
      lines.current = []
      setJob({ ...j, lines: [] })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    }
  }, [])

  return { job, running, start }
}
