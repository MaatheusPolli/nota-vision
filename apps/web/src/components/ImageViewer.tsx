import { useRef, useState } from 'react';

/** Visualizador com zoom (roda/botões), arrasto e troca de página. */
export function ImageViewer({ urls }: { urls: string[] }) {
  const [pagina, setPagina] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const arrasto = useRef<{ x: number; y: number } | null>(null);

  const reset = () => {
    setZoom(1);
    setPos({ x: 0, y: 0 });
  };
  const aplicarZoom = (f: number) => setZoom((z) => Math.min(6, Math.max(0.5, z * f)));

  if (!urls.length) return <div className="grid h-full place-items-center text-sm text-slate-500">Sem imagem processada</div>;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-1 border-b border-slate-200 bg-white px-2 py-1.5 text-sm">
        <button className="rounded px-2 py-0.5 hover:bg-slate-100" onClick={() => aplicarZoom(1 / 1.25)} aria-label="Diminuir zoom">−</button>
        <span className="w-12 text-center tabular-nums text-slate-600">{Math.round(zoom * 100)}%</span>
        <button className="rounded px-2 py-0.5 hover:bg-slate-100" onClick={() => aplicarZoom(1.25)} aria-label="Aumentar zoom">+</button>
        <button className="rounded px-2 py-0.5 text-slate-600 hover:bg-slate-100" onClick={reset}>ajustar</button>
        {urls.length > 1 && (
          <div className="ml-auto flex items-center gap-1">
            <button disabled={pagina === 0} className="rounded px-2 py-0.5 hover:bg-slate-100 disabled:opacity-40" onClick={() => (setPagina(pagina - 1), reset())}>‹</button>
            <span className="tabular-nums text-slate-600">{pagina + 1}/{urls.length}</span>
            <button disabled={pagina === urls.length - 1} className="rounded px-2 py-0.5 hover:bg-slate-100 disabled:opacity-40" onClick={() => (setPagina(pagina + 1), reset())}>›</button>
          </div>
        )}
      </div>
      <div
        className="relative flex-1 cursor-grab overflow-hidden bg-slate-800 active:cursor-grabbing"
        onWheel={(e) => aplicarZoom(e.deltaY < 0 ? 1.1 : 1 / 1.1)}
        onPointerDown={(e) => {
          arrasto.current = { x: e.clientX - pos.x, y: e.clientY - pos.y };
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => arrasto.current && setPos({ x: e.clientX - arrasto.current.x, y: e.clientY - arrasto.current.y })}
        onPointerUp={() => (arrasto.current = null)}
        onDoubleClick={reset}
      >
        <img
          src={urls[pagina]}
          alt={`Página ${pagina + 1} do documento`}
          draggable={false}
          className="absolute inset-0 m-auto max-h-full max-w-full select-none"
          style={{ transform: `translate(${pos.x}px, ${pos.y}px) scale(${zoom})`, transformOrigin: 'center' }}
        />
      </div>
    </div>
  );
}
