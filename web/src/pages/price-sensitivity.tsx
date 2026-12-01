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
        title="Sensitivitas Harga"
        description="dim_produk menyimpan semua harga lama (SCD Tipe 2), sehingga setiap penjualan terhubung ke harga yang berlaku pada hari itu."
      />
      <QueryState query={query}>
        {(d) => {
          const selected = d.products.find((p) => p.value === d.product)
          return (
            <>
              <Section
                title={`Riwayat harga: ${selected?.label ?? d.product}`}
                description="Semua versi produk di dim_produk. Saat harga berubah, baris baru ditambahkan; baris lama ditutup, tidak pernah ditimpa (kueri no. 11)."
                sql={d.versions.sql.replace(":product", `'${d.product}'`)}
                mainLabel="Versi"
                action={
                  <Select value={d.product} onValueChange={setProduct}>
                    <SelectTrigger size="sm" className="w-64" aria-label="Produk">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {d.products.map((p) => (
                        <SelectItem key={p.value} value={p.value}>
                          {p.label} · {p.versions} versi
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
                    { key: "produk_sk", label: "Kunci surrogate", className: "font-mono text-xs" },
                    { key: "ukuran", label: "Ukuran" },
                    { key: "harga_jual", label: "Harga jual", align: "right", format: rupiah },
                    { key: "hpp", label: "HPP", align: "right", format: rupiah },
                    { key: "valid_from", label: "Berlaku dari", format: (v) => date(v) },
                    { key: "valid_to", label: "Berlaku sampai", format: (v) => date(v) },
                    {
                      key: "is_current",
                      label: "Status",
                      format: (v) => (Number(v) ? <Badge>Berlaku</Badge> : <Badge variant="outline">Histori</Badge>),
                    },
                  ]}
                />
              </Section>

              <Section
                title="Elastisitas harga setelah setiap perubahan harga"
                description={
                  <>
                    Jumlah item mentah naik terus karena bisnis tumbuh, jadi elastisitas memakai <i>pangsa</i> produk
                    terhadap total item terjual. Elastisitas = % perubahan pangsa ÷ % perubahan harga. Di bawah −1
                    berarti permintaan bereaksi kuat (vw_sensitivitas_harga).
                  </>
                }
                sql={d.elasticity.sql}
                action={
                  <div className="flex gap-3">
                    <Swatch color="var(--negative)">Pangsa turun</Swatch>
                    <Swatch color="var(--positive)">Pangsa naik</Swatch>
                  </div>
                }
                table={
                  <DataTable
                    rows={d.elasticity.rows}
                    columns={[
                      { key: "nama_produk", label: "Produk" },
                      { key: "ukuran", label: "Ukuran" },
                      { key: "valid_from", label: "Harga baru sejak", format: (v) => date(v) },
                      { key: "harga_jual", label: "Harga baru", align: "right", format: rupiah },
                      {
                        key: "perubahan_harga_persen",
                        label: "Perubahan harga",
                        align: "right",
                        format: (v) => signedPct(v),
                      },
                      {
                        key: "perubahan_qty_mentah_persen",
                        label: "Jumlah mentah / bulan",
                        align: "right",
                        format: (v) => signedPct(v),
                      },
                      { key: "pangsa_qty_persen", label: "Pangsa item", align: "right", format: (v) => pct(v, 2) },
                      {
                        key: "perubahan_pangsa_persen",
                        label: "Perubahan pangsa",
                        align: "right",
                        format: (v) => signedPct(v),
                      },
                      { key: "elastisitas", label: "Elastisitas", align: "right", format: (v) => num(v, 2) },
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
                  series={[{ key: "elastisitas", label: "Elastisitas" }]}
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
