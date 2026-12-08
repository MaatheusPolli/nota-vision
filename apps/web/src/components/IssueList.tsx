import type { Issue } from '../api';

export function IssueList({ issues, incertos, onFoco }: { issues: Issue[]; incertos: string[]; onFoco?: (campo: string) => void }) {
  if (!issues.length && !incertos.length) {
    return <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Todas as regras de consistência passaram.</p>;
  }
  return (
    <ul className="space-y-1.5">
      {issues.map((i, k) => (
        <li
          key={k}
          className={`flex gap-2 rounded-md px-3 py-2 text-sm ${i.severity === 'error' ? 'bg-rose-50 text-rose-900' : 'bg-amber-50 text-amber-900'}`}
        >
          <span aria-hidden>{i.severity === 'error' ? '✕' : '!'}</span>
          <span className="flex-1">
            <button type="button" onClick={() => onFoco?.(i.field)} className="font-mono text-xs underline decoration-dotted">
              {i.field}
            </button>{' '}
            — {i.message}
          </span>
        </li>
      ))}
      {incertos.map((c) => (
        <li key={c} className="flex gap-2 rounded-md bg-violet-50 px-3 py-2 text-sm text-violet-900">
          <span aria-hidden>?</span>
          <span className="flex-1">
            <button type="button" onClick={() => onFoco?.(c)} className="font-mono text-xs underline decoration-dotted">
              {c}
            </button>{' '}
            — o modelo declarou que não conseguiu ler com segurança
          </span>
        </li>
      ))}
    </ul>
  );
}
