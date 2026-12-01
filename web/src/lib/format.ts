import type { Value } from "@/lib/api"

function toNumber(v: Value | undefined): number {
  if (v === null || v === undefined || v === "") return NaN
  return Number(v)
}

const DASH = "—"
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 })

/** Rp 8,074,919,000 */
export function rupiah(v: Value | undefined): string {
  const n = toNumber(v)
  return Number.isNaN(n) ? DASH : `Rp ${Math.round(n).toLocaleString("en-US")}`
}

/** Rp 8.1B */
export function rupiahShort(v: Value | undefined): string {
  const n = toNumber(v)
  return Number.isNaN(n) ? DASH : `Rp ${compact.format(n)}`
}

/** 167,465 */
export function num(v: Value | undefined, digits = 0): string {
  const n = toNumber(v)
  return Number.isNaN(n)
    ? DASH
    : n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

/** 167.5K */
export function numShort(v: Value | undefined): string {
  const n = toNumber(v)
  return Number.isNaN(n) ? DASH : compact.format(n)
}

/** 23.4% */
export function pct(v: Value | undefined, digits = 1): string {
  const n = toNumber(v)
  return Number.isNaN(n) ? DASH : `${n.toFixed(digits)}%`
}

/** +5.6% / -7.7% */
export function signedPct(v: Value | undefined, digits = 1): string {
  const n = toNumber(v)
  if (Number.isNaN(n)) return DASH
  return `${n > 0 ? "+" : ""}${n.toFixed(digits)}%`
}

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** "2024-03-01" -> "Mar 1, 2024" (parsed as a calendar date, no timezone shift). */
export function date(v: Value | undefined): string {
  if (typeof v !== "string" || v.length < 10) return DASH
  const [y, m, d] = v.slice(0, 10).split("-").map(Number)
  if (y === 9999) return "No end date"
  return `${MONTHS[m - 1]} ${d}, ${y}`
}

/** "2026-10-28T16:15:47" -> "Oct 28, 2026, 16:15" */
export function dateTime(v: Value | undefined): string {
  if (typeof v !== "string") return DASH
  return `${date(v)}, ${v.slice(11, 16)}`
}

/** "2024-03" -> "Mar 2024" */
export function yearMonth(v: Value | undefined): string {
  if (typeof v !== "string") return DASH
  const [y, m] = v.split("-").map(Number)
  return `${MONTHS[m - 1]} ${y}`
}

export function seconds(start: Value | undefined, end: Value | undefined): string {
  if (typeof start !== "string" || typeof end !== "string") return DASH
  const s = (new Date(end).getTime() - new Date(start).getTime()) / 1000
  return s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`
}
