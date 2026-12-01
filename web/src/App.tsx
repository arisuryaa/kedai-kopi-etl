import { Moon, Sun } from "lucide-react"
import { useTheme } from "next-themes"
import type { ReactNode } from "react"

import { AppSidebar } from "@/components/app-sidebar"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { useRoute } from "@/lib/routes"
import { BestSellersPage } from "@/pages/best-sellers"
import { CategoriesPage } from "@/pages/categories"
import { OutletsPage } from "@/pages/outlets"
import { OverviewPage } from "@/pages/overview"
import { PipelinePage } from "@/pages/pipeline"
import { PriceSensitivityPage } from "@/pages/price-sensitivity"
import { PromotionsPage } from "@/pages/promotions"
import { QualityPage } from "@/pages/quality"
import { RevenuePage } from "@/pages/revenue"
import { StaffPage } from "@/pages/staff"
import { TimePatternsPage } from "@/pages/time-patterns"

const PAGES: Record<string, () => ReactNode> = {
  overview: OverviewPage,
  revenue: RevenuePage,
  "time-patterns": TimePatternsPage,
  outlets: OutletsPage,
  categories: CategoriesPage,
  "best-sellers": BestSellersPage,
  promotions: PromotionsPage,
  staff: StaffPage,
  "price-sensitivity": PriceSensitivityPage,
  pipeline: PipelinePage,
  quality: QualityPage,
}

export default function App() {
  const route = useRoute()
  const Page = PAGES[route.path]
  return (
    <SidebarProvider>
      <AppSidebar active={route.path} />
      <SidebarInset>
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background/90 px-4 backdrop-blur">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
          <span className="text-sm text-muted-foreground">{route.group}</span>
          <span className="text-sm text-muted-foreground">/</span>
          <span className="text-sm font-medium">{route.title}</span>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl space-y-6 p-4 md:p-6">
          <Page key={route.path} />
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme()
  const dark = resolvedTheme === "dark"
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => setTheme(dark ? "light" : "dark")}
      aria-label={dark ? "Ganti ke mode terang" : "Ganti ke mode gelap"}
    >
      {dark ? <Sun /> : <Moon />}
    </Button>
  )
}
