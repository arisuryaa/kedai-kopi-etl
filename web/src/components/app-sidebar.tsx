import { Coffee, Database } from "lucide-react"

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar"
import { useApi } from "@/lib/api"
import { ROUTES, type RouteInfo } from "@/lib/routes"
import { cn } from "@/lib/utils"

const GROUPS: RouteInfo["group"][] = ["Dashboard", "Analysis", "ETL"]

export function AppSidebar({ active }: { active: string }) {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <a href="#/overview">
                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                  <Coffee className="size-4" />
                </div>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-semibold">Kedai Kopi Nusantara</span>
                  <span className="truncate text-xs text-muted-foreground">Data Warehouse</span>
                </div>
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {GROUPS.map((group) => (
          <SidebarGroup key={group}>
            <SidebarGroupLabel>{group}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {ROUTES.filter((r) => r.group === group).map((r) => (
                  <SidebarMenuItem key={r.path}>
                    <SidebarMenuButton asChild isActive={active === r.path} tooltip={r.title}>
                      <a href={`#/${r.path}`}>
                        <r.icon />
                        <span>{r.title}</span>
                      </a>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>
        <ConnectionStatus />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}

function ConnectionStatus() {
  const health = useApi<{ oltp: string; dwh: string }>("/health", { refetchInterval: 15000 })
  const items = [
    { name: "OLTP · kedai_oltp", state: health.data?.oltp },
    { name: "DWH · dwh_kedai_kopi", state: health.data?.dwh },
  ]
  return (
    <SidebarMenu>
      {items.map((it) => {
        const ok = it.state === "ok"
        const label = health.isPending ? "checking…" : ok ? "connected" : "not reachable"
        return (
          <SidebarMenuItem key={it.name}>
            <SidebarMenuButton size="sm" tooltip={`${it.name}: ${label}`} className="cursor-default">
              <Database />
              <span className="truncate">{it.name}</span>
              <span
                className={cn(
                  "ml-auto size-2 shrink-0 rounded-full",
                  health.isPending ? "bg-muted-foreground" : ok ? "bg-success" : "bg-destructive",
                )}
                aria-label={label}
              />
            </SidebarMenuButton>
          </SidebarMenuItem>
        )
      })}
    </SidebarMenu>
  )
}
