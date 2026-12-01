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

const CATEGORY_ORDER = ["Kopi", "Non-Kopi", "Makanan Ringan"]
const key = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "_")

/** "Walk-in" di database = pelanggan yang bukan member. */
const customerType = (v: string) => (v === "Walk-in" ? "Non-member" : v)

/** Ubah baris panjang (satu per tahun+kategori) menjadi satu baris per tahun dengan kolom per kategori. */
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
        title="Kategori & Segmen"
        description="Performa Kopi, Non-Kopi, dan Makanan Ringan, serta siapa pembelinya."
      />
      <QueryState query={query}>
        {(d) => {
          const categories = CATEGORY_ORDER.filter((c) => d.yearly.rows.some((r) => r.kategori === c))
          const years = [...new Set(d.yearly.rows.map((r) => Number(r.tahun)))]
          const memberTypes = [...new Set(d.segments.rows.map((r) => String(r.tipe_pelanggan)))]
          return (
            <>
              <Section
                title="Omzet per kategori per tahun"
                description="Beserta kontribusi tiap kategori terhadap omzet tahun tersebut (vw_kategori_tahunan)."
                sql={d.yearly.sql}
                table={
                  <DataTable
                    rows={d.yearly.rows}
                    columns={[
                      { key: "tahun", label: "Tahun" },
                      { key: "kategori", label: "Kategori" },
                      { key: "qty_terjual", label: "Item terjual", align: "right", format: (v) => num(v) },
                      { key: "omset", label: "Omzet", align: "right", format: rupiah },
                      { key: "profit", label: "Laba", align: "right", format: rupiah },
                      {
                        key: "kontribusi_omset_persen",
                        label: "Kontribusi omzet",
                        align: "right",
                        format: (v) => pct(v),
                      },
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
                title={`Slice and dice: kategori × tipe pelanggan, ${d.year}`}
                description="Item yang dibeli member vs non-member (vw_kategori_segmen)."
                sql={d.segments.sql.replace(":year", String(d.year))}
                action={<YearSelect years={years} value={d.year} onChange={setYear} />}
                table={
                  <DataTable
                    rows={d.segments.rows}
                    columns={[
                      { key: "kategori", label: "Kategori" },
                      { key: "tipe_pelanggan", label: "Tipe pelanggan", format: (v) => customerType(String(v)) },
                      { key: "qty", label: "Item terjual", align: "right", format: (v) => num(v) },
                      { key: "omset", label: "Omzet", align: "right", format: rupiah },
                    ]}
                  />
                }
              >
                <ColumnChart
                  data={pivot(d.segments.rows, "kategori", "tipe_pelanggan", "qty")}
                  x="kategori"
                  series={memberTypes.map((m) => ({ key: key(m), label: customerType(m) }))}
                  format={(v) => `${num(v)} item`}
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
