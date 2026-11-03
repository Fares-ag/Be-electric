'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  Building2,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Shield,
  Users,
  Warehouse,
  Wrench,
  CalendarCheck,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuthStore } from '@/stores/auth-store';
import { cn } from '@/lib/utils';
import beElectricLogo from '@/app/assets/beElectricLogo.png';

type NavItem = { href: string; label: string; icon: LucideIcon; matchPrefix?: boolean };

const NAV_SECTIONS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Platform',
    items: [
      { href: '/overview', label: 'Overview', icon: LayoutDashboard },
      { href: '/technicians', label: 'Technicians', icon: Users, matchPrefix: true },
      { href: '/activity', label: 'Activity', icon: Activity },
    ],
  },
  {
    title: 'Operations',
    items: [
      { href: '/work-orders', label: 'Work orders', icon: Wrench },
      { href: '/pm', label: 'PM', icon: CalendarCheck },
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
    ],
  },
];

function navItemActive(pathname: string, href: string, matchPrefix?: boolean): boolean {
  if (matchPrefix) return pathname === href || pathname.startsWith(`${href}/`);
  return pathname === href;
}

function NavSections({
  pathname,
  onLinkClick,
}: {
  pathname: string;
  onLinkClick?: () => void;
}) {
  return (
    <>
      {NAV_SECTIONS.map((section) => (
        <div key={section.title} className="space-y-1">
          <p className="px-4 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80 first:pt-0">
            {section.title}
          </p>
          {section.items.map(({ href, label, icon: Icon, matchPrefix }) => {
            const isActive = navItemActive(pathname, href, matchPrefix);
            return (
              <Link
                key={href}
                href={href}
                prefetch
                onClick={onLinkClick}
                className={cn(
                  'flex items-center gap-3 rounded-lg px-4 py-2.5 text-sm font-medium transition-all duration-200 min-h-[44px]',
                  isActive
                    ? 'bg-primary text-primary-foreground shadow-button-primary'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                <Icon className="h-[1.125rem] w-[1.125rem] shrink-0" />
                <span className="truncate">{label}</span>
              </Link>
            );
          })}
        </div>
      ))}
    </>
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

  const brand = (
    <div className="flex min-h-[4.5rem] flex-col justify-center gap-0.5 border-b border-border px-5 py-4 shrink-0">
      <Image
        src={beElectricLogo}
        alt="Be Electric"
        className="h-9 w-auto object-contain"
        priority
      />
      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        Super Admin
      </p>
    </div>
  );

  const footerBlock = (
    <div className="border-t border-border bg-muted/30 p-5 shrink-0">
      <p className="truncate text-xs font-medium text-foreground">{user?.email}</p>
      <p className="truncate text-xs text-muted-foreground">Super Admin</p>
      <button
        type="button"
        onClick={() => void signOut()}
        className={cn(
          'mt-4 flex w-full items-center gap-4 rounded-lg px-4 py-3 text-sm font-medium min-h-[48px]',
          'text-muted-foreground hover:bg-muted hover:text-foreground',
          'transition-colors duration-200'
        )}
      >
        <LogOut className="h-4 w-4" />
        Sign Out
      </button>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="hidden md:flex w-64 flex-col border-r border-border bg-card shadow-soft">
        {brand}
        <nav className="flex-1 overflow-y-auto p-3 pt-4">
          <NavSections pathname={pathname} />
        </nav>
        {footerBlock}
      </aside>

      <div className="fixed top-0 left-0 right-0 z-40 grid h-14 grid-cols-3 items-center border-b border-border bg-card px-4 md:hidden">
        <div className="w-10" aria-hidden />
        <div className="flex flex-col items-center justify-center">
          <Image
            src={beElectricLogo}
            alt="Be Electric"
            className="h-8 w-auto object-contain"
            priority
          />
          <span className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
            Super Admin
          </span>
        </div>
        <div className="flex justify-end">
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => setMobileMenuOpen(true)}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-foreground hover:bg-muted transition-colors"
          >
            <Menu className="h-6 w-6" />
          </button>
        </div>
      </div>

      <div
        className={cn(
          'fixed inset-0 z-50 md:hidden transition-opacity duration-200',
          mobileMenuOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
        )}
        aria-hidden={!mobileMenuOpen}
      >
        <button
          type="button"
          aria-label="Close menu"
          className="absolute inset-0 bg-black/50 backdrop-blur-sm"
          onClick={() => setMobileMenuOpen(false)}
        />
        <aside
          className={cn(
            'absolute top-0 left-0 bottom-0 w-[min(280px,85vw)] flex flex-col bg-card border-r border-border shadow-xl transition-transform duration-200 ease-out',
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          )}
        >
          <div className="flex h-14 items-center justify-between px-4 border-b border-border">
            <span className="font-display text-base font-semibold text-foreground">Menu</span>
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setMobileMenuOpen(false)}
              className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-muted"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <nav className="flex-1 overflow-y-auto p-3 pt-4">
            <NavSections pathname={pathname} onLinkClick={() => setMobileMenuOpen(false)} />
          </nav>
          {footerBlock}
        </aside>
      </div>

      <main className="flex-1 md:pl-64">
        <div className="mx-auto max-w-7xl px-4 pb-10 pt-20 md:px-6 md:py-8">{children}</div>
      </main>
    </div>
  );
}
