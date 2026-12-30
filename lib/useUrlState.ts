import { useEffect, useState } from 'react';

/** Estado guardado no endereço (?q=…), para o botão voltar trazer a mesma lista. */
export function useUrlState<T extends string>(key: string, initial: T, allowed?: readonly T[]) {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    const v = new URLSearchParams(location.search).get(key) as T | null;
    if (v !== null && (!allowed || allowed.includes(v))) setValue(v);
  }, []); // só ao abrir: depois disso quem manda é a tela
  const set = (v: T) => {
    setValue(v);
    const url = new URL(location.href);
    if (v === initial) url.searchParams.delete(key); else url.searchParams.set(key, v);
    try { history.replaceState(null, '', url); } catch { /* o Safari limita trocas seguidas */ }
  };
  return [value, set] as const;
}
