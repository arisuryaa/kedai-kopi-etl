import type { ReactNode } from "react"

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { Row, Value } from "@/lib/api"
import { cn } from "@/lib/utils"

export interface Column {
  key: string
  label: string
  align?: "left" | "right"
  format?: (value: Value, row: Row) => ReactNode
  className?: string
}

export function DataTable({
  columns,
  rows,
  maxHeight,
  empty = "Tidak ada data.",
  rowClassName,
}: {
  columns: Column[]
  rows: Row[]
  maxHeight?: number
  empty?: string
  rowClassName?: (row: Row) => string | undefined
}) {
  return (
    <div className="overflow-auto rounded-md border" style={maxHeight ? { maxHeight } : undefined}>
      <Table>
        <TableHeader className="sticky top-0 z-10 bg-muted/80 backdrop-blur">
          <TableRow>
            {columns.map((c) => (
              <TableHead key={c.key} className={cn(c.align === "right" && "text-right")}>
                {c.label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={columns.length} className="py-8 text-center text-muted-foreground">
                {empty}
              </TableCell>
            </TableRow>
          )}
          {rows.map((row, i) => (
            <TableRow key={i} className={rowClassName?.(row)}>
              {columns.map((c) => (
                <TableCell
                  key={c.key}
                  className={cn(c.align === "right" && "text-right tabular-nums", c.className)}
                >
                  {c.format ? c.format(row[c.key], row) : (row[c.key] ?? "—")}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
