import { ColumnChart } from "@/components/charts"
import { DataTable } from "@/components/data-table"
import { PageHeader, QueryState, Stat } from "@/components/page"
import { Section } from "@/components/section"
import { type Dataset, type Row, useApi, type Value } from "@/lib/api"
import { num, rupiah, rupiahShort, signedPct } from "@/lib/format"

interface TimePatterns {
  weekday_weekend: Dataset
  hourly: Dataset
  holiday: Dataset
}

const dayType = (v: Value) =>
  String(v).replace("Weekday", "Hari kerja").replace("Weekend", "Akhir pekan")

function uplift(a: Row | undefined, b: Row | undefined, key: string) {
  if (!a || !b) return null
  return (100 * (Number(b[key]) - Number(a[key]))) / Number(a[key])
}

export function TimePatternsPage() {
  const query = useApi<TimePatterns>("/analysis/time-patterns")
  return (
    <>
      <PageHeader
        title="Pola Waktu"
        description="Kapan pelanggan membeli: jenis hari, jam dalam sehari, dan hari libur."
      />
      <QueryState query={query}>
        {(d) => {
          const weekday = d.weekday_weekend.rows.find((r) => String(r.tipe_hari).startsWith("Weekday"))
          const weekend = d.weekday_weekend.rows.find((r) => String(r.tipe_hari).startsWith("Weekend"))
          const normal = d.holiday.rows.find((r) => Number(r.is_holiday) === 0)
          const holiday = d.holiday.rows.find((r) => Number(r.is_holiday) === 1)
          return (
            <>
              <Section
                title="Hari kerja vs akhir pekan"
                description="Rata-rata per hari kalender, gabungan semua outlet (vw_weekday_weekend)."
                sql={d.weekday_weekend.sql}
                mainLabel="Ringkasan"
                table={
                  <DataTable
                    rows={d.weekday_weekend.rows}
                    columns={[
                      { key: "tipe_hari", label: "Jenis hari", format: (v) => dayType(v) },
                      { key: "jumlah_hari", label: "Jumlah hari", align: "right", format: (v) => num(v) },
                      { key: "rata_omset_per_hari", label: "Rata-rata omzet / hari", align: "right", format: rupiah },
                      {
                        key: "rata_transaksi_per_hari",
                        label: "Rata-rata transaksi / hari",
                        align: "right",
                        format: (v) => num(v),
                      },
                    ]}
                  />
                }
              >
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Stat
                    label="Hari kerja · omzet per hari"
                    value={rupiahShort(weekday?.rata_omset_per_hari)}
                    hint={`${num(weekday?.jumlah_hari)} hari`}
                  />
                  <Stat
                    label="Akhir pekan · omzet per hari"
                    value={rupiahShort(weekend?.rata_omset_per_hari)}
                    hint={`${signedPct(uplift(weekday, weekend, "rata_omset_per_hari"))} dibanding hari kerja · ${num(weekend?.jumlah_hari)} hari`}
                  />
                  <Stat label="Hari kerja · transaksi per hari" value={num(weekday?.rata_transaksi_per_hari)} />
                  <Stat
                    label="Akhir pekan · transaksi per hari"
                    value={num(weekend?.rata_transaksi_per_hari)}
                    hint={`${signedPct(uplift(weekday, weekend, "rata_transaksi_per_hari"))} dibanding hari kerja`}
                  />
                </div>
              </Section>

              <Section
                title="Jam sibuk"
                description="Jumlah struk per jam, semua tahun (kueri no. 3). Arahkan kursor ke batang untuk melihat rata-rata nilai struk."
                sql={d.hourly.sql}
                table={
                  <DataTable
                    rows={d.hourly.rows}
                    columns={[
                      { key: "label_jam", label: "Jam" },
                      { key: "periode", label: "Periode" },
                      { key: "jumlah_struk", label: "Jumlah struk", align: "right", format: (v) => num(v) },
                      { key: "rata_struk", label: "Rata-rata struk", align: "right", format: rupiah },
                    ]}
                  />
                }
              >
                <ColumnChart
                  data={d.hourly.rows}
                  x="label_jam"
                  xFormat={(v) => v.slice(0, 5)}
                  series={[{ key: "jumlah_struk", label: "Jumlah struk" }]}
                  format={(v) => num(v)}
                  height={300}
                />
              </Section>

              <Section
                title="Hari libur nasional vs hari biasa"
                description="Rata-rata omzet per hari; daftar hari libur diambil dari kalender Indonesia di dim_waktu (kueri no. 4)."
                sql={d.holiday.sql}
                mainLabel="Ringkasan"
                table={
                  <DataTable
                    rows={d.holiday.rows}
                    columns={[
                      {
                        key: "is_holiday",
                        label: "Jenis hari",
                        format: (v) => (Number(v) ? "Libur nasional" : "Hari biasa"),
                      },
                      { key: "jumlah_hari", label: "Jumlah hari", align: "right", format: (v) => num(v) },
                      { key: "rata_omset_per_hari", label: "Rata-rata omzet / hari", align: "right", format: rupiah },
                    ]}
                  />
                }
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <Stat
                    label="Hari biasa · omzet per hari"
                    value={rupiahShort(normal?.rata_omset_per_hari)}
                    hint={`${num(normal?.jumlah_hari)} hari`}
                  />
                  <Stat
                    label="Libur nasional · omzet per hari"
                    value={rupiahShort(holiday?.rata_omset_per_hari)}
                    hint={`${signedPct(uplift(normal, holiday, "rata_omset_per_hari"))} dibanding hari biasa · ${num(holiday?.jumlah_hari)} hari`}
                  />
                </div>
              </Section>
            </>
          )
        }}
      </QueryState>
    </>
  )
}
