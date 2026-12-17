'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

const TABS = [
  { href: '/ppm', label: 'Visits' },
  { href: '/ppm/contracts', label: 'Contracts' },
  { href: '/ppm/templates', label: 'Checklists' },
  { href: '/ppm/instruments', label: 'Test instruments' },
];

export function PpmTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="PPM sections" className="flex gap-1 overflow-x-auto border-b border-border">
      {TABS.map((t) => {
        const active =
          t.href === '/ppm'
            ? pathname === '/ppm' || /^\/ppm\/(?!contracts|templates|instruments)/.test(pathname)
            : pathname === t.href || pathname.startsWith(`${t.href}/`);
        return (
          <Link
            key={t.href}
            href={t.href}
            className={cn(
              '-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors',
              active ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
