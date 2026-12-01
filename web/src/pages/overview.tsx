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
        title="Ringkasan"
        description="Data penjualan Kedai Kopi Nusantara yang dipindahkan dari database operasional (OLTP) ke gudang data oleh mesin ETL."
      />
      <QueryState query={query}>
        {(d) => {
          const t = d.totals
          const margin = (100 * t.profit) / t.revenue
          return (
            <>
              <p className="-mt-2 text-sm text-muted-foreground">
                Data dari <b className="text-foreground">{date(t.first_day)}</b> sampai{" "}
                <b className="text-foreground">{date(t.last_day)}</b> · {d.counts.outlets} outlet ·{" "}
                {num(d.counts.members)} member · {d.counts.products} produk · {d.counts.employees} karyawan
              </p>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Stat label="Omzet" value={rupiahShort(t.revenue)} hint={rupiah(t.revenue)} />
                <Stat label="Laba" value={rupiahShort(t.profit)} hint={`Margin ${pct(margin)} setelah HPP`} />
                <Stat label="Transaksi" value={num(t.transactions)} hint={`${num(t.items)} item terjual`} />
                <Stat
                  label="Rata-rata per struk"
                  value={rupiah(t.revenue / t.transactions)}
                  hint={`${rupiahShort(t.discount)} diberikan sebagai diskon`}
                />
              </div>

              <Section
                title="Omzet dan laba per bulan"
                description="Seluruh bulan di gudang data (vw_omset_bulanan)."
                sql={d.monthly.sql}
                table={
                  <DataTable
                    maxHeight={360}
                    rows={d.monthly.rows}
                    columns={[
                      { key: "tahun_bulan", label: "Bulan", format: (v) => yearMonth(v) },
                      { key: "total_omset", label: "Omzet", align: "right", format: rupiah },
                      { key: "total_profit", label: "Laba", align: "right", format: rupiah },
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
                    { key: "total_omset", label: "Omzet" },
                    { key: "total_profit", label: "Laba" },
                  ]}
                  format={rupiah}
                  axisFormat={rupiahShort}
                />
              </Section>

              <div className="grid items-start gap-4 lg:grid-cols-5">
                <PipelineSummary data={d} />
                <Section
                  className="lg:col-span-2"
                  title="Tabel gudang data"
                  description="Jumlah baris setiap tabel (kueri no. 0)."
                  sql={d.table_sizes.sql}
                  mainLabel="Baris"
                >
                  <DataTable
                    rows={d.table_sizes.rows}
                    columns={[
                      { key: "tabel", label: "Tabel", className: "font-mono text-xs" },
                      { key: "baris", label: "Baris", align: "right", format: (v) => num(v) },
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
      subtitle: "kedai_oltp · 10 tabel",
      lines: [`${num(data.source.transactions)} transaksi`, `${num(data.source.detail_rows)} baris detail struk`],
    },
    {
      title: "Mesin ETL",
      subtitle: "ekstrak → transformasi → muat",
      lines: run.run_id
        ? [`${num(run.rows_rejected)} baris ditolak`, `${num(run.rows_corrected)} subtotal dikoreksi`]
        : ["Belum pernah dijalankan"],
    },
    {
      title: "Gudang data",
      subtitle: "dwh_kedai_kopi · skema galaksi",
      lines: [
        `${numShort(data.totals.transactions)} struk (fact_transaksi)`,
        `${data.counts.products} produk, 9 dimensi`,
      ],
    },
  ]
  return (
    <Card className="lg:col-span-3">
      <CardHeader>
        <CardTitle>Alur data</CardTitle>
        <CardDescription>
          {run.run_id ? (
            <span className="inline-flex flex-wrap items-center gap-2">
              ETL terakhir: proses #{run.run_id} ({run.mode_run === "FULL" ? "penuh" : "inkremental"})
              <Badge variant={ok ? "secondary" : "destructive"}>
                {ok ? <CircleCheck /> : <CircleX />}
                {ok ? "Berhasil" : run.status === "RUNNING" ? "Berjalan" : "Gagal"}
              </Badge>
              {dateTime(run.start_time)} · durasi {seconds(run.start_time, run.end_time)}
            </span>
          ) : (
            "ETL belum pernah dijalankan."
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
            Buka halaman Proses ETL
          </a>{" "}
          untuk menambah aktivitas baru dan melihat pemuatan inkremental berjalan.
        </p>
      </CardContent>
    </Card>
  )
}
