import { RankingChart } from "@/components/charts"
import { DataTable } from "@/components/data-table"
import { PageHeader, QueryState, Stat } from "@/components/page"
import { Section } from "@/components/section"
import { type Dataset, useApi } from "@/lib/api"
import { num, rupiah, rupiahShort, signedPct } from "@/lib/format"

interface Promotions {
  by_promo: Dataset
  promo_vs_none: Dataset
}

export function PromotionsPage() {
  const query = useApi<Promotions>("/analysis/promotions")
  return (
    <>
      <PageHeader
        title="Promo"
        description="Berapa biaya tiap promo, dan apakah struk ber-promo nilainya lebih besar."
      />
      <QueryState query={query}>
        {(d) => {
          const withPromo = d.promo_vs_none.rows.find((r) => r.jenis_transaksi === "Ber-Promo")
          const without = d.promo_vs_none.rows.find((r) => r.jenis_transaksi === "Non-Promo")
          const diff =
            withPromo && without
              ? (100 * (Number(withPromo.rata_total_penjualan) - Number(without.rata_total_penjualan))) /
                Number(without.rata_total_penjualan)
              : null
          return (
            <>
              <Section
                title="Struk ber-promo vs tanpa promo"
                description="Rata-rata nilai struk dan jumlah item per struk (vw_promo_vs_nonpromo)."
                sql={d.promo_vs_none.sql}
                mainLabel="Ringkasan"
                table={
                  <DataTable
                    rows={d.promo_vs_none.rows}
                    columns={[
                      { key: "jenis_transaksi", label: "Jenis struk" },
                      { key: "jumlah_transaksi", label: "Jumlah struk", align: "right", format: (v) => num(v) },
                      { key: "rata_total_penjualan", label: "Rata-rata struk", align: "right", format: rupiah },
                      { key: "rata_item_per_struk", label: "Rata-rata item", align: "right", format: (v) => num(v, 2) },
                    ]}
                  />
                }
              >
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Stat
                    label="Ber-promo · rata-rata struk"
                    value={rupiah(withPromo?.rata_total_penjualan)}
                    hint={`${num(withPromo?.jumlah_transaksi)} struk`}
                  />
                  <Stat
                    label="Tanpa promo · rata-rata struk"
                    value={rupiah(without?.rata_total_penjualan)}
                    hint={`${num(without?.jumlah_transaksi)} struk`}
                  />
                  <Stat
                    label="Ber-promo · item per struk"
                    value={num(withPromo?.rata_item_per_struk, 2)}
                    hint={`Nilai struk ${signedPct(diff)} dibanding tanpa promo`}
                  />
                  <Stat label="Tanpa promo · item per struk" value={num(without?.rata_item_per_struk, 2)} />
                </div>
              </Section>
              <Section
                title="Total diskon per promo"
                description="Diskon yang diberikan dan omzet baris struk yang memakai tiap promo (vw_total_diskon_promo)."
                sql={d.by_promo.sql}
                table={
                  <DataTable
                    rows={d.by_promo.rows}
                    columns={[
                      { key: "nama_promo", label: "Promo" },
                      { key: "baris_terpakai", label: "Baris", align: "right", format: (v) => num(v) },
                      { key: "struk_terpakai", label: "Struk", align: "right", format: (v) => num(v) },
                      { key: "total_diskon", label: "Total diskon", align: "right", format: rupiah },
                      {
                        key: "omset_transaksi_berpromo",
                        label: "Omzet baris ber-promo",
                        align: "right",
                        format: rupiah,
                      },
                    ]}
                  />
                }
              >
                <RankingChart
                  data={[...d.by_promo.rows].sort((a, b) => Number(b.total_diskon) - Number(a.total_diskon))}
                  x="nama_promo"
                  series={[{ key: "total_diskon", label: "Total diskon" }]}
                  format={rupiah}
                  axisFormat={rupiahShort}
                  labelWidth={180}
                />
              </Section>
            </>
          )
        }}
      </QueryState>
    </>
  )
}
