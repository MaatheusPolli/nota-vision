import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, usd, type Documento, type Registro } from '../api';
import { campoId, FieldForm } from '../components/FieldForm';
import { ImageViewer } from '../components/ImageViewer';
import { IssueList } from '../components/IssueList';
import { navegar } from '../router';

export function ReviewPage({ id }: { id: string }) {
  const [reg, setReg] = useState<Registro>();
  const [doc, setDoc] = useState<Documento>();
  const [erro, setErro] = useState<{ msg: string; detalhes: string[] }>();
  const [salvando, setSalvando] = useState(false);
  const envioEmAndamento = useRef(false);

  useEffect(() => {
    let atual = true; // resposta de um documento já deixado para trás é ignorada
    setReg(undefined);
    setDoc(undefined);
    setErro(undefined);
    api
      .obter(id)
      .then((r) => {
        if (!atual) return;
        setReg(r);
        setDoc(r.dados);
      })
      .catch((e: Error) => atual && setErro({ msg: e.message, detalhes: [] }));
    return () => {
      atual = false;
    };
  }, [id]);

  const focar = (campo: string) => {
    const el = document.getElementById(campoId(campo));
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el?.focus();
  };

  const salvar = useCallback(async () => {
    // Enquanto o próximo carrega, `doc` ainda pode ser o anterior: nunca enviar sob outro id.
    if (!doc || reg?.id !== id || envioEmAndamento.current) return;
    envioEmAndamento.current = true;
    setSalvando(true);
    setErro(undefined);
    try {
      await api.revisar(id, doc);
      const fila = await api.fila();
      const proximo = fila.find((d) => d.id !== id);
      navegar(proximo ? `/revisao/${proximo.id}` : '/documentos');
    } catch (e) {
      setErro(e instanceof ApiError ? { msg: e.message, detalhes: e.detalhes } : { msg: String(e), detalhes: [] });
    } finally {
      envioEmAndamento.current = false;
      setSalvando(false);
    }
  }, [doc, reg, id]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        void salvar();
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [salvar]);

  if (!reg) return <p className="p-6 text-sm text-slate-500">{erro ? erro.msg : 'Carregando…'}</p>;

  const urls = Array.from({ length: reg.paginas }, (_, i) => api.paginaUrl(reg.id, i + 1));

  return (
    <div className="grid h-[calc(100vh-3.5rem)] grid-cols-1 lg:grid-cols-2">
      <div className="h-[50vh] lg:h-full">
        <ImageViewer urls={urls} />
      </div>
      <div className="flex h-full flex-col overflow-hidden border-l border-slate-200 bg-white">
        <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-200 px-5 py-3 text-xs text-slate-500">
          <span className="font-mono">{reg.id.slice(0, 8)}</span>
          <span>status: <b className="text-slate-800">{reg.status}</b></span>
          <span>custo: {usd(reg.custoUsd)}</span>
          {reg.duracaoMs !== undefined && <span>{(reg.duracaoMs / 1000).toFixed(1)} s</span>}
          <span className="ml-auto flex gap-3">
            <a className="text-sky-700 hover:underline" href={api.exportUrl(reg.id, 'json')} target="_blank" rel="noreferrer">JSON</a>
            <a className="text-sky-700 hover:underline" href={api.exportUrl(reg.id, 'csv')}>CSV</a>
          </span>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {reg.erro && <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-800">Falha em {reg.falhaEm}: {reg.erro}</p>}
          <IssueList issues={reg.issues} incertos={reg.camposIncertos} onFoco={focar} />
          {doc ? (
            <FieldForm doc={doc} conf={reg.confianca} onChange={setDoc} />
          ) : (
            <p className="text-sm text-slate-500">Documento sem extração — não há o que revisar.</p>
          )}
        </div>

        {doc && (
          <footer className="border-t border-slate-200 px-5 py-3">
            {erro && (
              <div className="mb-2 rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-800">
                {erro.msg}
                {erro.detalhes.length > 0 && <ul className="mt-1 list-inside list-disc font-mono text-xs">{erro.detalhes.map((d) => <li key={d}>{d}</li>)}</ul>}
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500">Ctrl+Enter confirma e abre o próximo da fila</span>
              <button
                onClick={() => void salvar()}
                disabled={salvando}
                className="rounded-md bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
              >
                {salvando ? 'Salvando…' : 'Confirmar revisão'}
              </button>
            </div>
          </footer>
        )}
      </div>
    </div>
  );
}
