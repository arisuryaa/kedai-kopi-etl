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
  { key: "total_omset", label: "Revenue" },
  { key: "total_profit", label: "Profit" },
]

const COLUMNS = [
  { key: "total_omset", label: "Revenue", align: "right" as const, format: rupiah },
  { key: "total_profit", label: "Profit", align: "right" as const, format: rupiah },
  { key: "margin_persen", label: "Margin", align: "right" as const, format: (v: Value) => pct(v) },
]

export function RevenuePage() {
  const [year, setYear] = useState<number | null>(null)
  const query = useApi<Revenue>(year ? `/analysis/revenue?year=${year}` : "/analysis/revenue")
  return (
    <>
      <PageHeader
        title="Revenue & Profit"
        description="Roll-up: total revenue and profit per year. Drill-down: the months of one year."
      />
      <QueryState query={query}>
        {(d) => {
          const years = d.yearly.rows.map((r) => Number(r.tahun))
          return (
            <div className="grid gap-4 xl:grid-cols-2">
              <Section
                title="Per year (roll-up)"
                description="The business grows every year as new outlets open. The latest year may not be complete yet."
                sql={d.yearly.sql}
                table={
                  <DataTable rows={d.yearly.rows} columns={[{ key: "tahun", label: "Year" }, ...COLUMNS]} />
                }
              >
                <ColumnChart data={d.yearly.rows} x="tahun" series={SERIES} format={rupiah} axisFormat={rupiahShort} />
              </Section>
              <Section
                title={`Per month in ${d.year} (drill-down)`}
                description="Pick a year to drill into."
                sql={d.monthly.sql.replace(":year", String(d.year))}
                action={<YearSelect years={years} value={d.year} onChange={setYear} />}
                table={
                  <DataTable
                    rows={d.monthly.rows}
                    columns={[{ key: "bulan_no", label: "Month", format: (v) => MONTHS[Number(v) - 1] }, ...COLUMNS]}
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
