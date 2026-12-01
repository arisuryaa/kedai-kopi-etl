import { Check, CircleCheck, CircleX, LoaderCircle, Play, Sparkles } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { DataTable } from "@/components/data-table"
import { ErrorState, PageHeader, QueryState, Stat } from "@/components/page"
import { Section } from "@/components/section"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { type Dataset, type EtlRun, type JobView, useApi } from "@/lib/api"
import { date, dateTime, num, rupiah, seconds } from "@/lib/format"
import { useJob } from "@/lib/use-job"
import { cn } from "@/lib/utils"

interface Status {
  watermark: number
  source_max_id: number | null
  source_last_date: string | null
  warehouse_last_date: string | null
  pending: { transactions: number; first_date: string | null; last_date: string | null }
  suggested_as_of: string
  last_run: EtlRun | Record<string, never>
}

interface Changes {
  run: EtlRun | Record<string, never>
  batch: { fact_rows?: number; receipts?: number; first_day?: string; last_day?: string; revenue?: number }
  products: Dataset
  customers_with_history: number
  customers: Dataset
}

const modeLabel = (mode: string) => (mode === "FULL" ? "penuh" : "inkremental")

export function PipelinePage() {
  const status = useApi<Status>("/pipeline/status")
  const { job, running, start } = useJob()
  return (
    <>
      <PageHeader
        title="Proses ETL"
        description="Tambahkan aktivitas bisnis baru ke database operasional, lalu jalankan ETL dan lihat apa saja yang dimuat."
      />
      {status.isError && <ErrorState error={status.error} />}
      {status.data && <StatusCards s={status.data} />}
      {status.data && <Controls s={status.data} running={running} start={start} />}
      {job && <JobPanel job={job} />}
      <LatestRun />
      <History />
    </>
  )
}

function StatusCards({ s }: { s: Status }) {
  const pending = s.pending.transactions
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Stat
        label="Database operasional (OLTP)"
        value={`Sampai ${date(s.source_last_date)}`}
        hint={`ID transaksi terakhir ${num(s.source_max_id)}`}
      />
      <Stat
        label="Gudang data"
        value={`Sampai ${date(s.warehouse_last_date)}`}
        hint={`Penanda (watermark): transaksi sampai ID ${num(s.watermark)} sudah dimuat`}
      />
      <Stat
        className={cn(pending > 0 && "border-primary/40 bg-primary/5")}
        label="Menunggu dimuat"
        value={`${num(pending)} transaksi`}
        hint={
          pending > 0
            ? `${date(s.pending.first_date)} sampai ${date(s.pending.last_date)}. Pemuatan inkremental hanya akan memuat transaksi ini.`
            : "Gudang data sudah terbaru."
        }
      />
    </div>
  )
}

function Controls({
  s,
  running,
  start,
}: {
  s: Status
  running: boolean
  start: (path: string, body: object) => Promise<void>
}) {
  const [days, setDays] = useState("7")
  const [mode, setMode] = useState<"incremental" | "full">("incremental")
  const [asOf, setAsOf] = useState<string | null>(null)
  const [confirmFull, setConfirmFull] = useState(false)
  const effectiveAsOf = asOf ?? s.suggested_as_of

  const runEtl = () => start("/jobs/etl", { mode, as_of: effectiveAsOf })

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <StepNumber n={1} /> Simulasikan aktivitas bisnis baru
          </CardTitle>
          <CardDescription>
            Menjalankan <code className="font-mono text-xs">scripts/simulate_changes.py</code>. Hanya menulis ke OLTP;
            gudang data belum berubah sampai ETL dijalankan.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Menaikkan harga 2 produk → versi produk baru (SCD Tipe 2)</li>
            <li>Menaikkan level 30 member → versi pelanggan baru (SCD Tipe 2)</li>
            <li>Menambah 1 produk baru dan 20 pelanggan baru</li>
            <li>Mempromosikan 1 karyawan dan mengubah alamat 1 outlet → ditimpa (SCD Tipe 1)</li>
            <li>Mencatat transaksi untuk hari-hari berikutnya</li>
          </ul>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="days">Jumlah hari transaksi baru</Label>
              <Select value={days} onValueChange={setDays}>
                <SelectTrigger id="days" className="w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["3", "7", "14", "30"].map((d) => (
                    <SelectItem key={d} value={d}>
                      {d} hari
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              variant="secondary"
              disabled={running}
              onClick={() => start("/jobs/simulate", { days: Number(days) })}
            >
              <Sparkles /> Jalankan simulasi
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <StepNumber n={2} /> Jalankan ETL
          </CardTitle>
          <CardDescription>
            Menjalankan <code className="font-mono text-xs">python -m etl.main</code>: ekstrak dari OLTP, transformasi
            dengan pandas, lalu muat ke gudang data dalam satu transaksi database.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>
              <b className="text-foreground">Inkremental</b>: hanya transaksi setelah penanda (ID {num(s.watermark)})
            </li>
            <li>
              <b className="text-foreground">Muat ulang penuh</b>: mengosongkan gudang data lalu memuat semuanya lagi
              (sekitar 1–2 menit)
            </li>
            <li>
              <b className="text-foreground">Tanggal efektif</b>: tanggal mulai berlakunya versi SCD Tipe 2 yang baru.
              Defaultnya hari pertama data yang menunggu dimuat.
            </li>
          </ul>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="mode">Mode</Label>
              <Select value={mode} onValueChange={(v) => setMode(v as "incremental" | "full")}>
                <SelectTrigger id="mode" className="w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="incremental">Inkremental</SelectItem>
                  <SelectItem value="full">Muat ulang penuh</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="as-of">Tanggal efektif</Label>
              <Input
                id="as-of"
                type="date"
                className="w-40"
                value={effectiveAsOf}
                onChange={(e) => setAsOf(e.target.value || null)}
              />
            </div>
            <Button disabled={running} onClick={() => (mode === "full" ? setConfirmFull(true) : runEtl())}>
              <Play /> Jalankan ETL
            </Button>
          </div>
        </CardContent>
      </Card>

      <AlertDialog open={confirmFull} onOpenChange={setConfirmFull}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Muat ulang seluruh gudang data?</AlertDialogTitle>
            <AlertDialogDescription>
              Semua fakta dan dimensi akan dihapus lalu dimuat ulang dari OLTP. Histori level pelanggan dari proses
              sebelumnya akan hilang, karena OLTP hanya menyimpan level terkini setiap pelanggan. Proses ini memakan
              waktu sekitar 1–2 menit.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction onClick={runEtl}>Muat ulang penuh</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function StepNumber({ n }: { n: number }) {
  return (
    <span className="flex size-6 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">
      {n}
    </span>
  )
}

const STEPS = [
  { key: "extract", label: "Ekstrak" },
  { key: "transform", label: "Transformasi" },
  { key: "load", label: "Muat" },
  { key: "done", label: "Selesai" },
] as const

function JobPanel({ job }: { job: JobView }) {
  const consoleRef = useRef<HTMLPreElement>(null)
  useEffect(() => {
    const el = consoleRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [job.lines.length])

  const current = STEPS.findIndex((s) => s.key === job.step)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {job.label}
          {job.status === "running" && (
            <Badge variant="secondary">
              <LoaderCircle className="animate-spin" /> Berjalan · {job.elapsed_seconds.toFixed(0)} dtk
            </Badge>
          )}
          {job.status === "success" && (
            <Badge variant="secondary" className="text-success">
              <CircleCheck /> Berhasil dalam {num(job.elapsed_seconds, 1)} dtk
            </Badge>
          )}
          {job.status === "failed" && (
            <Badge variant="destructive">
              <CircleX /> Gagal
            </Badge>
          )}
        </CardTitle>
        <CardDescription className="font-mono text-xs">{job.command}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {job.kind === "etl" && (
          <ol className="grid grid-cols-4 gap-2">
            {STEPS.map((s, i) => {
              const done = current > i || job.step === "done"
              const active = current === i && job.status === "running"
              const failed = job.status === "failed" && current === i
              return (
                <li
                  key={s.key}
                  className={cn(
                    "flex items-center gap-2 rounded-md border px-3 py-2 text-sm",
                    done && "border-primary/30 bg-primary/5",
                    active && "border-primary",
                    failed && "border-destructive text-destructive",
                  )}
                >
                  {done ? (
                    <Check className="size-4 text-primary" />
                  ) : active ? (
                    <LoaderCircle className="size-4 animate-spin" />
                  ) : (
                    <span className="size-4 text-center text-xs text-muted-foreground">{i + 1}</span>
                  )}
                  {s.label}
                </li>
              )
            })}
          </ol>
        )}
        <pre
          ref={consoleRef}
          className="h-72 overflow-auto rounded-md bg-neutral-950 p-4 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap text-neutral-100"
        >
          {job.lines.length ? job.lines.join("\n") : "Memulai…"}
        </pre>
      </CardContent>
    </Card>
  )
}

function LatestRun() {
  const query = useApi<Changes>("/pipeline/changes")
  return (
    <QueryState query={query}>
      {(d) => {
        const run = d.run as EtlRun
        if (!run.run_id) return null
        return (
          <>
            <Card>
              <CardHeader>
                <CardTitle>
                  Hasil proses ETL terakhir yang berhasil · proses #{run.run_id} ({modeLabel(run.mode_run)})
                </CardTitle>
                <CardDescription>
                  {dateTime(run.start_time)} · durasi {seconds(run.start_time, run.end_time)} · tanggal efektif{" "}
                  {date(run.as_of_date)}
                  {d.batch.fact_rows
                    ? ` · penjualan ${date(d.batch.first_day)} sampai ${date(d.batch.last_day)} senilai ${rupiah(d.batch.revenue)}`
                    : ""}
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <RunStat label="Baris detail diekstrak" value={run.rows_extracted} />
                <RunStat label="Baris ditolak" value={run.rows_rejected} hint="lihat Kualitas Data" />
                <RunStat label="Subtotal dikoreksi" value={run.rows_corrected} />
                <RunStat label="Baris masuk fact_penjualan" value={run.rows_fact_penjualan} />
                <RunStat label="Baris masuk fact_transaksi" value={run.rows_fact_transaksi} />
                <RunStat label="Versi produk baru" value={run.scd2_produk_baru} hint="dim_produk, SCD Tipe 2" />
                <RunStat
                  label="Baris pelanggan baru"
                  value={run.scd2_customer_baru}
                  hint="pelanggan baru + perubahan level"
                />
                <RunStat label="Penanda setelah proses" value={run.watermark_akhir} hint="ID transaksi terakhir yang dimuat" />
              </CardContent>
            </Card>

            <div className="grid gap-4 xl:grid-cols-2">
              <Section
                title="Riwayat harga produk (SCD Tipe 2)"
                description="Produk yang punya lebih dari satu versi di dim_produk. Penjualan lama tetap menunjuk ke surrogate key lama."
                sql={d.products.sql}
                mainLabel="Versi"
              >
                <DataTable
                  maxHeight={420}
                  rows={d.products.rows}
                  rowClassName={(r) => (Number(r.is_current) ? "bg-primary/5" : undefined)}
                  columns={[
                    { key: "produk_sk", label: "SK", className: "font-mono text-xs" },
                    { key: "nama_produk", label: "Produk", format: (v, r) => `${v} (${r.ukuran})` },
                    { key: "harga_jual", label: "Harga", align: "right", format: rupiah },
                    { key: "valid_from", label: "Dari", format: (v) => date(v) },
                    {
                      key: "valid_to",
                      label: "Sampai",
                      format: (v, r) => (Number(r.is_current) ? <Badge>Berlaku</Badge> : date(v)),
                    },
                  ]}
                />
              </Section>
              <Section
                title="Riwayat level pelanggan (SCD Tipe 2)"
                description={`${num(d.customers_with_history)} pelanggan punya lebih dari satu versi. 5 perubahan terbaru (kueri no. 12):`}
                sql={d.customers.sql}
                mainLabel="Versi"
              >
                <DataTable
                  rows={d.customers.rows}
                  empty="Belum ada pelanggan yang naik level. Jalankan simulasi lalu ETL untuk membuatnya."
                  rowClassName={(r) => (Number(r.is_current) ? "bg-primary/5" : undefined)}
                  columns={[
                    { key: "customer_sk", label: "SK", className: "font-mono text-xs" },
                    { key: "customer_id", label: "ID" },
                    { key: "nama_customer", label: "Pelanggan" },
                    { key: "segmen_customer", label: "Level" },
                    { key: "valid_from", label: "Dari", format: (v) => date(v) },
                    {
                      key: "valid_to",
                      label: "Sampai",
                      format: (v, r) => (Number(r.is_current) ? <Badge>Berlaku</Badge> : date(v)),
                    },
                  ]}
                />
              </Section>
            </div>
          </>
        )
      }}
    </QueryState>
  )
}

function RunStat({ label, value, hint }: { label: string; value: number | null; hint?: string }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-xl font-semibold tabular-nums">{num(value)}</div>
      {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
    </div>
  )
}

function History() {
  const query = useApi<{ runs: Dataset }>("/pipeline/history")
  return (
    <QueryState query={query}>
      {(d) => (
        <Section
          title="Riwayat proses ETL"
          description="Setiap proses ETL dicatat di etl_log (kueri no. 13)."
          sql={d.runs.sql}
          mainLabel="Riwayat"
        >
          <DataTable
            rows={d.runs.rows}
            columns={[
              { key: "run_id", label: "Proses" },
              { key: "mode_run", label: "Mode", format: (v) => modeLabel(String(v)) },
              {
                key: "status",
                label: "Status",
                format: (v) =>
                  v === "SUCCESS" ? (
                    <Badge variant="secondary">Berhasil</Badge>
                  ) : v === "RUNNING" ? (
                    <Badge variant="outline">Berjalan</Badge>
                  ) : (
                    <Badge variant="destructive">Gagal</Badge>
                  ),
              },
              { key: "start_time", label: "Mulai", format: (v) => dateTime(v) },
              { key: "end_time", label: "Durasi", format: (v, r) => seconds(r.start_time, v) },
              { key: "rows_extracted", label: "Diekstrak", align: "right", format: (v) => num(v) },
              { key: "rows_rejected", label: "Ditolak", align: "right", format: (v) => num(v) },
              { key: "rows_fact_penjualan", label: "Baris fakta", align: "right", format: (v) => num(v) },
              { key: "scd2_produk_baru", label: "Versi produk", align: "right", format: (v) => num(v) },
              { key: "scd2_customer_baru", label: "Baris pelanggan", align: "right", format: (v) => num(v) },
              { key: "watermark_akhir", label: "Penanda", align: "right", format: (v) => num(v) },
            ]}
          />
        </Section>
      )}
    </QueryState>
  )
}
