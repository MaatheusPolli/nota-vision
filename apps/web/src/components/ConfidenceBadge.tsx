import type { Confidence } from '../api';

const ESTILO: Record<Confidence, string> = {
  high: 'bg-emerald-100 text-emerald-800 ring-emerald-600/20',
  medium: 'bg-amber-100 text-amber-800 ring-amber-600/20',
  low: 'bg-rose-100 text-rose-800 ring-rose-600/30',
};
const ROTULO: Record<Confidence, string> = { high: 'validado', medium: 'não verificado', low: 'revisar' };
const DICA: Record<Confidence, string> = {
  high: 'Conferido por regra determinística (soma, DV, data)',
  medium: 'Nenhuma regra verifica este campo, ou há um alerta leve',
  low: 'Falhou em uma regra de consistência ou o modelo declarou incerteza',
};

export function ConfidenceBadge({ nivel }: { nivel?: Confidence }) {
  if (!nivel) return null;
  return (
    <span
      title={DICA[nivel]}
      className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset ${ESTILO[nivel]}`}
    >
      {ROTULO[nivel]}
    </span>
  );
}

export const bordaConfianca = (nivel?: Confidence) =>
  nivel === 'low' ? 'border-rose-400 bg-rose-50' : nivel === 'medium' ? 'border-slate-300' : 'border-slate-200';
