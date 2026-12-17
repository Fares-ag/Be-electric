'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  AlertOctagon,
  BatteryCharging,
  Building2,
  FileText,
  LineChart,
  ScrollText,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Package,
  Shield,
  Users,
  Warehouse,
  Wrench,
  CalendarCheck,
  ShieldCheck,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuthStore } from '@/stores/auth-store';
import { cn } from '@/lib/utils';
import beElectricLogo from '@/app/assets/beElectricLogo.png';

type NavItem = { href: string; label: string; icon: LucideIcon; matchPrefix?: boolean };

const NAV_SECTIONS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Executive',
    items: [
      { href: '/executive', label: 'Dashboard', icon: LineChart },
      { href: '/reports', label: 'Reports', icon: FileText, matchPrefix: true },
    ],
  },
  {
    title: 'Field',
    items: [
      { href: '/overview', label: 'Field overview', icon: LayoutDashboard },
      { href: '/technicians', label: 'Technicians', icon: Users, matchPrefix: true },
      { href: '/map', label: 'Live map', icon: MapPin },
      { href: '/activity', label: 'Activity', icon: Activity },
    ],
  },
  {
    title: 'Operations',
    items: [
      { href: '/work-orders', label: 'Work orders', icon: Wrench },
      { href: '/chargers', label: 'Chargers', icon: BatteryCharging },
      { href: '/escalations', label: 'Escalations', icon: AlertOctagon },
      { href: '/pm', label: 'PM', icon: CalendarCheck },
      { href: '/ppm', label: 'PPM compliance', icon: ShieldCheck, matchPrefix: true },
      { href: '/parts', label: 'Parts', icon: Package },
      { href: '/inventory', label: 'Inventory', icon: Warehouse },
    ],
  },
  {
    title: 'Administration',
    items: [
      { href: '/users', label: 'Users', icon: Shield },
      { href: '/companies', label: 'Companies', icon: Building2 },
      { href: '/support', label: 'Support', icon: ClipboardList },
      { href: '/audit', label: 'Audit log', icon: ScrollText },
    ],
  },
];

function navItemActive(pathname: string, href: string, matchPrefix?: boolean): boolean {
  if (matchPrefix) return pathname === href || pathname.startsWith(`${href}/`);
  return pathname === href;
}

function initialsFromEmail(email?: string | null): string {
  const local = (email ?? '').split('@')[0] ?? '';
  const parts = local.split(/[._-]+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : local.slice(0, 2);
  return letters.toUpperCase() || 'SA';
}

function NavSections({
  pathname,
  onLinkClick,
}: {
  pathname: string;
  onLinkClick?: () => void;
}) {
  return (
    <div className="space-y-5">
      {NAV_SECTIONS.map((section) => (
        <div key={section.title}>
          <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
            {section.title}
          </p>
          <ul className="space-y-0.5">
            {section.items.map(({ href, label, icon: Icon, matchPrefix }) => {
              const isActive = navItemActive(pathname, href, matchPrefix);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    prefetch
                    onClick={onLinkClick}
                    aria-current={isActive ? 'page' : undefined}
                    className={cn(
                      'flex min-h-[38px] items-center gap-3 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors duration-150',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                      isActive
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:bg-accent hover:text-primary'
                    )}
                  >
                    <Icon className="h-[1.125rem] w-[1.125rem] shrink-0" aria-hidden />
                    <span className="truncate">{label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/executive" className="flex items-center gap-2.5" aria-label="Be Electric Super Admin home">
      <Image
        src={beElectricLogo}
        alt="Be Electric"
        className={cn('w-auto object-contain', compact ? 'h-7' : 'h-8')}
        priority
      />
      <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-primary">
        Admin
      </span>
    </Link>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, signOut } = useAuthStore();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (mobileMenuOpen) document.body.style.overflow = 'hidden';
    else document.body.style.overflow = '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileMenuOpen]);

  const footerBlock = (
    <div className="shrink-0 border-t border-border p-3">
      <div className="flex items-center gap-3 rounded-lg px-2 py-2">
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground"
          aria-hidden
        >
          {initialsFromEmail(user?.email)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">{user?.name || user?.email}</p>
          <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          aria-label="Sign out"
          title="Sign out"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <LogOut className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      {/* Desktop sidebar: fixed so it stays put while the page scrolls. */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-border bg-card lg:flex print:hidden">
        <div className="flex h-16 shrink-0 items-center border-b border-border px-5">
          <Brand />
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-5" aria-label="Main">
          <NavSections pathname={pathname} />
        </nav>
        {footerBlock}
      </aside>

      {/* Phone and tablet top bar. */}
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-border bg-card/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-card/80 sm:px-6 lg:hidden print:hidden">
        <Brand compact />
        <button
          type="button"
          aria-label="Open menu"
          aria-expanded={mobileMenuOpen}
          onClick={() => setMobileMenuOpen(true)}
          className="-mr-2 flex h-10 w-10 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-muted"
        >
          <Menu className="h-5 w-5" aria-hidden />
        </button>
      </header>

      <div
        className={cn(
          'fixed inset-0 z-50 transition-opacity duration-200 lg:hidden print:hidden',
          mobileMenuOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        )}
        aria-hidden={!mobileMenuOpen}
      >
        <button
          type="button"
          aria-label="Close menu"
          tabIndex={-1}
          className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
          onClick={() => setMobileMenuOpen(false)}
        />
        <aside
          className={cn(
            'absolute inset-y-0 left-0 flex w-[min(288px,85vw)] flex-col border-r border-border bg-card shadow-xl transition-transform duration-200 ease-out',
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          )}
        >
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-border px-4">
            <Brand compact />
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setMobileMenuOpen(false)}
              className="-mr-2 flex h-10 w-10 items-center justify-center rounded-lg hover:bg-muted"
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>
          <nav className="flex-1 overflow-y-auto px-3 py-5" aria-label="Main">
            <NavSections pathname={pathname} onLinkClick={() => setMobileMenuOpen(false)} />
          </nav>
          {footerBlock}
        </aside>
      </div>

      <main className="min-w-0 lg:pl-64 print:pl-0">
        <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8 print:max-w-none print:p-0">{children}</div>
      </main>
    </div>
  );
}
