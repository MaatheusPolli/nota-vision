import { useEffect, useState, type ReactNode } from 'react';

/** Roteamento por hash — suficiente para três telas, sem dependência extra. */
export const navegar = (to: string) => {
  window.location.hash = to;
};

export function useRota(): string {
  const [rota, setRota] = useState(() => window.location.hash.slice(1) || '/documentos');
  useEffect(() => {
    const h = () => setRota(window.location.hash.slice(1) || '/documentos');
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  return rota;
}

export function Link({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  return (
    <a href={`#${to}`} className={className}>
      {children}
    </a>
  );
}
