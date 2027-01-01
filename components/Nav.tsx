'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [['/', 'Bosses'], ['/previsoes', 'Previsões']] as const;

export default function Nav() {
  const path = usePathname();
  const active = (href: string) => path === href || (href === '/' && path.startsWith('/boss/'));
  return (
    <header className="sticky top-0 z-10 border-b border-border bg-background">
      <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
        <Link href="/" className="font-medium">Dimensian</Link>
        <nav aria-label="Principal" className="flex h-full gap-5 text-sm">
          {LINKS.map(([href, label]) => (
            <Link key={href} href={href} aria-current={active(href) ? 'page' : undefined}
              className={`flex h-full items-center ${active(href) ? '' : 'text-secondary hover:text-primary'}`}>
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
