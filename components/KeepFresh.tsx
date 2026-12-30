'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';

/**
 * O servidor entrega a cópia guardada a quem chega primeiro, mesmo vencida, e só então refaz a página.
 * Aqui quem recebeu a cópia velha, ou deixou a aba aberta na virada do server save, busca a nova sozinho.
 */
export default function KeepFresh({ staleAt }: { staleAt: number }) {
  const router = useRouter(), tries = useRef(0), last = useRef(staleAt);
  useEffect(() => {
    if (last.current !== staleAt) { last.current = staleAt; tries.current = 0; }
    let timer: ReturnType<typeof setTimeout>;
    const plan = () => {
      clearTimeout(timer);
      if (document.hidden || tries.current >= 3) return;
      timer = setTimeout(() => { tries.current++; router.refresh(); plan(); }, Math.max(2500, staleAt - Date.now() + 1000));
    };
    plan();
    document.addEventListener('visibilitychange', plan);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', plan); };
  }, [router, staleAt]);
  return null;
}
