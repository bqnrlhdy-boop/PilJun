import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

function renderFatalError(container: HTMLElement, title: string, detail: string) {
  const wrapper = document.createElement('div');
  wrapper.style.cssText =
    'min-height:100vh;background:#f8fafc;display:flex;align-items:center;justify-content:center;padding:24px;font-family:Plus Jakarta Sans,system-ui,sans-serif;color:#0f2942;';

  const card = document.createElement('div');
  card.style.cssText =
    'max-width:560px;width:100%;background:#ffffff;border:1px solid #cbd5e1;border-radius:12px;padding:24px;';

  const heading = document.createElement('h1');
  heading.textContent = title;
  heading.style.cssText = 'font-size:18px;font-weight:700;margin:0 0 8px 0;color:#0f2942;';

  const msg = document.createElement('pre');
  msg.textContent = detail;
  msg.style.cssText =
    'font-size:12px;background:#fef2f2;border:1px solid #fecaca;color:#7f1d1d;padding:12px;border-radius:8px;white-space:pre-wrap;word-break:break-word;margin:12px 0;';

  const btn = document.createElement('button');
  btn.textContent = 'Muat Ulang Halaman';
  btn.style.cssText =
    'background:#13315c;color:#fff;border:none;border-radius:8px;padding:10px 16px;font-size:14px;font-weight:600;cursor:pointer;';
  btn.onclick = () => window.location.reload();

  card.appendChild(heading);
  card.appendChild(msg);
  card.appendChild(btn);
  wrapper.appendChild(card);
  container.replaceChildren(wrapper);
}

const rootEl = document.getElementById('root');

if (rootEl) {
  try {
    createRoot(rootEl).render(
      <ErrorBoundary>
        <App />
      </ErrorBoundary>,
    );
  } catch (error) {
    const detail = error instanceof Error ? `${error.message}\n${error.stack || ''}` : String(error);
    renderFatalError(rootEl, 'Gagal Memuat Aplikasi Pilih Jurnal Kesehatan', detail);
  }
}
