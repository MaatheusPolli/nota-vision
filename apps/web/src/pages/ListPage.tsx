import { useEffect, useState } from 'react';
import { api, brl, usd, type Metricas, type Registro, type Status } from '../api';
import { Link } from '../router';

const STATUS_COR: Record<Status, string> = {
  processando: 'bg-slate-100 text-slate-700',
  pronto: 'bg-emerald-100 text-emerald-800',
  revisao: 'bg-rose-100 text-rose-800',
  partial: 'bg-amber-100 text-amber-800',
  erro: 'bg-slate-800 text-white',
};

function Stat({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
      <div className="text-xs text-slate-500">{rotulo}</div>
      <div className="mt-0.5 text-lg font-semibold tabular-nums">{valor}</div>
    </div>
  );
}

export function ListPage({ apenasFila = false }: { apenasFila?: boolean }) {
  const [docs, setDocs] = useState<Registro[]>();
  const [m, setM] = useState<Metricas>();
  const [filtro, setFiltro] = useState<Status | ''>('');
  const [erro, setErro] = useState<string>();

  useEffect(() => {
    const carregar = () =>
      Promise.all([apenasFila ? api.fila() : api.listar(filtro || undefined), api.metricas()])
        .then(([d, mm]) => {
          setDocs(d);
          setM(mm);
          setErro(undefined);
        })
        .catch((e: Error) => setErro(e.message));
    void carregar();
    const t = setInterval(carregar, 5000);
    return () => clearInterval(t);
  }, [filtro, apenasFila]);

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-6">
      {m && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat rotulo="Documentos" valor={String(m.documentos)} />
          <Stat rotulo="Taxa de revisão" valor={`${(m.taxaRevisao * 100).toFixed(0)}%`} />
          <Stat rotulo="Custo médio / doc" valor={usd(m.custoMedioUsd)} />
          <Stat rotulo="Custo total" valor={usd(m.custoTotalUsd)} />
        </div>
      )}

      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">{apenasFila ? 'Fila de revisão' : 'Documentos'}</h1>
        <div className="flex items-center gap-3 text-sm">
          {!apenasFila && (
            <select aria-label="Filtrar por status" value={filtro} onChange={(e) => setFiltro(e.target.value as Status | '')} className="rounded-md border border-slate-300 bg-white px-2 py-1">
              <option value="">todos</option>
              {Object.keys(STATUS_COR).map((s) => <option key={s}>{s}</option>)}
            </select>
          )}
          <a href={api.exportTodosUrl()} className="text-sky-700 hover:underline">exportar prontos (CSV)</a>
        </div>
      </div>

      {erro && <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-800">API indisponível: {erro}</p>}

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-4 py-2 font-medium">Recebido</th>
              <th className="px-4 py-2 font-medium">Emitente</th>
              <th className="px-4 py-2 text-right font-medium">Total</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2 text-right font-medium">Campos a revisar</th>
              <th className="px-4 py-2 text-right font-medium">Custo</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {docs?.map((d) => {
              const low = Object.values(d.confianca).filter((c) => c === 'low').length;
              return (
                <tr key={d.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2 tabular-nums text-slate-600">
                    <Link to={`/revisao/${d.id}`} className="text-sky-700 hover:underline">{new Date(d.criadoEm).toLocaleString('pt-BR')}</Link>
                  </td>
                  <td className="px-4 py-2">{d.dados?.emitente.nome ?? <span className="text-slate-400">—</span>}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{d.dados ? brl(d.dados.total) : '—'}</td>
                  <td className="px-4 py-2">
                    <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${STATUS_COR[d.status]}`}>{d.status}</span>
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">{low || ''}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-slate-600">{usd(d.custoUsd)}</td>
                </tr>
              );
            })}
            {docs?.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  {apenasFila ? 'Nada para revisar. 🎉' : 'Nenhum documento ainda.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
