import { useRef, useState } from 'react';
import { api } from '../api';
import { navegar } from '../router';

const ACEITOS = '.jpg,.jpeg,.png,.heic,.pdf,image/jpeg,image/png,image/heic,application/pdf';
const MAX = 10 * 1024 * 1024;

export function UploadPage() {
  const [estado, setEstado] = useState<'ocioso' | 'enviando'>('ocioso');
  const [erro, setErro] = useState<string>();
  const [sobre, setSobre] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function enviar(f?: File) {
    if (!f) return;
    if (f.size > MAX) return setErro('Arquivo acima de 10 MB.');
    setErro(undefined);
    setEstado('enviando');
    try {
      const d = await api.enviar(f);
      navegar(`/revisao/${d.id}`);
    } catch (e) {
      setErro((e as Error).message);
      setEstado('ocioso');
    }
  }

  return (
    <div className="mx-auto max-w-2xl p-6">
      <h1 className="mb-1 text-lg font-semibold">Enviar documento</h1>
      <p className="mb-5 text-sm text-slate-600">Cupom fiscal, NF-e/DANFE ou recibo — JPG, PNG, HEIC ou PDF até 10 MB.</p>
      <button
        type="button"
        disabled={estado === 'enviando'}
        onClick={() => input.current?.click()}
        onDragOver={(e) => (e.preventDefault(), setSobre(true))}
        onDragLeave={() => setSobre(false)}
        onDrop={(e) => {
          e.preventDefault();
          setSobre(false);
          void enviar(e.dataTransfer.files[0]);
        }}
        className={`grid h-64 w-full place-items-center rounded-xl border-2 border-dashed text-sm transition ${
          sobre ? 'border-sky-500 bg-sky-50' : 'border-slate-300 bg-white hover:border-slate-400'
        }`}
      >
        {estado === 'enviando' ? (
          <span className="text-slate-600">Processando… pré-processamento, extração e validação (até ~12 s)</span>
        ) : (
          <span className="text-slate-600">
            Arraste o arquivo aqui ou <span className="font-medium text-sky-700">clique para escolher</span>
          </span>
        )}
      </button>
      <input ref={input} type="file" accept={ACEITOS} hidden onChange={(e) => void enviar(e.target.files?.[0])} />
      {erro && <p className="mt-3 rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-800">{erro}</p>}
    </div>
  );
}
