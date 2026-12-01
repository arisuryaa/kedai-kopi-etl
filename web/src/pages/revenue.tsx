import { useState } from "react"

import { ColumnChart } from "@/components/charts"
import { DataTable } from "@/components/data-table"
import { PageHeader, QueryState } from "@/components/page"
import { Section } from "@/components/section"
import { YearSelect } from "@/components/year-select"
import { type Dataset, useApi, type Value } from "@/lib/api"
import { MONTHS, pct, rupiah, rupiahShort } from "@/lib/format"

interface Revenue {
  year: number
  yearly: Dataset
  monthly: Dataset
}

const SERIES = [
  { key: "total_omset", label: "Omzet" },
  { key: "total_profit", label: "Laba" },
]

const COLUMNS = [
  { key: "total_omset", label: "Omzet", align: "right" as const, format: rupiah },
  { key: "total_profit", label: "Laba", align: "right" as const, format: rupiah },
  { key: "margin_persen", label: "Margin", align: "right" as const, format: (v: Value) => pct(v) },
]

export function RevenuePage() {
  const [year, setYear] = useState<number | null>(null)
  const query = useApi<Revenue>(year ? `/analysis/revenue?year=${year}` : "/analysis/revenue")
  return (
    <>
      <PageHeader
        title="Omzet & Laba"
        description="Roll-up: total omzet dan laba per tahun. Drill-down: bulan-bulan dalam satu tahun."
      />
      <QueryState query={query}>
        {(d) => {
          const years = d.yearly.rows.map((r) => Number(r.tahun))
          return (
            <div className="grid gap-4 xl:grid-cols-2">
              <Section
                title="Per tahun (roll-up)"
                description="Bisnis tumbuh setiap tahun karena outlet baru dibuka. Tahun terakhir mungkin belum lengkap."
                sql={d.yearly.sql}
                table={<DataTable rows={d.yearly.rows} columns={[{ key: "tahun", label: "Tahun" }, ...COLUMNS]} />}
              >
                <ColumnChart data={d.yearly.rows} x="tahun" series={SERIES} format={rupiah} axisFormat={rupiahShort} />
              </Section>
              <Section
                title={`Per bulan di tahun ${d.year} (drill-down)`}
                description="Pilih tahun untuk melihat detail per bulan."
                sql={d.monthly.sql.replace(":year", String(d.year))}
                action={<YearSelect years={years} value={d.year} onChange={setYear} />}
                table={
                  <DataTable
                    rows={d.monthly.rows}
                    columns={[{ key: "bulan_no", label: "Bulan", format: (v) => MONTHS[Number(v) - 1] }, ...COLUMNS]}
                  />
                }
              >
                <ColumnChart
                  data={d.monthly.rows}
                  x="bulan_no"
                  xFormat={(v) => MONTHS[Number(v) - 1]}
                  series={SERIES}
                  format={rupiah}
                  axisFormat={rupiahShort}
                />
              </Section>
            </div>
          )
        }}
      </QueryState>
    </>
  )
}
