import { RankingChart } from "@/components/charts"
import { DataTable } from "@/components/data-table"
import { PageHeader, QueryState } from "@/components/page"
import { Section } from "@/components/section"
import { type Dataset, useApi } from "@/lib/api"
import { num, numShort, pct, rupiah } from "@/lib/format"

interface BestSellers {
  products: Dataset
  combos: Dataset
}

export function BestSellersPage() {
  const query = useApi<BestSellers>("/analysis/best-sellers")
  return (
    <>
      <PageHeader
        title="Produk Terlaris"
        description="Produk paling populer, dan kategori apa saja yang dibeli bersamaan dalam satu struk."
      />
      <QueryState query={query}>
        {(d) => (
          <div className="grid gap-4 xl:grid-cols-2">
            <Section
              title="10 produk terlaris berdasarkan jumlah item"
              description="Semua ukuran dan versi harga satu produk digabung (vw_best_seller)."
              sql={d.products.sql.replace(":limit", "10")}
              table={
                <DataTable
                  rows={d.products.rows}
                  columns={[
                    { key: "peringkat", label: "Peringkat" },
                    { key: "nama_produk", label: "Produk" },
                    { key: "kategori", label: "Kategori" },
                    { key: "total_qty", label: "Item terjual", align: "right", format: (v) => num(v) },
                    { key: "total_omset", label: "Omzet", align: "right", format: rupiah },
                    { key: "kontribusi_qty_persen", label: "Kontribusi item", align: "right", format: (v) => pct(v) },
                  ]}
                />
              }
            >
              <RankingChart
                data={d.products.rows}
                x="nama_produk"
                series={[{ key: "total_qty", label: "Item terjual" }]}
                format={(v) => `${num(v)} item`}
                axisFormat={numShort}
                labelWidth={170}
              />
            </Section>
            <Section
              title="Kategori yang dibeli bersamaan"
              description="Struk yang berisi lebih dari satu kategori, memakai nomor struk sebagai degenerate dimension (query no. 8)."
              sql={d.combos.sql}
              table={
                <DataTable
                  rows={d.combos.rows}
                  columns={[
                    { key: "combo", label: "Kombinasi" },
                    { key: "jumlah_struk", label: "Jumlah struk", align: "right", format: (v) => num(v) },
                  ]}
                />
              }
            >
              <RankingChart
                data={d.combos.rows}
                x="combo"
                series={[{ key: "jumlah_struk", label: "Jumlah struk" }]}
                format={(v) => `${num(v)} struk`}
                axisFormat={numShort}
                labelWidth={230}
              />
            </Section>
          </div>
        )}
      </QueryState>
    </>
  )
}
