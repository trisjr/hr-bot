import type { MeDto } from "@hr-bot/contract"
import { BarChart3Icon, CircleCheckBigIcon, ClockIcon, DownloadIcon, UserCheckIcon, type LucideIcon } from "lucide-react"
import { NavLink, Outlet } from "react-router"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { useMe } from "@/session"

interface NavItem {
  to: string
  label: string
  Icon: LucideIcon
  end?: boolean
}

/** Người xem vào được báo cáo: owner, Admin, CEO, hoặc Head có Unit (khớp `audienceFor` của API). */
function canSeeReports(me: MeDto): boolean {
  if (me.isOwner) return true
  const e = me.employee
  if (e === null) return false
  return e.role === "Admin" || e.role === "CEO" || (e.role === "Head" && e.unit !== null)
}

export function navItemsFor(me: MeDto): NavItem[] {
  const role = me.employee?.role
  const items: NavItem[] = [{ to: "/", label: "Hôm nay", Icon: ClockIcon, end: true }]
  if (role === "Head" || role === "Admin" || role === "CEO") items.push({ to: "/duyet", label: "Duyệt đơn", Icon: CircleCheckBigIcon })
  if (role === "Admin") {
    items.push({ to: "/admin/cham-ho", label: "Chấm hộ", Icon: UserCheckIcon }, { to: "/admin/xuat-cong", label: "Xuất công", Icon: DownloadIcon })
  }
  if (canSeeReports(me)) items.push({ to: "/bao-cao", label: "Báo cáo", Icon: BarChart3Icon })
  return items
}

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    "relative flex min-h-16 flex-col items-center justify-center gap-0.5 px-0.5 text-center text-xs leading-tight font-semibold text-muted-foreground no-underline hover:text-foreground",
    "lg:min-h-12 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-lg lg:px-3 lg:text-left lg:text-base lg:hover:bg-accent",
    isActive &&
      "text-primary-ink before:absolute before:top-0 before:left-1/2 before:h-[3px] before:w-8 before:-translate-x-1/2 before:rounded-b-sm before:bg-primary lg:bg-primary-soft lg:before:top-1/2 lg:before:left-0 lg:before:h-6 lg:before:w-[3px] lg:before:translate-x-0 lg:before:-translate-y-1/2 lg:before:rounded-r-sm lg:before:rounded-b-none lg:hover:bg-primary-soft",
  )

/**
 * Khung chung. Điện thoại: thanh đầu gọn (tên + Đăng xuất), thanh điều hướng cố định ở đáy tầm ngón cái.
 * Màn rộng (lg): thanh đầu và cột điều hướng bên trái. Chỉ có một `<nav>`; CSS đổi vị trí.
 * Đăng xuất là form POST `/auth/logout` (server redirect về login).
 */
export function AppShell() {
  const me = useMe()
  const name = me.employee?.fullName ?? me.upn
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
      <a
        href="#main"
        className="absolute -top-16 left-2 z-30 rounded-lg border-2 border-ring bg-card px-4 py-3 font-semibold focus:top-2"
      >
        Bỏ qua điều hướng
      </a>
      <header className="sticky top-0 z-10 flex min-h-14 items-center justify-between gap-3 border-b bg-card px-4 lg:col-span-2 lg:px-8">
        <span className="inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight whitespace-nowrap">
          <span aria-hidden="true" className="relative size-[1.125rem] rounded-full border-[3px] border-primary after:absolute after:inset-0.5 after:rounded-full after:bg-primary" />
          Chấm công
        </span>
        <div className="flex min-w-0 items-center gap-3">
          <span className="min-w-0 truncate text-sm font-semibold text-muted-foreground">{name}</span>
          <form method="post" action="/auth/logout">
            <Button type="submit" variant="secondary" size="sm">
              Đăng xuất
            </Button>
          </form>
        </div>
      </header>
      <nav
        aria-label="Điều hướng chính"
        className="fixed inset-x-0 bottom-0 z-20 border-t bg-card pb-[env(safe-area-inset-bottom)] lg:sticky lg:top-14 lg:bottom-auto lg:h-[calc(100dvh-3.5rem)] lg:self-start lg:border-t-0 lg:border-r lg:bg-transparent lg:p-3 lg:pt-5"
      >
        <ul className="m-0 grid list-none auto-cols-fr grid-flow-col p-0 lg:flex lg:flex-col lg:gap-1">
          {navItemsFor(me).map(({ to, label, Icon, end }) => (
            <li key={to}>
              <NavLink to={to} end={end} className={linkClass}>
                <Icon aria-hidden="true" className="size-6" strokeWidth={1.8} />
                <span>{label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <main id="main" className="mx-auto w-full max-w-5xl px-4 pt-5 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:mx-0 lg:p-8">
        <Outlet />
      </main>
    </div>
  )
}
