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

export function PipelinePage() {
  const status = useApi<Status>("/pipeline/status")
  const { job, running, start } = useJob()
  return (
    <>
      <PageHeader
        title="ETL Pipeline"
        description="Add new business activity to the operational database, then run the ETL and see exactly what it loads."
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
        label="Operational database (OLTP)"
        value={`Up to ${date(s.source_last_date)}`}
        hint={`Latest transaction ID ${num(s.source_max_id)}`}
      />
      <Stat
        label="Data warehouse"
        value={`Up to ${date(s.warehouse_last_date)}`}
        hint={`Watermark: transactions up to ID ${num(s.watermark)} are loaded`}
      />
      <Stat
        className={cn(pending > 0 && "border-primary/40 bg-primary/5")}
        label="Waiting to be loaded"
        value={`${num(pending)} transactions`}
        hint={
          pending > 0
            ? `${date(s.pending.first_date)} to ${date(s.pending.last_date)}. An incremental run will load only these.`
            : "The warehouse is up to date."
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
            <StepNumber n={1} /> Simulate new business activity
          </CardTitle>
          <CardDescription>
            Runs <code className="font-mono text-xs">scripts/simulate_changes.py</code>. It writes to the OLTP only; the
            warehouse does not change until the ETL runs.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Raises the price of 2 products → new product versions (SCD Type 2)</li>
            <li>Moves 30 members up a level → new customer versions (SCD Type 2)</li>
            <li>Adds a new product and 20 new customers</li>
            <li>Promotes an employee and changes an outlet address → overwritten (SCD Type 1)</li>
            <li>Records the sales of the next days</li>
          </ul>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="days">Days of new sales</Label>
              <Select value={days} onValueChange={setDays}>
                <SelectTrigger id="days" className="w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["3", "7", "14", "30"].map((d) => (
                    <SelectItem key={d} value={d}>
                      {d} days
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
              <Sparkles /> Simulate activity
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <StepNumber n={2} /> Run the ETL
          </CardTitle>
          <CardDescription>
            Runs <code className="font-mono text-xs">python -m etl.main</code>: extract from the OLTP, transform with
            pandas, load into the warehouse in one database transaction.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>
              <b className="text-foreground">Incremental</b>: only transactions after the watermark (ID {num(s.watermark)})
            </li>
            <li>
              <b className="text-foreground">Full reload</b>: empties the warehouse and loads everything again (about 1–2
              minutes)
            </li>
            <li>
              <b className="text-foreground">Effective date</b>: the date new SCD Type 2 versions start from. It defaults to
              the first day of the waiting data.
            </li>
          </ul>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="mode">Mode</Label>
              <Select value={mode} onValueChange={(v) => setMode(v as "incremental" | "full")}>
                <SelectTrigger id="mode" className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="incremental">Incremental</SelectItem>
                  <SelectItem value="full">Full reload</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="as-of">Effective date</Label>
              <Input
                id="as-of"
                type="date"
                className="w-40"
                value={effectiveAsOf}
                onChange={(e) => setAsOf(e.target.value || null)}
              />
            </div>
            <Button disabled={running} onClick={() => (mode === "full" ? setConfirmFull(true) : runEtl())}>
              <Play /> Run ETL
            </Button>
          </div>
        </CardContent>
      </Card>

      <AlertDialog open={confirmFull} onOpenChange={setConfirmFull}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reload the whole warehouse?</AlertDialogTitle>
            <AlertDialogDescription>
              All facts and dimensions are deleted and loaded again from the OLTP. Customer level history recorded
              by earlier runs is lost, because the OLTP only stores each customer's current level. This takes about
              1–2 minutes.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={runEtl}>Run full reload</AlertDialogAction>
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
  { key: "extract", label: "Extract" },
  { key: "transform", label: "Transform" },
  { key: "load", label: "Load" },
  { key: "done", label: "Done" },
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
              <LoaderCircle className="animate-spin" /> Running · {job.elapsed_seconds.toFixed(0)} s
            </Badge>
          )}
          {job.status === "success" && (
            <Badge variant="secondary" className="text-success">
              <CircleCheck /> Succeeded in {job.elapsed_seconds.toFixed(1)} s
            </Badge>
          )}
          {job.status === "failed" && (
            <Badge variant="destructive">
              <CircleX /> Failed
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
          {job.lines.length ? job.lines.join("\n") : "Starting…"}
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
                  What the latest successful run loaded · run #{run.run_id} ({run.mode_run.toLowerCase()})
                </CardTitle>
                <CardDescription>
                  {dateTime(run.start_time)} · took {seconds(run.start_time, run.end_time)} · effective date{" "}
                  {date(run.as_of_date)}
                  {d.batch.fact_rows
                    ? ` · sales from ${date(d.batch.first_day)} to ${date(d.batch.last_day)} worth ${rupiah(d.batch.revenue)}`
                    : ""}
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <RunStat label="Receipt lines extracted" value={run.rows_extracted} />
                <RunStat label="Lines rejected" value={run.rows_rejected} hint="see Data Quality" />
                <RunStat label="Subtotals corrected" value={run.rows_corrected} />
                <RunStat label="Rows into fact_penjualan" value={run.rows_fact_penjualan} />
                <RunStat label="Rows into fact_transaksi" value={run.rows_fact_transaksi} />
                <RunStat label="New product versions" value={run.scd2_produk_baru} hint="dim_produk, SCD Type 2" />
                <RunStat
                  label="New customer rows"
                  value={run.scd2_customer_baru}
                  hint="new customers + level changes"
                />
                <RunStat label="Watermark after the run" value={run.watermark_akhir} hint="last loaded transaction ID" />
              </CardContent>
            </Card>

            <div className="grid gap-4 xl:grid-cols-2">
              <Section
                title="Product price history (SCD Type 2)"
                description="Products with more than one version in dim_produk. Old sales keep pointing to the old surrogate key."
                sql={d.products.sql}
                mainLabel="Versions"
              >
                <DataTable
                  maxHeight={420}
                  rows={d.products.rows}
                  rowClassName={(r) => (Number(r.is_current) ? "bg-primary/5" : undefined)}
                  columns={[
                    { key: "produk_sk", label: "SK", className: "font-mono text-xs" },
                    { key: "nama_produk", label: "Product", format: (v, r) => `${v} (${r.ukuran})` },
                    { key: "harga_jual", label: "Price", align: "right", format: rupiah },
                    { key: "valid_from", label: "From", format: (v) => date(v) },
                    {
                      key: "valid_to",
                      label: "To",
                      format: (v, r) => (Number(r.is_current) ? <Badge>Current</Badge> : date(v)),
                    },
                  ]}
                />
              </Section>
              <Section
                title="Customer level history (SCD Type 2)"
                description={`${num(d.customers_with_history)} customers have more than one version. The 5 most recent changes (query 12):`}
                sql={d.customers.sql}
                mainLabel="Versions"
              >
                <DataTable
                  rows={d.customers.rows}
                  empty="No customer has changed level yet. Simulate activity and run the ETL to create some."
                  rowClassName={(r) => (Number(r.is_current) ? "bg-primary/5" : undefined)}
                  columns={[
                    { key: "customer_sk", label: "SK", className: "font-mono text-xs" },
                    { key: "customer_id", label: "ID" },
                    { key: "nama_customer", label: "Customer" },
                    { key: "segmen_customer", label: "Level" },
                    { key: "valid_from", label: "From", format: (v) => date(v) },
                    {
                      key: "valid_to",
                      label: "To",
                      format: (v, r) => (Number(r.is_current) ? <Badge>Current</Badge> : date(v)),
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
        <Section title="Run history" description="Every ETL run is logged in etl_log (query 13)." sql={d.runs.sql} mainLabel="Runs">
          <DataTable
            rows={d.runs.rows}
            columns={[
              { key: "run_id", label: "Run" },
              { key: "mode_run", label: "Mode", format: (v) => String(v).toLowerCase() },
              {
                key: "status",
                label: "Status",
                format: (v) =>
                  v === "SUCCESS" ? (
                    <Badge variant="secondary">Succeeded</Badge>
                  ) : v === "RUNNING" ? (
                    <Badge variant="outline">Running</Badge>
                  ) : (
                    <Badge variant="destructive">Failed</Badge>
                  ),
              },
              { key: "start_time", label: "Started", format: (v) => dateTime(v) },
              { key: "end_time", label: "Duration", format: (v, r) => seconds(r.start_time, v) },
              { key: "rows_extracted", label: "Extracted", align: "right", format: (v) => num(v) },
              { key: "rows_rejected", label: "Rejected", align: "right", format: (v) => num(v) },
              { key: "rows_fact_penjualan", label: "Fact rows", align: "right", format: (v) => num(v) },
              { key: "scd2_produk_baru", label: "Product versions", align: "right", format: (v) => num(v) },
              { key: "scd2_customer_baru", label: "Customer rows", align: "right", format: (v) => num(v) },
              { key: "watermark_akhir", label: "Watermark", align: "right", format: (v) => num(v) },
            ]}
          />
        </Section>
      )}
    </QueryState>
  )
}
