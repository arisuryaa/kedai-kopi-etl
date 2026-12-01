import { keepPreviousData, useQuery } from "@tanstack/react-query"

/** A single value coming from the database (numbers, text, ISO dates, or NULL). */
export type Value = string | number | null
export type Row = Record<string, Value>

/** Query result plus the SQL that produced it. */
export interface Dataset {
  sql: string
  rows: Row[]
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
    })
  } catch {
    throw new Error("API dasbor tidak dapat dihubungi. Apakah sudah berjalan di port 8000?")
  }
  const body = await res.json().catch(() => null)
  if (!res.ok) {
    const detail = body && typeof body === "object" && "detail" in body ? String(body.detail) : res.statusText
    throw new Error(detail || `Permintaan gagal dengan status ${res.status}`)
  }
  return body as T
}

export function useApi<T>(path: string, options?: { refetchInterval?: number }) {
  return useQuery({
    queryKey: [path],
    queryFn: () => api<T>(path),
    // tetap tampilkan hasil sebelumnya selama tahun / produk lain sedang dimuat
    placeholderData: keepPreviousData,
    ...options,
  })
}

// ------------------------------------------------------------------ shared response types
export interface EtlRun {
  run_id: number
  mode_run: string
  as_of_date: string
  start_time: string
  end_time: string | null
  status: string
  rows_extracted: number
  rows_rejected: number
  rows_corrected: number
  rows_fact_penjualan: number
  rows_fact_transaksi: number
  scd2_produk_baru: number
  scd2_customer_baru: number
  watermark_akhir: number | null
  pesan: string | null
}

export interface JobView {
  id: number
  kind: "etl" | "simulate"
  label: string
  command: string
  status: "running" | "success" | "failed"
  step: "extract" | "transform" | "load" | "done" | null
  lines: string[]
  line_count: number
  elapsed_seconds: number
  return_code: number | null
}
