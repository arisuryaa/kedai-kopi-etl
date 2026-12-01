import { ColumnChart } from "@/components/charts"
import { DataTable } from "@/components/data-table"
import { PageHeader, QueryState, Stat } from "@/components/page"
import { Section } from "@/components/section"
import { type Dataset, type Row, useApi } from "@/lib/api"
import { num, rupiah, rupiahShort, signedPct } from "@/lib/format"

interface TimePatterns {
  weekday_weekend: Dataset
  hourly: Dataset
  holiday: Dataset
}

function uplift(a: Row | undefined, b: Row | undefined, key: string) {
  if (!a || !b) return null
  return (100 * (Number(b[key]) - Number(a[key]))) / Number(a[key])
}

export function TimePatternsPage() {
  const query = useApi<TimePatterns>("/analysis/time-patterns")
  return (
    <>
      <PageHeader title="Time Patterns" description="When customers buy: day type, hour of the day, and holidays." />
      <QueryState query={query}>
        {(d) => {
          const weekday = d.weekday_weekend.rows.find((r) => String(r.tipe_hari).startsWith("Weekday"))
          const weekend = d.weekday_weekend.rows.find((r) => String(r.tipe_hari).startsWith("Weekend"))
          const normal = d.holiday.rows.find((r) => Number(r.is_holiday) === 0)
          const holiday = d.holiday.rows.find((r) => Number(r.is_holiday) === 1)
          return (
            <>
              <Section
                title="Weekday vs weekend"
                description="Average per calendar day, across all outlets (vw_weekday_weekend)."
                sql={d.weekday_weekend.sql}
                mainLabel="Summary"
                table={
                  <DataTable
                    rows={d.weekday_weekend.rows}
                    columns={[
                      { key: "tipe_hari", label: "Day type" },
                      { key: "jumlah_hari", label: "Days", align: "right", format: (v) => num(v) },
                      { key: "rata_omset_per_hari", label: "Avg revenue / day", align: "right", format: rupiah },
                      { key: "rata_transaksi_per_hari", label: "Avg transactions / day", align: "right", format: (v) => num(v) },
                    ]}
                  />
                }
              >
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Stat label="Weekday · revenue per day" value={rupiahShort(weekday?.rata_omset_per_hari)} hint={`${num(weekday?.jumlah_hari)} days`} />
                  <Stat
                    label="Weekend · revenue per day"
                    value={rupiahShort(weekend?.rata_omset_per_hari)}
                    hint={`${signedPct(uplift(weekday, weekend, "rata_omset_per_hari"))} vs weekday · ${num(weekend?.jumlah_hari)} days`}
                  />
                  <Stat label="Weekday · transactions per day" value={num(weekday?.rata_transaksi_per_hari)} />
                  <Stat
                    label="Weekend · transactions per day"
                    value={num(weekend?.rata_transaksi_per_hari)}
                    hint={`${signedPct(uplift(weekday, weekend, "rata_transaksi_per_hari"))} vs weekday`}
                  />
                </div>
              </Section>

              <Section
                title="Busy hours"
                description="Number of receipts per hour of the day, all years (query 3). Hover a bar for the average receipt."
                sql={d.hourly.sql}
                table={
                  <DataTable
                    rows={d.hourly.rows}
                    columns={[
                      { key: "label_jam", label: "Hour" },
                      { key: "periode", label: "Part of day" },
                      { key: "jumlah_struk", label: "Receipts", align: "right", format: (v) => num(v) },
                      { key: "rata_struk", label: "Avg receipt", align: "right", format: rupiah },
                    ]}
                  />
                }
              >
                <ColumnChart
                  data={d.hourly.rows}
                  x="label_jam"
                  xFormat={(v) => v.slice(0, 5)}
                  series={[{ key: "jumlah_struk", label: "Receipts" }]}
                  format={(v) => num(v)}
                  height={300}
                />
              </Section>

              <Section
                title="National holidays vs normal days"
                description="Average revenue per day; holidays come from the Indonesian calendar in dim_waktu (query 4)."
                sql={d.holiday.sql}
                mainLabel="Summary"
                table={
                  <DataTable
                    rows={d.holiday.rows}
                    columns={[
                      { key: "is_holiday", label: "Day type", format: (v) => (Number(v) ? "National holiday" : "Normal day") },
                      { key: "jumlah_hari", label: "Days", align: "right", format: (v) => num(v) },
                      { key: "rata_omset_per_hari", label: "Avg revenue / day", align: "right", format: rupiah },
                    ]}
                  />
                }
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <Stat label="Normal day · revenue per day" value={rupiahShort(normal?.rata_omset_per_hari)} hint={`${num(normal?.jumlah_hari)} days`} />
                  <Stat
                    label="National holiday · revenue per day"
                    value={rupiahShort(holiday?.rata_omset_per_hari)}
                    hint={`${signedPct(uplift(normal, holiday, "rata_omset_per_hari"))} vs normal days · ${num(holiday?.jumlah_hari)} days`}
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
