import { useEffect, useState, type ReactNode } from 'react';
import { brl, type Confidence, type Documento, type Item } from '../api';
import { bordaConfianca, ConfidenceBadge } from './ConfidenceBadge';

type Conf = Record<string, Confidence>;

/** Aceita "1.234,56", "1234.56" e "1234,56". */
export function parseDecimal(s: string): number | undefined {
  const t = s.trim().replace(/\s/g, '');
  if (!t) return undefined;
  const norm = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  const n = Number(norm);
  return Number.isFinite(n) ? n : undefined;
}

const fmt = (n: number) => String(n).replace('.', ',');

function NumberInput({ valor, onChange, id, className }: { valor: number; onChange: (n: number) => void; id: string; className: string }) {
  const [texto, setTexto] = useState(fmt(valor));
  useEffect(() => {
    if (parseDecimal(texto) !== valor) setTexto(fmt(valor));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);
  const invalido = parseDecimal(texto) === undefined;
  return (
    <input
      id={id}
      inputMode="decimal"
      value={texto}
      onChange={(e) => {
        setTexto(e.target.value);
        const n = parseDecimal(e.target.value);
        if (n !== undefined) onChange(n);
      }}
      className={`${className} text-right tabular-nums ${invalido ? 'border-rose-500 ring-1 ring-rose-500' : ''}`}
    />
  );
}

const inputBase = 'w-full rounded-md border px-2 py-1 text-sm outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500';
export const campoId = (campo: string) => `campo-${campo.replace(/[^\w]/g, '_')}`;

function Campo({ rotulo, campo, conf, children }: { rotulo: string; campo: string; conf: Conf; children: ReactNode }) {
  return (
    <label className="block" htmlFor={campoId(campo)}>
      <span className="mb-1 flex items-center justify-between text-xs font-medium text-slate-600">
        {rotulo} <ConfidenceBadge nivel={conf[campo]} />
      </span>
      {children}
    </label>
  );
}

const centavos = (v: number) => Math.round(v * 100);

export function FieldForm({ doc, conf, onChange }: { doc: Documento; conf: Conf; onChange: (d: Documento) => void }) {
  const set = <K extends keyof Documento>(k: K, v: Documento[K]) => onChange({ ...doc, [k]: v });
  const setItem = (i: number, patch: Partial<Item>) => {
    const itens = doc.itens.map((it, k) => (k === i ? { ...it, ...patch } : it));
    onChange({ ...doc, itens });
  };
  const cls = (campo: string) => `${inputBase} ${bordaConfianca(conf[campo])}`;

  // Conferência ao vivo: o revisor vê a conta fechar enquanto corrige.
  const soma = doc.itens.reduce((a, it) => a + centavos(it.valorTotal), 0);
  const somaOk = !doc.itens.length || Math.abs(soma - centavos(doc.subtotal)) <= 1;
  const totalOk = Math.abs(centavos(doc.subtotal) - centavos(doc.desconto) - centavos(doc.total)) <= 1;

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-2 gap-3">
        <Campo rotulo="Tipo" campo="tipo" conf={conf}>
          <select id={campoId('tipo')} value={doc.tipo} onChange={(e) => set('tipo', e.target.value as Documento['tipo'])} className={cls('tipo')}>
            <option value="cupom">Cupom / NFC-e</option>
            <option value="nfe">NF-e / DANFE</option>
            <option value="recibo">Recibo</option>
            <option value="desconhecido">Desconhecido</option>
          </select>
        </Campo>
        <Campo rotulo="Emissão (ISO)" campo="emissao" conf={conf}>
          <input id={campoId('emissao')} value={doc.emissao} onChange={(e) => set('emissao', e.target.value)} className={`${cls('emissao')} font-mono`} />
        </Campo>
        <Campo rotulo="Emitente" campo="emitente.nome" conf={conf}>
          <input id={campoId('emitente.nome')} value={doc.emitente.nome} onChange={(e) => set('emitente', { ...doc.emitente, nome: e.target.value })} className={cls('emitente.nome')} />
        </Campo>
        <Campo rotulo="CNPJ" campo="emitente.cnpj" conf={conf}>
          <input
            id={campoId('emitente.cnpj')}
            value={doc.emitente.cnpj ?? ''}
            onChange={(e) => set('emitente', { ...doc.emitente, cnpj: e.target.value || undefined })}
            className={`${cls('emitente.cnpj')} font-mono`}
          />
        </Campo>
        <Campo rotulo="Forma de pagamento" campo="formaPagamento" conf={conf}>
          <input id={campoId('formaPagamento')} value={doc.formaPagamento ?? ''} onChange={(e) => set('formaPagamento', e.target.value || undefined)} className={cls('formaPagamento')} />
        </Campo>
        <Campo rotulo="Chave de acesso" campo="chaveAcesso" conf={conf}>
          <input
            id={campoId('chaveAcesso')}
            value={doc.chaveAcesso ?? ''}
            onChange={(e) => set('chaveAcesso', e.target.value.replace(/\D/g, '') || undefined)}
            className={`${cls('chaveAcesso')} font-mono text-xs`}
            maxLength={44}
          />
        </Campo>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-semibold">Itens ({doc.itens.length})</h3>
          <button
            type="button"
            onClick={() => set('itens', [...doc.itens, { descricao: '', quantidade: 1, valorUnitario: 0, valorTotal: 0 }])}
            className="rounded-md px-2 py-1 text-xs font-medium text-sky-700 hover:bg-sky-50"
          >
            + item
          </button>
        </div>
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-slate-500">
            <tr>
              <th className="pb-1 font-medium">Descrição</th>
              <th className="w-20 pb-1 text-right font-medium">Qtd</th>
              <th className="w-24 pb-1 text-right font-medium">Unitário</th>
              <th className="w-24 pb-1 text-right font-medium">Total</th>
              <th className="w-6" />
            </tr>
          </thead>
          <tbody>
            {doc.itens.map((it, i) => {
              const p = `itens[${i}]`;
              const conta = Math.abs(Math.round(it.quantidade * it.valorUnitario * 100) - centavos(it.valorTotal)) <= 1;
              return (
                <tr key={i} className="align-top">
                  <td className="py-0.5 pr-1">
                    <input id={campoId(`${p}.descricao`)} value={it.descricao} onChange={(e) => setItem(i, { descricao: e.target.value })} className={cls(`${p}.descricao`)} />
                  </td>
                  <td className="py-0.5 pr-1">
                    <NumberInput id={campoId(`${p}.quantidade`)} valor={it.quantidade} onChange={(n) => setItem(i, { quantidade: n })} className={cls(`${p}.quantidade`)} />
                  </td>
                  <td className="py-0.5 pr-1">
                    <NumberInput id={campoId(`${p}.valorUnitario`)} valor={it.valorUnitario} onChange={(n) => setItem(i, { valorUnitario: n })} className={cls(`${p}.valorUnitario`)} />
                  </td>
                  <td className="py-0.5 pr-1">
                    <NumberInput id={campoId(`${p}.valorTotal`)} valor={it.valorTotal} onChange={(n) => setItem(i, { valorTotal: n })} className={`${cls(`${p}.valorTotal`)} ${conta ? '' : '!border-rose-500'}`} />
                  </td>
                  <td className="py-0.5">
                    <button type="button" aria-label={`Remover item ${i + 1}`} onClick={() => set('itens', doc.itens.filter((_, k) => k !== i))} className="px-1 text-slate-400 hover:text-rose-600">
                      ×
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="grid grid-cols-3 gap-3">
        <Campo rotulo="Subtotal" campo="subtotal" conf={conf}>
          <NumberInput id={campoId('subtotal')} valor={doc.subtotal} onChange={(n) => set('subtotal', n)} className={cls('subtotal')} />
        </Campo>
        <Campo rotulo="Desconto" campo="desconto" conf={conf}>
          <NumberInput id={campoId('desconto')} valor={doc.desconto} onChange={(n) => set('desconto', n)} className={cls('desconto')} />
        </Campo>
        <Campo rotulo="Total" campo="total" conf={conf}>
          <NumberInput id={campoId('total')} valor={doc.total} onChange={(n) => set('total', n)} className={cls('total')} />
        </Campo>
      </section>

      <section className="space-y-1 rounded-md bg-slate-100 px-3 py-2 text-xs tabular-nums">
        <p className={somaOk ? 'text-emerald-700' : 'text-rose-700'}>
          {somaOk ? '✓' : '✕'} Σ itens {brl(soma / 100)} {somaOk ? '=' : '≠'} subtotal {brl(doc.subtotal)}
        </p>
        <p className={totalOk ? 'text-emerald-700' : 'text-rose-700'}>
          {totalOk ? '✓' : '✕'} subtotal − desconto = {brl((centavos(doc.subtotal) - centavos(doc.desconto)) / 100)} {totalOk ? '=' : '≠'} total {brl(doc.total)}
        </p>
      </section>
    </div>
  );
}
