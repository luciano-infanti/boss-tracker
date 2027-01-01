import Link from 'next/link';

export default function NotFound() {
  return (
    <>
      <h1 className="text-2xl font-medium">Página não encontrada</h1>
      <Link href="/" className="mt-2 inline-block text-sm text-secondary underline hover:text-primary">Ver todos os bosses</Link>
    </>
  );
}
