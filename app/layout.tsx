import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { Analytics } from '@vercel/analytics/next';
import Nav from '@/components/Nav';
import './globals.css';

const inter = Inter({ subsets: ['latin'] });

const title = 'Bosses do Dimensian', description = 'Mortes e previsões dos bosses raros do Dimensian, no RubinOT.';
export const metadata: Metadata = {
  metadataBase: new URL('https://dimensian-boss-tracker.vercel.app'),
  title: { default: title, template: '%s | Dimensian' },
  description,
  openGraph: { title, description, url: '/', siteName: title, images: ['/icon.png'], locale: 'pt_BR', type: 'website' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className={`${inter.className} min-h-screen`}>
        <Nav />
        <main className="mx-auto max-w-5xl px-4 py-8 md:py-10">{children}</main>
        <footer className="mx-auto max-w-5xl px-4 pb-10 text-xs text-secondary">
          Mortes: <a className="underline hover:text-white" href="https://rubinot.com.br/killstats" target="_blank" rel="noopener noreferrer">kill statistics do RubinOT</a>. Imagens: <a className="underline hover:text-white" href="https://tibia.fandom.com" target="_blank" rel="noopener noreferrer">TibiaWiki</a>.
        </footer>
        <Analytics />
      </body>
    </html>
  );
}
