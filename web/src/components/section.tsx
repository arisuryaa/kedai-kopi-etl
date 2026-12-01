import { ChartColumn, Code, Table as TableIcon } from "lucide-react"
import { type ReactNode, useState } from "react"

import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"

type View = "main" | "table" | "sql"

/**
 * A card holding one analysis. Shows the visual by default and lets the viewer switch to the
 * underlying rows ("Table") and the exact query that produced them ("SQL").
 */
export function Section({
  title,
  description,
  sql,
  table,
  children,
  mainLabel = "Grafik",
  action,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  sql?: string | string[]
  table?: ReactNode
  children?: ReactNode
  mainLabel?: string
  action?: ReactNode
  className?: string
}) {
  const queries = sql ? (Array.isArray(sql) ? sql : [sql]) : []
  const views: View[] = []
  if (children) views.push("main")
  if (table) views.push("table")
  if (queries.length) views.push("sql")
  const [view, setView] = useState<View>(views[0])

  return (
    <Card className={cn("min-w-0", className)}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
        {(action || views.length > 1) && (
          <CardAction className="flex flex-wrap items-center justify-end gap-2">
            {action}
            {views.length > 1 && (
              <Tabs value={view} onValueChange={(v) => setView(v as View)}>
                <TabsList>
                  {views.includes("main") && (
                    <TabsTrigger value="main">
                      <ChartColumn /> {mainLabel}
                    </TabsTrigger>
                  )}
                  {views.includes("table") && (
                    <TabsTrigger value="table">
                      <TableIcon /> Tabel
                    </TabsTrigger>
                  )}
                  {views.includes("sql") && (
                    <TabsTrigger value="sql">
                      <Code /> SQL
                    </TabsTrigger>
                  )}
                </TabsList>
              </Tabs>
            )}
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="min-w-0">
        {view === "main" && children}
        {view === "table" && table}
        {view === "sql" && (
          <div className="space-y-3">
            {queries.map((q, i) => (
              <pre
                key={i}
                className="max-h-96 overflow-auto rounded-md border bg-muted/50 p-4 font-mono text-xs leading-relaxed"
              >
                {q}
              </pre>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
