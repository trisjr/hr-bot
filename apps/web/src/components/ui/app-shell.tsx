import type { MeDto } from '@hr-bot/contract';
import {
  BarChart3Icon,
  ChevronDownIcon,
  ClipboardCheckIcon,
  Clock3Icon,
  FileSpreadsheetIcon,
  LogOutIcon,
  MonitorIcon,
  MoonIcon,
  SunIcon,
  UserCheckIcon,
  UsersIcon,
  type LucideIcon,
} from 'lucide-react';
import { Fragment } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';

import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Separator } from '@/components/ui/separator';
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
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar';
import { Toaster } from '@/components/ui/sonner';
import { initialsOf } from '@/lib/format';
import { ROLE_LABELS } from '@/lib/labels';
import { useColorScheme, type ColorSchemePreference } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { useMe } from '@/session';

export interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  group: 'Cá nhân' | 'Quản lý' | 'Quản trị HR' | 'Phân tích';
  Icon: LucideIcon;
  end?: boolean;
}

/** Người xem vào được báo cáo: owner, Admin, CEO, hoặc Head có Unit (khớp `audienceFor` của API). */
function canSeeReports(me: MeDto): boolean {
  if (me.isOwner) return true;
  const e = me.employee;
  if (e === null) return false;
  return e.role === 'Admin' || e.role === 'CEO' || (e.role === 'Head' && e.unit !== null);
}

export function navItemsFor(me: MeDto): NavItem[] {
  const role = me.employee?.role;
  const items: NavItem[] = [
    { to: '/', label: 'Hôm nay', shortLabel: 'Hôm nay', group: 'Cá nhân', Icon: Clock3Icon, end: true },
  ];
  if (role === 'Head' || role === 'Admin' || role === 'CEO') {
    items.push({ to: '/duyet', label: 'Duyệt đơn', shortLabel: 'Duyệt', group: 'Quản lý', Icon: ClipboardCheckIcon });
  }
  if (role === 'Admin') {
    items.push(
      { to: '/admin/cham-ho', label: 'Chấm hộ', shortLabel: 'Chấm hộ', group: 'Quản trị HR', Icon: UserCheckIcon },
      { to: '/admin/xuat-cong', label: 'Xuất công', shortLabel: 'Xuất công', group: 'Quản trị HR', Icon: FileSpreadsheetIcon },
    );
  }
  // Khớp `canManageEmployees` của API: owner (kể cả khi không có hồ sơ) và Admin.
  if (me.isOwner || role === 'Admin') {
    items.push({ to: '/admin/nhan-vien', label: 'Nhân viên', shortLabel: 'Nhân viên', group: 'Quản trị HR', Icon: UsersIcon });
  }
  if (canSeeReports(me)) {
    items.push({ to: '/bao-cao', label: 'Báo cáo', shortLabel: 'Báo cáo', group: 'Phân tích', Icon: BarChart3Icon });
  }
  return items;
}

interface Crumb {
  label: string;
  to?: string;
}

function breadcrumbsFor(pathname: string): Crumb[] {
  if (pathname === '/') return [{ label: 'Hôm nay' }];
  if (pathname.startsWith('/giai-trinh')) return [{ label: 'Hôm nay', to: '/' }, { label: 'Giải trình' }];
  if (pathname === '/duyet') return [{ label: 'Duyệt đơn' }];
  if (pathname.startsWith('/duyet/')) return [{ label: 'Duyệt đơn', to: '/duyet' }, { label: 'Chi tiết đơn' }];
  if (pathname === '/admin/cham-ho') return [{ label: 'Quản trị HR' }, { label: 'Chấm hộ' }];
  if (pathname === '/admin/xuat-cong') return [{ label: 'Quản trị HR' }, { label: 'Xuất công' }];
  if (pathname === '/admin/nhan-vien') return [{ label: 'Quản trị HR' }, { label: 'Nhân viên' }];
  if (pathname.startsWith('/bao-cao/ngay')) return [{ label: 'Báo cáo', to: '/bao-cao' }, { label: 'Báo cáo ngày' }];
  if (pathname.startsWith('/bao-cao/tuan')) return [{ label: 'Báo cáo', to: '/bao-cao' }, { label: 'Báo cáo tuần' }];
  if (pathname.startsWith('/bao-cao')) return [{ label: 'Báo cáo' }];
  return [{ label: 'HR Portal' }];
}

function roleSummary(me: MeDto): string {
  if (me.employee !== null) {
    const base = ROLE_LABELS[me.employee.role];
    return me.employee.unit ? `${base} · ${me.employee.unit}` : base;
  }
  return me.isOwner ? 'Chủ sở hữu (Owner)' : 'Tài khoản ngoài';
}

function isNavItemActive(pathname: string, item: NavItem): boolean {
  if (item.end) return pathname === item.to;
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}

function SidebarNav({ items }: { items: NavItem[] }) {
  const { pathname } = useLocation();
  const { isMobile, setOpenMobile } = useSidebar();

  const groupOrder: NavItem['group'][] = ['Cá nhân', 'Quản lý', 'Quản trị HR', 'Phân tích'];
  const grouped = groupOrder
    .map((group) => ({ group, items: items.filter((item) => item.group === group) }))
    .filter((g) => g.items.length > 0);

  return (
    <nav aria-label={isMobile ? 'Menu điều hướng' : 'Điều hướng chính'} className="flex flex-1 flex-col gap-1">
      {grouped.map(({ group, items: groupItems }) => (
        <SidebarGroup key={group} className="py-1.5">
          <SidebarGroupLabel className="text-[11px] font-semibold tracking-wider text-muted-foreground/80 uppercase">
            {group}
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {groupItems.map((item) => {
                const active = isNavItemActive(pathname, item);
                return (
                  <SidebarMenuItem key={item.to}>
                    <SidebarMenuButton
                      asChild
                      isActive={active}
                      tooltip={item.label}
                      className={cn(
                        'relative h-9 font-medium text-sidebar-foreground transition-colors',
                        active &&
                          'bg-primary-soft font-semibold text-primary-soft-foreground before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-r-full before:bg-primary hover:bg-primary-soft hover:text-primary-soft-foreground',
                      )}
                    >
                      <NavLink to={item.to} end={item.end} onClick={() => setOpenMobile(false)}>
                        <item.Icon className="size-4 shrink-0" aria-hidden="true" />
                        <span>{item.label}</span>
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      ))}
    </nav>
  );
}

function MobileBottomNav({ items }: { items: NavItem[] }) {
  const { isMobile } = useSidebar();
  if (!isMobile) return null;

  return (
    <nav
      aria-label="Điều hướng chính"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm md:hidden"
    >
      <ul className="m-0 grid list-none auto-cols-fr grid-flow-col p-0">
        {items.map((item) => (
          <li key={item.to} className="min-w-0">
            <NavLink
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'relative flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-medium text-muted-foreground no-underline transition-colors hover:text-foreground',
                  isActive &&
                    'font-semibold text-primary before:absolute before:top-0 before:left-1/2 before:h-0.5 before:w-8 before:-translate-x-1/2 before:rounded-b-full before:bg-primary',
                )
              }
            >
              <item.Icon className="size-5 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.shortLabel}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function UserProfileMenu({ me, displayName, roleText }: { me: MeDto; displayName: string; roleText: string }) {
  const { preference, systemScheme, setPreference } = useColorScheme();
  const initials = initialsOf(displayName);
  const systemHint = systemScheme === 'dark' ? 'Tối' : 'Sáng';

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="h-9 gap-2 rounded-lg px-2 text-left hover:bg-accent"
          aria-label="Tài khoản và giao diện"
        >
          <Avatar className="size-7 border border-border">
            <AvatarFallback className="bg-primary-soft text-xs font-semibold text-primary-soft-foreground">
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className="hidden min-w-0 flex-col items-start leading-tight sm:flex">
            <span className="max-w-36 truncate text-xs font-semibold text-foreground">{displayName}</span>
            <span className="max-w-36 truncate text-[11px] text-muted-foreground">{roleText}</span>
          </div>
          <ChevronDownIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <div className="flex flex-col gap-1">
            <span className="text-sm font-semibold text-foreground">{displayName}</span>
            <span className="truncate text-xs text-muted-foreground">{me.upn}</span>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <Badge variant="primary">{roleText}</Badge>
              {me.employee !== null && (
                <Badge variant="outline" className="font-mono text-[11px]">
                  {me.employee.personnelId}
                </Badge>
              )}
            </div>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Giao diện hiển thị</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={preference}
          onValueChange={(value) => setPreference(value as ColorSchemePreference)}
        >
          <DropdownMenuRadioItem value="system" className="gap-2">
            <MonitorIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <span>Hệ thống ({systemHint})</span>
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="light" className="gap-2">
            <SunIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <span>Sáng</span>
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark" className="gap-2">
            <MoonIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <span>Tối</span>
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ShellLayout() {
  const me = useMe();
  const { pathname } = useLocation();
  const displayName = me.employee?.fullName ?? me.upn;
  const roleText = roleSummary(me);
  const items = navItemsFor(me);
  const crumbs = breadcrumbsFor(pathname);

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground focus:shadow-lg"
      >
        Bỏ qua điều hướng
      </a>

      <Sidebar collapsible="icon" className="border-r border-sidebar-border">
        <SidebarHeader className="border-b border-sidebar-border px-3 py-3">
          <Link
            to="/"
            className="flex items-center gap-2.5 rounded-md px-1 py-0.5 text-foreground no-underline outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
              <Clock3Icon className="size-4.5" aria-hidden="true" />
            </div>
            <div className="flex min-w-0 flex-col group-data-[collapsible=icon]:hidden">
              <span className="truncate text-sm font-semibold tracking-tight text-foreground">HR Portal</span>
              <span className="truncate text-[11px] text-muted-foreground">Quản lý chấm công</span>
            </div>
          </Link>
        </SidebarHeader>

        <SidebarContent className="px-1 py-2">
          <SidebarNav items={items} />
        </SidebarContent>

        <SidebarFooter className="border-t border-sidebar-border p-3 group-data-[collapsible=icon]:p-2">
          <div className="flex items-center gap-2 rounded-lg bg-muted/50 px-2.5 py-2 text-xs text-muted-foreground group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:p-0">
            <span className="size-2 shrink-0 rounded-full bg-success" aria-hidden="true" />
            <div className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
              <p className="truncate font-medium text-foreground">Giờ Việt Nam (GMT+7)</p>
              <p className="truncate text-[11px] text-muted-foreground">{roleText}</p>
            </div>
          </div>
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>

      <div className="relative flex min-h-svh min-w-0 flex-1 flex-col bg-background">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-card/95 px-4 backdrop-blur-xs lg:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <SidebarTrigger className="-ml-1 text-muted-foreground hover:text-foreground" aria-label="Mở hoặc thu gọn thanh điều hướng" />
            <Separator orientation="vertical" className="h-4" />
            <Breadcrumb className="min-w-0">
              <BreadcrumbList className="flex-nowrap">
                {crumbs.map((crumb, index) => {
                  const isLast = index === crumbs.length - 1;
                  return (
                    <Fragment key={`${crumb.label}-${index}`}>
                      {index > 0 && <BreadcrumbSeparator />}
                      <BreadcrumbItem className="min-w-0">
                        {isLast ? (
                          <BreadcrumbPage className="truncate font-medium text-foreground">{crumb.label}</BreadcrumbPage>
                        ) : crumb.to ? (
                          <BreadcrumbLink asChild>
                            <Link to={crumb.to} className="truncate text-muted-foreground hover:text-foreground">
                              {crumb.label}
                            </Link>
                          </BreadcrumbLink>
                        ) : (
                          <span className="truncate text-muted-foreground">{crumb.label}</span>
                        )}
                      </BreadcrumbItem>
                    </Fragment>
                  );
                })}
              </BreadcrumbList>
            </Breadcrumb>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <UserProfileMenu me={me} displayName={displayName} roleText={roleText} />
            <Separator orientation="vertical" className="hidden h-5 sm:block" />
            <form method="post" action="/auth/logout">
              <Button type="submit" variant="outline" size="sm" className="h-9 gap-1.5 px-2.5 sm:px-3">
                <LogOutIcon className="size-3.5" aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">Đăng xuất</span>
              </Button>
            </form>
          </div>
        </header>

        <main
          id="main"
          className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-10 lg:px-8 lg:py-7"
        >
          <Outlet />
        </main>
      </div>

      <MobileBottomNav items={items} />
      <Toaster />
    </>
  );
}

/**
 * Khung ứng dụng Enterprise B2B HR SaaS.
 * - Desktop (`>= 768px`): Collapsible Sidebar bên trái + Sticky Topbar với Breadcrumb, Profile/Theme menu & Đăng xuất.
 * - Mobile (`< 768px`): Topbar gọn + Drawer menu + Bottom Navigation bar vừa tầm ngón cái.
 */
export function AppShell() {
  return (
    <SidebarProvider>
      <ShellLayout />
    </SidebarProvider>
  );
}
