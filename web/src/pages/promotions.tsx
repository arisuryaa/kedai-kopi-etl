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
      <PageHeader title="Promotions" description="How much each promotion cost, and whether promo receipts are bigger." />
      <QueryState query={query}>
        {(d) => {
          const withPromo = d.promo_vs_none.rows.find((r) => r.jenis_transaksi === "With promo")
          const without = d.promo_vs_none.rows.find((r) => r.jenis_transaksi === "Without promo")
          const diff =
            withPromo && without
              ? (100 * (Number(withPromo.rata_total_penjualan) - Number(without.rata_total_penjualan))) /
                Number(without.rata_total_penjualan)
              : null
          return (
            <>
              <Section
                title="Receipts with a promotion vs without"
                description="Average receipt value and items per receipt (vw_promo_vs_nonpromo)."
                sql={d.promo_vs_none.sql}
                mainLabel="Summary"
                table={
                  <DataTable
                    rows={d.promo_vs_none.rows}
                    columns={[
                      { key: "jenis_transaksi", label: "Receipt type" },
                      { key: "jumlah_transaksi", label: "Receipts", align: "right", format: (v) => num(v) },
                      { key: "rata_total_penjualan", label: "Avg receipt", align: "right", format: rupiah },
                      { key: "rata_item_per_struk", label: "Avg items", align: "right", format: (v) => num(v, 2) },
                    ]}
                  />
                }
              >
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Stat label="With promo · avg receipt" value={rupiah(withPromo?.rata_total_penjualan)} hint={`${num(withPromo?.jumlah_transaksi)} receipts`} />
                  <Stat label="Without promo · avg receipt" value={rupiah(without?.rata_total_penjualan)} hint={`${num(without?.jumlah_transaksi)} receipts`} />
                  <Stat label="With promo · items per receipt" value={num(withPromo?.rata_item_per_struk, 2)} hint={`${signedPct(diff)} receipt value vs without promo`} />
                  <Stat label="Without promo · items per receipt" value={num(without?.rata_item_per_struk, 2)} />
                </div>
              </Section>
              <Section
                title="Total discount per promotion"
                description="Discount given and revenue of the receipt lines that used each promotion (vw_total_diskon_promo)."
                sql={d.by_promo.sql}
                table={
                  <DataTable
                    rows={d.by_promo.rows}
                    columns={[
                      { key: "nama_promo", label: "Promotion" },
                      { key: "baris_terpakai", label: "Lines", align: "right", format: (v) => num(v) },
                      { key: "struk_terpakai", label: "Receipts", align: "right", format: (v) => num(v) },
                      { key: "total_diskon", label: "Total discount", align: "right", format: rupiah },
                      { key: "omset_transaksi_berpromo", label: "Revenue of those lines", align: "right", format: rupiah },
                    ]}
                  />
                }
              >
                <RankingChart
                  data={[...d.by_promo.rows].sort((a, b) => Number(b.total_diskon) - Number(a.total_diskon))}
                  x="nama_promo"
                  series={[{ key: "total_diskon", label: "Total discount" }]}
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
