'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [['/', 'Bosses'], ['/previsoes', 'Previsões']] as const;

export default function Nav() {
  const path = usePathname();
  const active = (href: string) => path === href || (href === '/' && path.startsWith('/boss/'));
  return (
    <header className="sticky top-0 z-10 border-b border-border bg-surface">
      <div className="mx-auto flex h-14 max-w-5xl items-center gap-6 px-4">
        <Link href="/" className="font-semibold text-white">Dimensian</Link>
        <nav aria-label="Principal" className="flex h-full gap-5 text-sm">
          {LINKS.map(([href, label]) => (
            <Link key={href} href={href} aria-current={active(href) ? 'page' : undefined}
              className={`flex h-full items-center border-b-2 pt-0.5 ${active(href) ? 'border-purple-400 text-white' : 'border-transparent text-secondary hover:text-white'}`}>
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
