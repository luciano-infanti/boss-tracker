import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-2xl font-bold text-white">Página não encontrada</h1>
      <Link href="/" className="mt-3 inline-block text-sm text-purple-400 hover:text-purple-300">Ver todos os bosses</Link>
    </div>
  );
}
