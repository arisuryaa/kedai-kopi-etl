import { useState } from "react"

import { RankingChart } from "@/components/charts"
import { DataTable } from "@/components/data-table"
import { PageHeader, QueryState } from "@/components/page"
import { Section } from "@/components/section"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { type Dataset, useApi } from "@/lib/api"
import { num, numShort, rupiah } from "@/lib/format"

export function StaffPage() {
  const [limit, setLimit] = useState(10)
  const query = useApi<{ staff: Dataset }>(`/analysis/staff?limit=${limit}`)
  return (
    <>
      <PageHeader
        title="Produktivitas Karyawan"
        description="Kasir dan supervisor diurutkan berdasarkan jumlah transaksi yang mereka layani."
      />
      <QueryState query={query}>
        {(d) => (
          <Section
            title={`${limit} karyawan teratas berdasarkan jumlah transaksi`}
            description="Beserta rata-rata nilai struknya (vw_produktivitas_karyawan)."
            sql={d.staff.sql.replace(":limit", String(limit))}
            action={
              <Select value={String(limit)} onValueChange={(v) => setLimit(Number(v))}>
                <SelectTrigger size="sm" className="w-28" aria-label="Jumlah karyawan">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[10, 20, 50].map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n} teratas
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            }
            table={
              <DataTable
                rows={d.staff.rows}
                columns={[
                  { key: "nama_karyawan", label: "Karyawan" },
                  { key: "jabatan", label: "Jabatan" },
                  { key: "nama_outlet", label: "Outlet" },
                  { key: "jumlah_transaksi", label: "Transaksi", align: "right", format: (v) => num(v) },
                  { key: "rata_omset_per_transaksi", label: "Rata-rata struk", align: "right", format: rupiah },
                ]}
              />
            }
          >
            <RankingChart
              data={d.staff.rows.map((r) => ({
                ...r,
                who: `${r.nama_karyawan} · ${String(r.nama_outlet).replace("Kedai Kopi Nusantara ", "")}`,
              }))}
              x="who"
              series={[{ key: "jumlah_transaksi", label: "Transaksi" }]}
              format={(v) => `${num(v)} transaksi`}
              axisFormat={numShort}
              labelWidth={220}
            />
          </Section>
        )}
      </QueryState>
    </>
  )
}
