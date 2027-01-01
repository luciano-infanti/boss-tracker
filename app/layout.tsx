import type { Metadata } from 'next';
import { IBM_Plex_Sans } from 'next/font/google';
import { Analytics } from '@vercel/analytics/next';
import Nav from '@/components/Nav';
import './globals.css';

const plex = IBM_Plex_Sans({ subsets: ['latin'], weight: ['400', '500'] });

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
      <body className={`${plex.className} min-h-screen`}>
        <Nav />
        <main className="mx-auto max-w-3xl px-4 py-8">{children}</main>
        <footer className="mx-auto max-w-3xl px-4 pb-8 text-xs text-secondary">
          Dados: <a className="underline hover:text-primary" href="https://rubinot.com.br/killstats" target="_blank" rel="noopener noreferrer">RubinOT</a>. Imagens: <a className="underline hover:text-primary" href="https://tibia.fandom.com" target="_blank" rel="noopener noreferrer">TibiaWiki</a>
        </footer>
        <Analytics />
      </body>
    </html>
  );
}
