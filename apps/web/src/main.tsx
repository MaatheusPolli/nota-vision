import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { ListPage } from './pages/ListPage';
import { ReviewPage } from './pages/ReviewPage';
import { UploadPage } from './pages/UploadPage';
import { Link, useRota } from './router';

function App() {
  const rota = useRota();
  const revisao = rota.match(/^\/revisao\/([\w-]+)$/);

  const aba = (to: string, rotulo: string) => (
    <Link to={to} className={`rounded-md px-3 py-1.5 ${rota === to ? 'bg-slate-100 font-medium text-slate-900' : 'text-slate-600 hover:text-slate-900'}`}>
      {rotulo}
    </Link>
  );

  return (
    <>
      <nav className="flex h-14 items-center gap-1 border-b border-slate-200 bg-white px-4 text-sm">
        <span className="mr-4 font-semibold tracking-tight">NotaVision</span>
        {aba('/documentos', 'Documentos')}
        {aba('/fila', 'Fila de revisão')}
        {aba('/enviar', 'Enviar')}
      </nav>
      <main>
        {revisao ? (
          <ReviewPage id={revisao[1]!} />
        ) : rota === '/fila' ? (
          <ListPage apenasFila />
        ) : rota === '/enviar' ? (
          <UploadPage />
        ) : (
          <ListPage />
        )}
      </main>
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
