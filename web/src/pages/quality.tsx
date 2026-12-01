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

/** For each kind of fix: which raw OLTP column and which cleaned dim_customer column to compare. */
const FIXES: Record<Fix, { label: string; rule: string; raw: string; clean: string; rawLabel: string; cleanLabel: string }> = {
  phone: {
    label: "Phone number",
    rule: "+62…, 62… and 08… become 08…; dashes are removed; invalid or missing numbers become “Unknown”.",
    raw: "no_hp",
    clean: "hp_clean",
    rawLabel: "tb_customer.no_hp",
    cleanLabel: "dim_customer.no_hp",
  },
  city: {
    label: "City",
    rule: "Spaces trimmed and Title Case applied (“DENPASAR ”, “dEnPaSaR” → “Denpasar”).",
    raw: "kota",
    clean: "kota_clean",
    rawLabel: "tb_customer.kota",
    cleanLabel: "dim_customer.kota",
  },
  email: {
    label: "Email",
    rule: "Spaces trimmed and lower-cased; missing emails become “Unknown”.",
    raw: "email",
    clean: "email_clean",
    rawLabel: "tb_customer.email",
    cleanLabel: "dim_customer.email",
  },
  name: {
    label: "Name",
    rule: "Extra spaces removed and Title Case applied (“  MADE   WIRAWAN ” → “Made Wirawan”).",
    raw: "nama",
    clean: "nama_customer",
    rawLabel: "tb_customer.nama",
    cleanLabel: "dim_customer.nama_customer",
  },
  birth_date: {
    label: "Birth date",
    rule: "The age group is derived from the birth date; missing or future dates become “Unknown”.",
    raw: "tgl_lahir",
    clean: "kelompok_usia",
    rawLabel: "tb_customer.tgl_lahir",
    cleanLabel: "dim_customer.kelompok_usia",
  },
  gender: {
    label: "Gender",
    rule: "L / P become Male / Female; missing values become “Unknown”.",
    raw: "jenis_kelamin",
    clean: "jk_clean",
    rawLabel: "tb_customer.jenis_kelamin",
    cleanLabel: "dim_customer.jenis_kelamin",
  },
}

/** Raw values are shown in quotes so stray spaces are visible; NULL is shown as NULL. */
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
        title="Data Quality"
        description="The dummy data is deliberately messy. This page shows what the Transform step cleaned, corrected and rejected."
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
                <Stat label="Customers checked" value={num(c.total)} hint="tb_customer → dim_customer" />
                <Stat
                  label="Customers with at least one fix"
                  value={num(c.changed)}
                  hint={`${pct((100 * c.changed) / Math.max(c.total, 1))} of all customers`}
                />
                <Stat label="Receipt lines rejected" value={num(rejected)} hint="kept in etl_reject with the raw data" />
                <Stat
                  label="Subtotals recalculated"
                  value={num(d.corrected_subtotals)}
                  hint="OLTP subtotal ≠ qty × price − discount"
                />
              </div>

              <Card>
                <CardHeader>
                  <CardTitle>Customer cleaning: before and after</CardTitle>
                  <CardDescription>
                    Raw values from the OLTP next to the cleaned values in the warehouse. Pick a kind of fix:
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
                    <b className="text-foreground">Rule:</b> {f.rule}
                  </p>
                  <DataTable
                    maxHeight={440}
                    rows={examples as unknown as Row[]}
                    empty="No customer needed this fix."
                    columns={[
                      { key: "customer_id", label: "ID" },
                      { key: "nama_customer", label: "Customer" },
                      { key: f.raw, label: `Before · ${f.rawLabel}`, format: (v) => <RawValue v={v} /> },
                      { key: f.clean, label: `After · ${f.cleanLabel}`, className: "font-medium" },
                    ]}
                  />
                  {c.counts[fix] > examples.length && (
                    <p className="text-xs text-muted-foreground">
                      Showing {examples.length} of {num(c.counts[fix])} customers.
                    </p>
                  )}
                </CardContent>
              </Card>

              <Section
                title="Rejected receipt lines"
                description={
                  <span className="inline-flex flex-wrap items-center gap-2">
                    Lines that fail validation are not loaded into the facts. They are stored in etl_reject together with
                    the raw row as JSON (since run #{d.since_run}).
                    {d.rejects_by_reason.rows.map((r) => (
                      <Badge key={String(r.alasan)} variant="destructive">
                        {String(r.alasan)}: {num(r.jumlah)}
                      </Badge>
                    ))}
                  </span>
                }
                sql={d.rejects_by_reason.sql.replace(":full", String(d.since_run))}
                mainLabel="Examples"
              >
                <DataTable
                  maxHeight={420}
                  rows={d.reject_samples}
                  columns={[
                    { key: "kunci_sumber", label: "Detail ID", className: "font-mono text-xs" },
                    { key: "no_struk", label: "Receipt", className: "font-mono text-xs" },
                    { key: "produk_id", label: "Product ID", align: "right" },
                    { key: "qty", label: "Qty", align: "right", className: "font-semibold" },
                    { key: "harga_satuan", label: "Unit price", align: "right", format: rupiah },
                    { key: "diskon", label: "Discount", align: "right", format: rupiah },
                    { key: "alasan", label: "Reason" },
                    { key: "run_id", label: "Run", align: "right" },
                  ]}
                />
              </Section>

              <Card>
                <CardHeader>
                  <CardTitle>All transformation rules</CardTitle>
                  <CardDescription>Applied by etl/transform.py on every run.</CardDescription>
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
  ["Phone numbers", "+62812…, 62812… and 0812… are standardised to 0812…; invalid numbers become “Unknown”."],
  ["Text", "Trimmed, double spaces removed; names and cities in Title Case."],
  ["Missing values", "Empty email, phone, city or gender become “Unknown”; food items get size “-”."],
  ["Derived attributes", "Age group (from birth date), employee seniority, profit margin, national holidays."],
  ["Pre-calculation", "total sales = qty × unit price − discount; total cost = qty × cost of the price version on that date; profit = sales − cost."],
  ["Validation", "Quantity ≤ 0 or an invalid unit price → rejected into etl_reject, raw row kept as JSON."],
  ["Correction", "If the OLTP subtotal does not match the recalculated value, the recalculated value is used and counted."],
  ["SCD Type 2 lookup", "Each sale is matched to the product version whose valid_from is the latest one on or before the sale date."],
  ["Incremental load", "Only transactions with an ID above the watermark are read; detail_id is UNIQUE, so nothing is loaded twice."],
  ["Atomic load", "The whole load runs in one database transaction; on any error everything is rolled back and the run is logged as FAILED."],
]
