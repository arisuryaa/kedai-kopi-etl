import { useState } from "react"

import { RankingChart, Swatch } from "@/components/charts"
import { DataTable } from "@/components/data-table"
import { PageHeader, QueryState } from "@/components/page"
import { Section } from "@/components/section"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { type Dataset, useApi } from "@/lib/api"
import { date, num, pct, rupiah, signedPct } from "@/lib/format"

interface PriceSensitivity {
  products: { value: string; label: string; versions: number }[]
  product: string
  versions: Dataset
  elasticity: Dataset
}

export function PriceSensitivityPage() {
  const [product, setProduct] = useState<string | null>(null)
  const query = useApi<PriceSensitivity>(
    product ? `/analysis/price-sensitivity?product=${encodeURIComponent(product)}` : "/analysis/price-sensitivity",
  )
  return (
    <>
      <PageHeader
        title="Price Sensitivity"
        description="dim_produk keeps every past price (SCD Type 2), so each sale is linked to the price that applied on that day."
      />
      <QueryState query={query}>
        {(d) => {
          const selected = d.products.find((p) => p.value === d.product)
          return (
            <>
              <Section
                title={`Price history: ${selected?.label ?? d.product}`}
                description="Every version of the product in dim_produk. A new row is added when the price changes; old rows are closed, never overwritten (query 11)."
                sql={d.versions.sql.replace(":product", `'${d.product}'`)}
                mainLabel="Versions"
                action={
                  <Select value={d.product} onValueChange={setProduct}>
                    <SelectTrigger size="sm" className="w-64" aria-label="Product">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {d.products.map((p) => (
                        <SelectItem key={p.value} value={p.value}>
                          {p.label} · {p.versions} {p.versions === 1 ? "version" : "versions"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                }
              >
                <DataTable
                  rows={d.versions.rows}
                  rowClassName={(r) => (Number(r.is_current) ? "bg-primary/5" : undefined)}
                  columns={[
                    { key: "produk_sk", label: "Surrogate key", className: "font-mono text-xs" },
                    { key: "ukuran", label: "Size" },
                    { key: "harga_jual", label: "Price", align: "right", format: rupiah },
                    { key: "hpp", label: "Cost (COGS)", align: "right", format: rupiah },
                    { key: "valid_from", label: "Valid from", format: (v) => date(v) },
                    { key: "valid_to", label: "Valid to", format: (v) => date(v) },
                    {
                      key: "is_current",
                      label: "Status",
                      format: (v) =>
                        Number(v) ? <Badge>Current</Badge> : <Badge variant="outline">Historical</Badge>,
                    },
                  ]}
                />
              </Section>

              <Section
                title="Price elasticity after each price change"
                description={
                  <>
                    Raw quantity rises over time because the business keeps growing, so elasticity uses the product's{" "}
                    <i>share</i> of all items sold. Elasticity = % change in share ÷ % change in price. Below −1, demand
                    reacted strongly (vw_sensitivitas_harga).
                  </>
                }
                sql={d.elasticity.sql}
                action={
                  <div className="flex gap-3">
                    <Swatch color="var(--negative)">Share fell</Swatch>
                    <Swatch color="var(--positive)">Share rose</Swatch>
                  </div>
                }
                table={
                  <DataTable
                    rows={d.elasticity.rows}
                    columns={[
                      { key: "nama_produk", label: "Product" },
                      { key: "ukuran", label: "Size" },
                      { key: "valid_from", label: "New price from", format: (v) => date(v) },
                      { key: "harga_jual", label: "New price", align: "right", format: rupiah },
                      { key: "perubahan_harga_persen", label: "Price change", align: "right", format: (v) => signedPct(v) },
                      { key: "perubahan_qty_mentah_persen", label: "Raw qty / month", align: "right", format: (v) => signedPct(v) },
                      { key: "pangsa_qty_persen", label: "Share of items", align: "right", format: (v) => pct(v, 2) },
                      { key: "perubahan_pangsa_persen", label: "Share change", align: "right", format: (v) => signedPct(v) },
                      { key: "elastisitas", label: "Elasticity", align: "right", format: (v) => num(v, 2) },
                    ]}
                  />
                }
              >
                <RankingChart
                  data={d.elasticity.rows.map((r) => ({
                    ...r,
                    label: `${r.nama_produk} (${r.ukuran}) · ${date(r.valid_from)}`,
                  }))}
                  x="label"
                  series={[{ key: "elastisitas", label: "Elasticity" }]}
                  format={(v) => num(v, 2)}
                  axisFormat={(v) => num(v, 1)}
                  colorOf={(r) => (Number(r.elastisitas) < 0 ? "var(--negative)" : "var(--positive)")}
                  labelWidth={290}
                />
              </Section>
            </>
          )
        }}
      </QueryState>
    </>
  )
}
