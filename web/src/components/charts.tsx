import type { ReactNode } from "react"
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts"

import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import type { Row, Value } from "@/lib/api"
import { cn } from "@/lib/utils"

/** One measure drawn in a chart. Colors follow the validated categorical order (chart-1, chart-2, ...). */
export interface Series {
  key: string
  label: string
  color?: string
}

type Fmt = (v: Value) => string

const SLOTS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"]

function configFor(series: Series[]): ChartConfig {
  return Object.fromEntries(series.map((s, i) => [s.key, { label: s.label, color: s.color ?? SLOTS[i] }]))
}

/** Category labels must be strings so the tooltip shows them as its title. */
function stringify(data: Row[], x: string): Row[] {
  return data.map((d) => ({ ...d, [x]: String(d[x] ?? "") }))
}

function tooltip(config: ChartConfig, format: Fmt, xFormat?: (v: string) => string) {
  return (
    <ChartTooltipContent
      labelFormatter={xFormat ? (v) => xFormat(String(v)) : undefined}
      formatter={(value, name, item) => (
        <div className="flex w-full items-center gap-2">
          <span
            className="size-2.5 shrink-0 rounded-[2px]"
            style={{ background: (item.payload as { fill?: string })?.fill ?? item.color }}
          />
          <div className="flex flex-1 justify-between gap-4 leading-none">
            <span className="text-muted-foreground">{config[String(name)]?.label ?? name}</span>
            <span className="font-mono font-medium text-foreground tabular-nums">{format(value as Value)}</span>
          </div>
        </div>
      )}
    />
  )
}

interface BaseProps {
  data: Row[]
  /** column used for the categories / x axis */
  x: string
  series: Series[]
  /** value format used in tooltips */
  format: Fmt
  /** shorter value format used on the value axis */
  axisFormat?: Fmt
  xFormat?: (v: string) => string
  height?: number
  className?: string
}

/** Vertical bars; several series become grouped bars with a legend. */
export function ColumnChart({ data, x, series, format, axisFormat, xFormat, height = 280, className }: BaseProps) {
  const config = configFor(series)
  return (
    <ChartContainer config={config} className={cn("aspect-auto w-full", className)} style={{ height }}>
      <BarChart data={stringify(data, x)} margin={{ top: 8, left: 4, right: 4 }} barGap={2}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey={x} tickLine={false} axisLine={false} tickMargin={8} minTickGap={4} tickFormatter={xFormat} />
        <YAxis tickLine={false} axisLine={false} width={72} tickFormatter={axisFormat ?? format} />
        <ChartTooltip cursor={{ fillOpacity: 0.4 }} content={tooltip(config, format, xFormat)} />
        {series.length > 1 && <ChartLegend content={<ChartLegendContent />} itemSorter={null} />}
        {series.map((s) => (
          <Bar key={s.key} dataKey={s.key} fill={`var(--color-${s.key})`} radius={[4, 4, 0, 0]} maxBarSize={56} />
        ))}
      </BarChart>
    </ChartContainer>
  )
}

/** Horizontal bars for rankings (one series). `colorOf` can color each bar, e.g. by sign. */
export function RankingChart({
  data,
  x,
  series,
  format,
  axisFormat,
  labelWidth = 160,
  colorOf,
  className,
}: BaseProps & { labelWidth?: number; colorOf?: (row: Row) => string }) {
  const config = configFor(series)
  const s = series[0]
  const height = Math.max(160, data.length * 34 + 40)
  const hasNegative = data.some((d) => Number(d[s.key]) < 0)
  return (
    <ChartContainer config={config} className={cn("aspect-auto w-full", className)} style={{ height }}>
      <BarChart data={stringify(data, x)} layout="vertical" margin={{ left: 0, right: 16 }}>
        <CartesianGrid horizontal={false} />
        <XAxis type="number" tickLine={false} axisLine={false} tickFormatter={axisFormat ?? format} />
        <YAxis type="category" dataKey={x} width={labelWidth} tickLine={false} axisLine={false} interval={0} />
        <ChartTooltip cursor={{ fillOpacity: 0.4 }} content={tooltip(config, format)} />
        {hasNegative && <ReferenceLine x={0} stroke="var(--border)" />}
        <Bar dataKey={s.key} fill={`var(--color-${s.key})`} radius={4} maxBarSize={24}>
          {colorOf && data.map((row, i) => <Cell key={i} fill={colorOf(row)} />)}
        </Bar>
      </BarChart>
    </ChartContainer>
  )
}

/** Change over time. */
export function TrendChart({ data, x, series, format, axisFormat, xFormat, height = 280, className }: BaseProps) {
  const config = configFor(series)
  return (
    <ChartContainer config={config} className={cn("aspect-auto w-full", className)} style={{ height }}>
      <LineChart data={stringify(data, x)} margin={{ top: 8, left: 4, right: 12 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey={x} tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tickFormatter={xFormat} />
        <YAxis tickLine={false} axisLine={false} width={72} tickFormatter={axisFormat ?? format} />
        <ChartTooltip content={tooltip(config, format, xFormat)} />
        {series.length > 1 && <ChartLegend content={<ChartLegendContent />} itemSorter={null} />}
        {series.map((s) => (
          <Line
            key={s.key}
            dataKey={s.key}
            type="monotone"
            stroke={`var(--color-${s.key})`}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4 }}
          />
        ))}
      </LineChart>
    </ChartContainer>
  )
}

/** Small legend-like key, used next to charts whose bars are colored individually. */
export function Swatch({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <span className="size-2.5 rounded-[2px]" style={{ background: color }} />
      {children}
    </span>
  )
}
