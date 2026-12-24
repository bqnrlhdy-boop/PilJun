import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
  stack: string;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '', stack: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Terjadi kesalahan render yang tidak terduga.',
      stack: error?.stack || '',
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, errorInfo);
  }

  handleResetLocalAndReload = () => {
    try {
      localStorage.removeItem('pjk_favorites_v1');
    } catch {
      // Ignore storage errors inside restricted iframe
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#f8fafc] flex items-center justify-center p-6">
          <div className="max-w-xl w-full bg-white border border-slate-200 rounded-xl p-8 space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-red-50 text-red-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-lg font-semibold text-[#0f2942]">
                  Terjadi Gangguan Saat Menampilkan Halaman
                </h1>
                <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                  Aplikasi mengalami error render. Detail error ditampilkan di bawah agar mudah diperiksa.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs font-mono text-red-900 break-words whitespace-pre-wrap">
              {this.state.message}
            </div>

            {this.state.stack && (
              <details className="text-xs text-slate-600">
                <summary className="cursor-pointer font-medium hover:text-[#0f2942]">
                  Lihat detail teknis
                </summary>
                <pre className="mt-2 p-3 rounded-lg bg-slate-50 border border-slate-200 overflow-x-auto max-h-48 text-[11px] leading-relaxed">
                  {this.state.stack}
                </pre>
              </details>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#13315c] hover:bg-[#0f2942] rounded-lg transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Muat Ulang Halaman
              </button>
              <button
                type="button"
                onClick={this.handleResetLocalAndReload}
                className="px-4 py-2.5 text-sm font-medium text-[#1e3a5f] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                Bersihkan Data Lokal &amp; Muat Ulang
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
