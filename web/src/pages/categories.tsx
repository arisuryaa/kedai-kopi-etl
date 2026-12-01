import { useState } from "react"

import { ColumnChart } from "@/components/charts"
import { DataTable } from "@/components/data-table"
import { PageHeader, QueryState } from "@/components/page"
import { Section } from "@/components/section"
import { YearSelect } from "@/components/year-select"
import { type Dataset, type Row, useApi } from "@/lib/api"
import { num, numShort, pct, rupiah, rupiahShort } from "@/lib/format"

interface Categories {
  year: number
  yearly: Dataset
  segments: Dataset
}

const CATEGORY_ORDER = ["Coffee", "Non-Coffee", "Snacks"]
const key = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "_")

/** Turn long rows (one per year+category) into one row per year with a column per category. */
function pivot(rows: Row[], index: string, column: string, value: string): Row[] {
  const out = new Map<string, Row>()
  for (const r of rows) {
    const id = String(r[index])
    const row = out.get(id) ?? { [index]: id }
    row[key(String(r[column]))] = r[value]
    out.set(id, row)
  }
  return [...out.values()]
}

export function CategoriesPage() {
  const [year, setYear] = useState<number | null>(null)
  const query = useApi<Categories>(year ? `/analysis/categories?year=${year}` : "/analysis/categories")
  return (
    <>
      <PageHeader
        title="Categories & Segments"
        description="How Coffee, Non-Coffee and Snacks perform, and who buys them."
      />
      <QueryState query={query}>
        {(d) => {
          const categories = CATEGORY_ORDER.filter((c) => d.yearly.rows.some((r) => r.kategori === c))
          const years = [...new Set(d.yearly.rows.map((r) => Number(r.tahun)))]
          const memberTypes = [...new Set(d.segments.rows.map((r) => String(r.tipe_pelanggan)))]
          return (
            <>
              <Section
                title="Revenue per category per year"
                description="With each category's share of that year's revenue (vw_kategori_tahunan)."
                sql={d.yearly.sql}
                table={
                  <DataTable
                    rows={d.yearly.rows}
                    columns={[
                      { key: "tahun", label: "Year" },
                      { key: "kategori", label: "Category" },
                      { key: "qty_terjual", label: "Items sold", align: "right", format: (v) => num(v) },
                      { key: "omset", label: "Revenue", align: "right", format: rupiah },
                      { key: "profit", label: "Profit", align: "right", format: rupiah },
                      { key: "kontribusi_omset_persen", label: "Share of revenue", align: "right", format: (v) => pct(v) },
                    ]}
                  />
                }
              >
                <ColumnChart
                  data={pivot(d.yearly.rows, "tahun", "kategori", "omset")}
                  x="tahun"
                  series={categories.map((c) => ({ key: key(c), label: c }))}
                  format={rupiah}
                  axisFormat={rupiahShort}
                />
              </Section>
              <Section
                title={`Slice and dice: category × customer type, ${d.year}`}
                description="Items sold to members vs walk-in customers (vw_kategori_segmen)."
                sql={d.segments.sql.replace(":year", String(d.year))}
                action={<YearSelect years={years} value={d.year} onChange={setYear} />}
                table={
                  <DataTable
                    rows={d.segments.rows}
                    columns={[
                      { key: "kategori", label: "Category" },
                      { key: "tipe_pelanggan", label: "Customer type" },
                      { key: "qty", label: "Items sold", align: "right", format: (v) => num(v) },
                      { key: "omset", label: "Revenue", align: "right", format: rupiah },
                    ]}
                  />
                }
              >
                <ColumnChart
                  data={pivot(d.segments.rows, "kategori", "tipe_pelanggan", "qty")}
                  x="kategori"
                  series={memberTypes.map((m) => ({ key: key(m), label: m }))}
                  format={(v) => `${num(v)} items`}
                  axisFormat={numShort}
                />
              </Section>
            </>
          )
        }}
      </QueryState>
    </>
  )
}
