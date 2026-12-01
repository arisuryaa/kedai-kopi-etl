import { useEffect, useState } from "react"
import {
  BadgePercent,
  Clock,
  Layers,
  LayoutDashboard,
  type LucideIcon,
  Scale,
  ShieldCheck,
  Store,
  TrendingUp,
  Trophy,
  Users,
  Workflow,
} from "lucide-react"

export interface RouteInfo {
  path: string
  title: string
  description: string
  icon: LucideIcon
  group: "Dashboard" | "Analysis" | "ETL"
}

export const ROUTES: RouteInfo[] = [
  {
    path: "overview",
    title: "Overview",
    description: "Headline numbers from the data warehouse and the state of the ETL pipeline.",
    icon: LayoutDashboard,
    group: "Dashboard",
  },
  {
    path: "revenue",
    title: "Revenue & Profit",
    description: "Roll-up by year and drill-down by month (vw_omset_tahunan, vw_omset_bulanan).",
    icon: TrendingUp,
    group: "Analysis",
  },
  {
    path: "time-patterns",
    title: "Time Patterns",
    description: "Weekday vs weekend, busy hours and national holidays.",
    icon: Clock,
    group: "Analysis",
  },
  {
    path: "outlets",
    title: "Outlets & Regions",
    description: "Roll-up by region and drill-down by outlet (vw_performa_outlet).",
    icon: Store,
    group: "Analysis",
  },
  {
    path: "categories",
    title: "Categories & Segments",
    description: "Category performance and a slice-and-dice by customer type.",
    icon: Layers,
    group: "Analysis",
  },
  {
    path: "best-sellers",
    title: "Best Sellers",
    description: "Top products and the category combinations bought together.",
    icon: Trophy,
    group: "Analysis",
  },
  {
    path: "promotions",
    title: "Promotions",
    description: "Discount given per promotion and how promo receipts compare.",
    icon: BadgePercent,
    group: "Analysis",
  },
  {
    path: "staff",
    title: "Staff Productivity",
    description: "Transactions handled and average receipt per employee.",
    icon: Users,
    group: "Analysis",
  },
  {
    path: "price-sensitivity",
    title: "Price Sensitivity",
    description: "How demand reacted to price changes, using the SCD Type 2 product history.",
    icon: Scale,
    group: "Analysis",
  },
  {
    path: "pipeline",
    title: "ETL Pipeline",
    description: "Simulate new business activity, run the ETL and watch what it loads.",
    icon: Workflow,
    group: "ETL",
  },
  {
    path: "quality",
    title: "Data Quality",
    description: "What the Transform step cleaned, corrected and rejected.",
    icon: ShieldCheck,
    group: "ETL",
  },
]

function currentPath(): string {
  const path = window.location.hash.replace(/^#\/?/, "")
  return ROUTES.some((r) => r.path === path) ? path : "overview"
}

/** Tiny hash router: #/revenue -> "revenue". */
export function useRoute(): RouteInfo {
  const [path, setPath] = useState(currentPath)
  useEffect(() => {
    const onChange = () => {
      setPath(currentPath())
      window.scrollTo({ top: 0 })
    }
    window.addEventListener("hashchange", onChange)
    return () => window.removeEventListener("hashchange", onChange)
  }, [])
  return ROUTES.find((r) => r.path === path)!
}
