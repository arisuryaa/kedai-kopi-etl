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
        title="Outlet & Wilayah"
        description="Roll-up ke wilayah (Bali, Jawa), lalu drill-down ke lima outlet."
      />
      <QueryState query={query}>
        {(d) => {
          const total = d.regions.rows.reduce((s, r) => s + Number(r.omset), 0)
          return (
            <>
              <Section
                title="Per wilayah (roll-up)"
                description="Omzet dan laba per wilayah (kueri no. 2)."
                sql={d.regions.sql}
                mainLabel="Ringkasan"
                table={
                  <DataTable
                    rows={d.regions.rows}
                    columns={[
                      { key: "region", label: "Wilayah" },
                      { key: "omset", label: "Omzet", align: "right", format: rupiah },
                      { key: "profit", label: "Laba", align: "right", format: rupiah },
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
                      hint={`${pct((100 * Number(r.omset)) / total)} dari total omzet · laba ${rupiahShort(r.profit)}`}
                    />
                  ))}
                </div>
              </Section>
              <Section
                title="Per outlet (drill-down)"
                description="Total omzet per outlet, semua tahun (vw_performa_outlet). Outlet yang lebih baru punya waktu berjualan lebih singkat."
                sql={d.outlets.sql}
                table={
                  <DataTable
                    rows={d.outlets.rows}
                    columns={[
                      { key: "region", label: "Wilayah" },
                      { key: "nama_outlet", label: "Outlet" },
                      { key: "jumlah_transaksi", label: "Transaksi", align: "right", format: (v) => num(v) },
                      { key: "total_omset", label: "Omzet", align: "right", format: rupiah },
                      { key: "total_profit", label: "Laba", align: "right", format: rupiah },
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
                  series={[{ key: "total_omset", label: "Omzet" }]}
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
