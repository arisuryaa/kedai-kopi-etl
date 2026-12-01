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
  group: "Dasbor" | "Analisis" | "ETL"
}

export const ROUTES: RouteInfo[] = [
  {
    path: "overview",
    title: "Ringkasan",
    description: "Angka utama dari data warehouse dan kondisi pipeline ETL.",
    icon: LayoutDashboard,
    group: "Dasbor",
  },
  {
    path: "revenue",
    title: "Omzet & Laba",
    description: "Roll-up per tahun dan drill-down per bulan (vw_omset_tahunan, vw_omset_bulanan).",
    icon: TrendingUp,
    group: "Analisis",
  },
  {
    path: "time-patterns",
    title: "Pola Waktu",
    description: "Hari kerja vs akhir pekan, jam sibuk, dan hari libur nasional.",
    icon: Clock,
    group: "Analisis",
  },
  {
    path: "outlets",
    title: "Outlet & Region",
    description: "Roll-up per region dan drill-down per outlet (vw_performa_outlet).",
    icon: Store,
    group: "Analisis",
  },
  {
    path: "categories",
    title: "Kategori & Segmen",
    description: "Performa kategori dan slice-and-dice berdasarkan tipe pelanggan.",
    icon: Layers,
    group: "Analisis",
  },
  {
    path: "best-sellers",
    title: "Produk Terlaris",
    description: "Produk paling laris dan kombinasi kategori yang dibeli bersamaan.",
    icon: Trophy,
    group: "Analisis",
  },
  {
    path: "promotions",
    title: "Promo",
    description: "Diskon yang diberikan per promo dan perbandingan struk ber-promo.",
    icon: BadgePercent,
    group: "Analisis",
  },
  {
    path: "staff",
    title: "Produktivitas Karyawan",
    description: "Jumlah transaksi dan rata-rata nilai struk per karyawan.",
    icon: Users,
    group: "Analisis",
  },
  {
    path: "price-sensitivity",
    title: "Sensitivitas Harga",
    description: "Reaksi permintaan terhadap perubahan harga, memakai histori produk SCD Type 2.",
    icon: Scale,
    group: "Analisis",
  },
  {
    path: "pipeline",
    title: "Pipeline ETL",
    description: "Simulasikan aktivitas bisnis baru, jalankan ETL, dan lihat apa yang dimuat.",
    icon: Workflow,
    group: "ETL",
  },
  {
    path: "quality",
    title: "Kualitas Data",
    description: "Apa saja yang dibersihkan, dikoreksi, dan ditolak oleh tahap Transform.",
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
