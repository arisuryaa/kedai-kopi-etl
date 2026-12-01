import type { Value } from "@/lib/api"

function toNumber(v: Value | undefined): number {
  if (v === null || v === undefined || v === "") return NaN
  return Number(v)
}

const DASH = "—"
const LOCALE = "id-ID"
const compact = new Intl.NumberFormat(LOCALE, { notation: "compact", maximumFractionDigits: 1 })

/** Rp 8.074.919.000 */
export function rupiah(v: Value | undefined): string {
  const n = toNumber(v)
  return Number.isNaN(n) ? DASH : `Rp ${Math.round(n).toLocaleString(LOCALE)}`
}

/** Rp 8,1 M (miliar) · Rp 6,9 jt (juta) · Rp 48 rb (ribu) */
export function rupiahShort(v: Value | undefined): string {
  const n = toNumber(v)
  return Number.isNaN(n) ? DASH : `Rp ${compact.format(n)}`
}

/** 167.465 */
export function num(v: Value | undefined, digits = 0): string {
  const n = toNumber(v)
  return Number.isNaN(n)
    ? DASH
    : n.toLocaleString(LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

/** 167,5 rb */
export function numShort(v: Value | undefined): string {
  const n = toNumber(v)
  return Number.isNaN(n) ? DASH : compact.format(n)
}

/** 23,4% */
export function pct(v: Value | undefined, digits = 1): string {
  const n = toNumber(v)
  return Number.isNaN(n) ? DASH : `${num(n, digits)}%`
}

/** +5,6% / -7,7% */
export function signedPct(v: Value | undefined, digits = 1): string {
  const n = toNumber(v)
  if (Number.isNaN(n)) return DASH
  return `${n > 0 ? "+" : ""}${num(n, digits)}%`
}

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"]

/** "2024-03-01" -> "1 Mar 2024" (dibaca sebagai tanggal kalender, tanpa pergeseran zona waktu). */
export function date(v: Value | undefined): string {
  if (typeof v !== "string" || v.length < 10) return DASH
  const [y, m, d] = v.slice(0, 10).split("-").map(Number)
  if (y === 9999) return "Masih berlaku"
  return `${d} ${MONTHS[m - 1]} ${y}`
}

/** "2026-10-28T16:15:47" -> "28 Okt 2026, 16.15" */
export function dateTime(v: Value | undefined): string {
  if (typeof v !== "string") return DASH
  return `${date(v)}, ${v.slice(11, 16).replace(":", ".")}`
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
  return s < 60 ? `${Math.round(s)} dtk` : `${Math.floor(s / 60)} mnt ${Math.round(s % 60)} dtk`
}
