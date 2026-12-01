import { RankingChart } from "@/components/charts"
import { DataTable } from "@/components/data-table"
import { PageHeader, QueryState, Stat } from "@/components/page"
import { Section } from "@/components/section"
import { type Dataset, useApi } from "@/lib/api"
import { num, pct, rupiah, rupiahShort } from "@/lib/format"

interface Outlets {
  regions: Dataset
  outlets: Dataset
}

export function OutletsPage() {
  const query = useApi<Outlets>("/analysis/outlets")
  return (
    <>
      <PageHeader
        title="Outlets & Regions"
        description="Roll-up to region (Bali, Java), then drill down to the five outlets."
      />
      <QueryState query={query}>
        {(d) => {
          const total = d.regions.rows.reduce((s, r) => s + Number(r.omset), 0)
          return (
            <>
              <Section
                title="Per region (roll-up)"
                description="Revenue and profit per region (query 2)."
                sql={d.regions.sql}
                mainLabel="Summary"
                table={
                  <DataTable
                    rows={d.regions.rows}
                    columns={[
                      { key: "region", label: "Region" },
                      { key: "omset", label: "Revenue", align: "right", format: rupiah },
                      { key: "profit", label: "Profit", align: "right", format: rupiah },
                    ]}
                  />
                }
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  {d.regions.rows.map((r) => (
                    <Stat
                      key={String(r.region)}
                      label={String(r.region)}
                      value={rupiahShort(r.omset)}
                      hint={`${pct((100 * Number(r.omset)) / total)} of all revenue · ${rupiahShort(r.profit)} profit`}
                    />
                  ))}
                </div>
              </Section>
              <Section
                title="Per outlet (drill-down)"
                description="Total revenue per outlet, all years (vw_performa_outlet). Newer outlets have had less time to sell."
                sql={d.outlets.sql}
                table={
                  <DataTable
                    rows={d.outlets.rows}
                    columns={[
                      { key: "region", label: "Region" },
                      { key: "nama_outlet", label: "Outlet" },
                      { key: "jumlah_transaksi", label: "Transactions", align: "right", format: (v) => num(v) },
                      { key: "total_omset", label: "Revenue", align: "right", format: rupiah },
                      { key: "total_profit", label: "Profit", align: "right", format: rupiah },
                      { key: "margin_persen", label: "Margin", align: "right", format: (v) => pct(v) },
                    ]}
                  />
                }
              >
                <RankingChart
                  data={d.outlets.rows.map((r) => ({
                    ...r,
                    outlet: `${String(r.nama_outlet).replace("Kedai Kopi Nusantara ", "")} (${r.region})`,
                  }))}
                  x="outlet"
                  series={[{ key: "total_omset", label: "Revenue" }]}
                  format={rupiah}
                  axisFormat={rupiahShort}
                  labelWidth={150}
                />
              </Section>
            </>
          )
        }}
      </QueryState>
    </>
  )
}
