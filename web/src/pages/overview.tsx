import { ArrowRight, CircleCheck, CircleX } from "lucide-react"

import { TrendChart } from "@/components/charts"
import { DataTable } from "@/components/data-table"
import { PageHeader, QueryState, Stat } from "@/components/page"
import { Section } from "@/components/section"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { type Dataset, type EtlRun, useApi } from "@/lib/api"
import { date, dateTime, num, numShort, pct, rupiah, rupiahShort, seconds, yearMonth } from "@/lib/format"

interface Overview {
  totals: {
    revenue: number
    profit: number
    cogs: number
    discount: number
    transactions: number
    items: number
    first_day: string
    last_day: string
  }
  counts: { outlets: number; members: number; products: number; employees: number }
  source: { transactions: number; detail_rows: number }
  last_run: EtlRun | Record<string, never>
  table_sizes: Dataset
  monthly: Dataset
}

export function OverviewPage() {
  const query = useApi<Overview>("/overview")
  return (
    <>
      <PageHeader
        title="Overview"
        description="Kedai Kopi Nusantara sales, loaded from the operational database (OLTP) into the data warehouse by the ETL engine."
      />
      <QueryState query={query}>
        {(d) => {
          const t = d.totals
          const margin = (100 * t.profit) / t.revenue
          return (
            <>
              <p className="-mt-2 text-sm text-muted-foreground">
                Data from <b className="text-foreground">{date(t.first_day)}</b> to{" "}
                <b className="text-foreground">{date(t.last_day)}</b> · {d.counts.outlets} outlets ·{" "}
                {num(d.counts.members)} members · {d.counts.products} products · {d.counts.employees} employees
              </p>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Stat label="Revenue" value={rupiahShort(t.revenue)} hint={rupiah(t.revenue)} />
                <Stat label="Profit" value={rupiahShort(t.profit)} hint={`${pct(margin)} margin after cost of goods`} />
                <Stat label="Transactions" value={num(t.transactions)} hint={`${num(t.items)} items sold`} />
                <Stat
                  label="Average receipt"
                  value={rupiah(t.revenue / t.transactions)}
                  hint={`${rupiahShort(t.discount)} given as discounts`}
                />
              </div>

              <Section
                title="Monthly revenue and profit"
                description="Every month in the warehouse (vw_omset_bulanan)."
                sql={d.monthly.sql}
                table={
                  <DataTable
                    maxHeight={360}
                    rows={d.monthly.rows}
                    columns={[
                      { key: "tahun_bulan", label: "Month", format: (v) => yearMonth(v) },
                      { key: "total_omset", label: "Revenue", align: "right", format: (v) => rupiah(v) },
                      { key: "total_profit", label: "Profit", align: "right", format: (v) => rupiah(v) },
                      { key: "margin_persen", label: "Margin", align: "right", format: (v) => pct(v) },
                    ]}
                  />
                }
              >
                <TrendChart
                  data={d.monthly.rows}
                  x="tahun_bulan"
                  xFormat={yearMonth}
                  series={[
                    { key: "total_omset", label: "Revenue" },
                    { key: "total_profit", label: "Profit" },
                  ]}
                  format={rupiah}
                  axisFormat={rupiahShort}
                />
              </Section>

              <div className="grid items-start gap-4 lg:grid-cols-5">
                <PipelineSummary data={d} />
                <Section
                  className="lg:col-span-2"
                  title="Warehouse tables"
                  description="Row count of every table (query 0)."
                  sql={d.table_sizes.sql}
                  mainLabel="Rows"
                >
                  <DataTable
                    rows={d.table_sizes.rows}
                    columns={[
                      { key: "tabel", label: "Table", className: "font-mono text-xs" },
                      { key: "baris", label: "Rows", align: "right", format: (v) => num(v) },
                    ]}
                  />
                </Section>
              </div>
            </>
          )
        }}
      </QueryState>
    </>
  )
}

function PipelineSummary({ data }: { data: Overview }) {
  const run = data.last_run as EtlRun
  const ok = run.status === "SUCCESS"
  const boxes = [
    {
      title: "OLTP",
      subtitle: "kedai_oltp · 10 tables",
      lines: [
        `${num(data.source.transactions)} transactions`,
        `${num(data.source.detail_rows)} receipt lines`,
      ],
    },
    {
      title: "ETL engine",
      subtitle: "extract → transform → load",
      lines: run.run_id
        ? [`${num(run.rows_rejected)} lines rejected`, `${num(run.rows_corrected)} subtotals corrected`]
        : ["No run yet"],
    },
    {
      title: "Data warehouse",
      subtitle: "dwh_kedai_kopi · galaxy schema",
      lines: [`${numShort(data.totals.transactions)} receipts (fact_transaksi)`, `${data.counts.products} products, 9 dimensions`],
    },
  ]
  return (
    <Card className="lg:col-span-3">
      <CardHeader>
        <CardTitle>How the data got here</CardTitle>
        <CardDescription>
          {run.run_id ? (
            <span className="inline-flex flex-wrap items-center gap-2">
              Last ETL run #{run.run_id} ({run.mode_run.toLowerCase()})
              <Badge variant={ok ? "secondary" : "destructive"}>
                {ok ? <CircleCheck /> : <CircleX />}
                {ok ? "Succeeded" : run.status === "RUNNING" ? "Running" : "Failed"}
              </Badge>
              {dateTime(run.start_time)} · took {seconds(run.start_time, run.end_time)}
            </span>
          ) : (
            "The ETL has not been run yet."
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid items-stretch gap-3 md:grid-cols-[1fr_auto_1fr_auto_1fr]">
          {boxes.map((b, i) => (
            <div key={b.title} className="contents">
              {i > 0 && (
                <div className="flex items-center justify-center text-muted-foreground">
                  <ArrowRight className="size-5 rotate-90 md:rotate-0" />
                </div>
              )}
              <div className="rounded-lg border bg-muted/30 p-4">
                <div className="font-medium">{b.title}</div>
                <div className="mb-3 text-xs text-muted-foreground">{b.subtitle}</div>
                {b.lines.map((l) => (
                  <div key={l} className="text-sm tabular-nums">
                    {l}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-4 text-sm text-muted-foreground">
          <a href="#/pipeline" className="font-medium text-primary underline-offset-4 hover:underline">
            Open the ETL pipeline
          </a>{" "}
          to add new activity and watch an incremental load.
        </p>
      </CardContent>
    </Card>
  )
}
