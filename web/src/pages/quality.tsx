import { useState } from "react"

import { DataTable } from "@/components/data-table"
import { PageHeader, QueryState, Stat } from "@/components/page"
import { Section } from "@/components/section"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { type Dataset, type Row, type Value, useApi } from "@/lib/api"
import { num, pct, rupiah } from "@/lib/format"

type Fix = "name" | "phone" | "email" | "city" | "gender" | "birth_date"

interface CustomerRow {
  fixes: Fix[]
  [column: string]: Value | Fix[]
}

interface Quality {
  since_run: number
  rejects_by_reason: Dataset
  reject_samples: Row[]
  corrected_subtotals: number
  customers: { total: number; changed: number; counts: Record<Fix, number>; rows: CustomerRow[] }
}

/** Untuk setiap jenis perbaikan: kolom mentah di OLTP dan kolom bersih di dim_customer yang dibandingkan. */
const FIXES: Record<Fix, { label: string; rule: string; raw: string; clean: string; rawLabel: string; cleanLabel: string }> = {
  phone: {
    label: "Nomor HP",
    rule: "+62…, 62…, dan 08… diseragamkan menjadi 08…; tanda “-” dihapus; nomor tidak valid atau kosong menjadi “Tidak Diketahui”.",
    raw: "no_hp",
    clean: "hp_clean",
    rawLabel: "tb_customer.no_hp",
    cleanLabel: "dim_customer.no_hp",
  },
  city: {
    label: "Kota",
    rule: "Spasi dirapikan dan diubah ke Title Case (“DENPASAR ”, “dEnPaSaR” → “Denpasar”).",
    raw: "kota",
    clean: "kota_clean",
    rawLabel: "tb_customer.kota",
    cleanLabel: "dim_customer.kota",
  },
  email: {
    label: "Email",
    rule: "Spasi dirapikan dan diubah ke huruf kecil; email kosong menjadi “Tidak Diketahui”.",
    raw: "email",
    clean: "email_clean",
    rawLabel: "tb_customer.email",
    cleanLabel: "dim_customer.email",
  },
  name: {
    label: "Nama",
    rule: "Spasi berlebih dihapus dan diubah ke Title Case (“  MADE   WIRAWAN ” → “Made Wirawan”).",
    raw: "nama",
    clean: "nama_customer",
    rawLabel: "tb_customer.nama",
    cleanLabel: "dim_customer.nama_customer",
  },
  birth_date: {
    label: "Tanggal lahir",
    rule: "Kelompok usia dihitung dari tanggal lahir; tanggal kosong atau di masa depan menjadi “Tidak Diketahui”.",
    raw: "tgl_lahir",
    clean: "kelompok_usia",
    rawLabel: "tb_customer.tgl_lahir",
    cleanLabel: "dim_customer.kelompok_usia",
  },
  gender: {
    label: "Jenis kelamin",
    rule: "L / P menjadi Laki-laki / Perempuan; nilai kosong menjadi “Tidak Diketahui”.",
    raw: "jenis_kelamin",
    clean: "jk_clean",
    rawLabel: "tb_customer.jenis_kelamin",
    cleanLabel: "dim_customer.jenis_kelamin",
  },
}

/** Nilai mentah ditampilkan dalam tanda kutip agar spasi berlebih terlihat; NULL ditampilkan sebagai NULL. */
function RawValue({ v }: { v: Value | undefined }) {
  if (v === null || v === undefined) return <span className="text-xs text-muted-foreground italic">NULL</span>
  return <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs whitespace-pre">“{String(v)}”</code>
}

export function QualityPage() {
  const query = useApi<Quality>("/quality")
  const [fix, setFix] = useState<Fix>("phone")
  return (
    <>
      <PageHeader
        title="Kualitas Data"
        description="Data contoh sengaja dibuat kotor. Halaman ini menunjukkan apa saja yang dibersihkan, dikoreksi, dan ditolak oleh tahap transformasi."
      />
      <QueryState query={query}>
        {(d) => {
          const c = d.customers
          const rejected = d.rejects_by_reason.rows.reduce((s, r) => s + Number(r.jumlah), 0)
          const f = FIXES[fix]
          const examples = c.rows.filter((r) => r.fixes.includes(fix)).slice(0, 40)
          return (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Stat label="Pelanggan diperiksa" value={num(c.total)} hint="tb_customer → dim_customer" />
                <Stat
                  label="Pelanggan yang diperbaiki"
                  value={num(c.changed)}
                  hint={`${pct((100 * c.changed) / Math.max(c.total, 1))} dari semua pelanggan`}
                />
                <Stat label="Baris struk ditolak" value={num(rejected)} hint="disimpan di etl_reject beserta data mentahnya" />
                <Stat
                  label="Subtotal dihitung ulang"
                  value={num(d.corrected_subtotals)}
                  hint="subtotal OLTP ≠ qty × harga − diskon"
                />
              </div>

              <Card>
                <CardHeader>
                  <CardTitle>Pembersihan data pelanggan: sebelum dan sesudah</CardTitle>
                  <CardDescription>
                    Nilai mentah dari OLTP berdampingan dengan nilai bersih di gudang data. Pilih jenis perbaikan:
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    {(Object.keys(FIXES) as Fix[]).map((k) => (
                      <Button key={k} size="sm" variant={k === fix ? "default" : "outline"} onClick={() => setFix(k)}>
                        {FIXES[k].label}
                        <Badge variant={k === fix ? "secondary" : "outline"} className="ml-1">
                          {num(c.counts[k])}
                        </Badge>
                      </Button>
                    ))}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    <b className="text-foreground">Aturan:</b> {f.rule}
                  </p>
                  <DataTable
                    maxHeight={440}
                    rows={examples as unknown as Row[]}
                    empty="Tidak ada pelanggan yang memerlukan perbaikan ini."
                    columns={[
                      { key: "customer_id", label: "ID" },
                      { key: "nama_customer", label: "Pelanggan" },
                      { key: f.raw, label: `Sebelum · ${f.rawLabel}`, format: (v) => <RawValue v={v} /> },
                      { key: f.clean, label: `Sesudah · ${f.cleanLabel}`, className: "font-medium" },
                    ]}
                  />
                  {c.counts[fix] > examples.length && (
                    <p className="text-xs text-muted-foreground">
                      Menampilkan {examples.length} dari {num(c.counts[fix])} pelanggan.
                    </p>
                  )}
                </CardContent>
              </Card>

              <Section
                title="Baris struk yang ditolak"
                description={
                  <span className="inline-flex flex-wrap items-center gap-2">
                    Baris yang gagal validasi tidak dimuat ke tabel fakta. Baris tersebut disimpan di etl_reject beserta
                    data mentahnya dalam format JSON (sejak proses #{d.since_run}).
                    {d.rejects_by_reason.rows.map((r) => (
                      <Badge key={String(r.alasan)} variant="destructive">
                        {String(r.alasan)}: {num(r.jumlah)}
                      </Badge>
                    ))}
                  </span>
                }
                sql={d.rejects_by_reason.sql.replace(":full", String(d.since_run))}
                mainLabel="Contoh"
              >
                <DataTable
                  maxHeight={420}
                  rows={d.reject_samples}
                  columns={[
                    { key: "kunci_sumber", label: "ID detail", className: "font-mono text-xs" },
                    { key: "no_struk", label: "No. struk", className: "font-mono text-xs" },
                    { key: "produk_id", label: "ID produk", align: "right" },
                    { key: "qty", label: "Jumlah", align: "right", className: "font-semibold" },
                    { key: "harga_satuan", label: "Harga satuan", align: "right", format: rupiah },
                    { key: "diskon", label: "Diskon", align: "right", format: rupiah },
                    { key: "alasan", label: "Alasan" },
                    { key: "run_id", label: "Proses", align: "right" },
                  ]}
                />
              </Section>

              <Card>
                <CardHeader>
                  <CardTitle>Semua aturan transformasi</CardTitle>
                  <CardDescription>Diterapkan oleh etl/transform.py pada setiap proses ETL.</CardDescription>
                </CardHeader>
                <CardContent>
                  <dl className="grid gap-x-8 gap-y-3 text-sm md:grid-cols-2">
                    {RULES.map(([term, text]) => (
                      <div key={term}>
                        <dt className="font-medium">{term}</dt>
                        <dd className="text-muted-foreground">{text}</dd>
                      </div>
                    ))}
                  </dl>
                </CardContent>
              </Card>
            </>
          )
        }}
      </QueryState>
    </>
  )
}

const RULES: [string, string][] = [
  ["Nomor HP", "+62812…, 62812…, dan 0812… diseragamkan menjadi 0812…; nomor tidak valid menjadi “Tidak Diketahui”."],
  ["Teks", "Di-trim, spasi ganda dirapikan; nama dan kota diubah ke Title Case."],
  ["NULL", "Email, HP, kota, atau jenis kelamin kosong menjadi “Tidak Diketahui”; ukuran makanan menjadi “-”."],
  ["Atribut turunan", "Kelompok usia (dari tanggal lahir), masa kerja karyawan, margin, dan hari libur nasional."],
  [
    "Pra-kalkulasi",
    "total_penjualan = qty × harga_satuan − diskon; total_hpp = qty × HPP versi yang berlaku saat transaksi; total_profit = total_penjualan − total_hpp.",
  ],
  ["Validasi", "qty ≤ 0 atau harga tidak valid → ditolak ke etl_reject, data mentah disimpan sebagai JSON."],
  ["Koreksi", "Jika subtotal OLTP tidak sama dengan hasil hitung ulang, nilai hasil hitung ulang yang dipakai dan dicatat."],
  ["Pencarian versi SCD2", "Setiap penjualan dipasangkan ke versi produk dengan valid_from terbesar yang ≤ tanggal transaksi."],
  ["Inkremental", "Hanya transaksi dengan ID di atas penanda (watermark) yang dibaca; detail_id UNIQUE sehingga tidak ada duplikat."],
  ["Atomik", "Seluruh tahap muat berjalan dalam satu transaksi database; jika error, semua dibatalkan (rollback) dan proses dicatat FAILED."],
]
