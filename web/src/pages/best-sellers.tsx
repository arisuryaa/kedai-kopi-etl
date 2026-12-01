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
        title="Best Sellers"
        description="The most popular products, and which categories customers buy together on one receipt."
      />
      <QueryState query={query}>
        {(d) => (
          <div className="grid gap-4 xl:grid-cols-2">
            <Section
              title="Top 10 products by items sold"
              description="All sizes and price versions of a product are combined (vw_best_seller)."
              sql={d.products.sql.replace(":limit", "10")}
              table={
                <DataTable
                  rows={d.products.rows}
                  columns={[
                    { key: "peringkat", label: "Rank" },
                    { key: "nama_produk", label: "Product" },
                    { key: "kategori", label: "Category" },
                    { key: "total_qty", label: "Items sold", align: "right", format: (v) => num(v) },
                    { key: "total_omset", label: "Revenue", align: "right", format: rupiah },
                    { key: "kontribusi_qty_persen", label: "Share of items", align: "right", format: (v) => pct(v) },
                  ]}
                />
              }
            >
              <RankingChart
                data={d.products.rows}
                x="nama_produk"
                series={[{ key: "total_qty", label: "Items sold" }]}
                format={(v) => `${num(v)} items`}
                axisFormat={numShort}
                labelWidth={170}
              />
            </Section>
            <Section
              title="Categories bought together"
              description="Receipts that contain more than one category, using the receipt number as a degenerate dimension (query 8)."
              sql={d.combos.sql}
              table={
                <DataTable
                  rows={d.combos.rows}
                  columns={[
                    { key: "combo", label: "Combination" },
                    { key: "jumlah_struk", label: "Receipts", align: "right", format: (v) => num(v) },
                  ]}
                />
              }
            >
              <RankingChart
                data={d.combos.rows}
                x="combo"
                series={[{ key: "jumlah_struk", label: "Receipts" }]}
                format={(v) => `${num(v)} receipts`}
                axisFormat={numShort}
                labelWidth={200}
              />
            </Section>
          </div>
        )}
      </QueryState>
    </>
  )
}
