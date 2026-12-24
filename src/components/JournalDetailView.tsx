import {
  AlertTriangle,
  ArrowLeft,
  Bookmark,
  Check,
  Clock,
  Copy,
  ExternalLink,
  GitCompareArrows,
  Mail,
  Phone,
} from 'lucide-react';
import { useState } from 'react';
import {
  buildEditorMailto,
  formatApc,
  formatDateId,
  formatFrequency,
  formatMonths,
  getAccreditationInfo,
  isSafeHttpUrl,
  normalizeUrl,
} from '../lib/journalUtils';
import { UNVERIFIED_LABEL, type JournalRecord } from '../types/journal';
import { SampleLabel, SintaBadge } from './SintaBadge';

interface JournalDetailViewProps {
  journal: JournalRecord;
  isFavorite: boolean;
  isCompared: boolean;
  compareFull: boolean;
  onBack: () => void;
  onToggleFavorite: (id: string) => void;
  onToggleCompare: (id: string) => void;
}

export function JournalDetailView({
  journal,
  isFavorite,
  isCompared,
  compareFull,
  onBack,
  onToggleFavorite,
  onToggleCompare,
}: JournalDetailViewProps) {
  const [copiedEmail, setCopiedEmail] = useState(false);

  const accInfo = getAccreditationInfo(journal.accreditationValidUntil);
  const apc = formatApc(journal.apcAmount, journal.apcCurrency);
  const mailtoUrl = buildEditorMailto(journal);

  const handleCopyEmail = async () => {
    if (!journal.editorEmail) return;
    try {
      await navigator.clipboard.writeText(journal.editorEmail);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      // Clipboard fallback silent
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#1e3a5f] hover:text-[#0f2942] transition-colors cursor-pointer min-h-[40px]"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Katalog
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleFavorite(journal.id)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap min-h-[40px] ${
              isFavorite
                ? 'bg-[#e6eef6] text-[#0f2942] border-[#9db5ce]'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Bookmark className={`w-4 h-4 ${isFavorite ? 'fill-[#13315c] text-[#13315c]' : ''}`} />
            {isFavorite ? 'Tersimpan di Favorit' : 'Simpan Favorit'}
          </button>

          <button
            type="button"
            onClick={() => onToggleCompare(journal.id)}
            disabled={!isCompared && compareFull}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap min-h-[40px] ${
              isCompared
                ? 'bg-[#13315c] text-white border-[#13315c] cursor-pointer'
                : compareFull
                  ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 cursor-pointer'
            }`}
          >
            <GitCompareArrows className="w-4 h-4" />
            {isCompared ? 'Dipilih untuk Bandingkan' : 'Tambah ke Bandingkan'}
          </button>
        </div>
      </div>

      {/* Warning banners for sample data & accreditation expiry */}
      {journal.isSample && (
        <div className="flex items-start gap-3 p-4 rounded-xl border border-amber-200 bg-amber-50/70 text-amber-950 text-sm">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Data Contoh (Ilustrasi)</p>
            <p className="text-amber-900/90 mt-0.5">
              Rekaman ini bukan jurnal nyata dan hanya digunakan untuk memperagakan tampilan katalog.
            </p>
          </div>
        </div>
      )}

      {accInfo.status === 'expired' && (
        <div className="flex items-start gap-3 p-4 rounded-xl border border-red-200 bg-red-50 text-red-950 text-sm">
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Peringatan: Akreditasi Sudah Berakhir</p>
            <p className="text-red-900 mt-0.5">
              Masa berlaku akreditasi tercatat berakhir pada{' '}
              <span className="font-medium tabular-nums">
                {formatDateId(journal.accreditationValidUntil)}
              </span>
              . Periksa kembali status terbaru melalui laman resmi SINTA sebelum mengirim naskah.
            </p>
          </div>
        </div>
      )}

      {accInfo.status === 'expiring_soon' && (
        <div className="flex items-start gap-3 p-4 rounded-xl border border-amber-200 bg-amber-50 text-amber-950 text-sm">
          <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Peringatan: Akreditasi Akan Berakhir dalam 6 Bulan</p>
            <p className="text-amber-900 mt-0.5">
              Masa berlaku akreditasi akan berakhir dalam{' '}
              <span className="font-medium tabular-nums">{accInfo.daysRemaining} hari</span> (
              {formatDateId(journal.accreditationValidUntil)}). Konfirmasikan status reakreditasi dengan pengelola jurnal.
            </p>
          </div>
        </div>
      )}

      {/* Main Detail Sheet */}
      <article className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-6 sm:p-8 border-b border-slate-200">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <SintaBadge rank={journal.sintaRank} size="md" />
            {journal.isSample && <SampleLabel />}
          </div>

          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0f2942] leading-snug">
            {journal.name}
          </h1>

          <p className="mt-2 text-sm text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{journal.type}</span>
            <span aria-hidden="true">·</span>
            <span>{journal.field}</span>
            <span aria-hidden="true">·</span>
            <span>{journal.publisher || UNVERIFIED_LABEL}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              e-ISSN: {journal.eIssn || UNVERIFIED_LABEL}
            </span>
          </p>
        </div>

        {/* Key Metadata Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200 bg-[#f4f7fa]">
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500 mb-1">Biaya Publikasi (APC)</p>
            <p
              className={`text-lg font-semibold tabular-nums ${
                apc.isUnverified ? 'text-slate-500' : apc.isFree ? 'text-emerald-700' : 'text-[#0f2942]'
              }`}
            >
              {apc.primary}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {journal.apcNote || (apc.isUnverified ? 'Belum ada data APC terverifikasi' : 'Tidak ada keterangan tambahan')}
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500 mb-1">Masa Berlaku Akreditasi</p>
            <p
              className={`text-sm font-semibold tabular-nums ${
                accInfo.status === 'expired'
                  ? 'text-red-700'
                  : accInfo.status === 'expiring_soon'
                    ? 'text-amber-800'
                    : accInfo.status === 'unverified'
                      ? 'text-slate-500'
                      : 'text-[#0f2942]'
              }`}
            >
              {journal.accreditationValidUntil
                ? formatDateId(journal.accreditationValidUntil)
                : UNVERIFIED_LABEL}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {accInfo.status === 'expired'
                ? 'Sudah berakhir'
                : accInfo.status === 'expiring_soon'
                  ? `Tersisa ${accInfo.daysRemaining} hari`
                  : accInfo.status === 'active'
                    ? 'Aktif'
                    : 'Status masa berlaku belum diisi'}
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500 mb-1">Periode Publikasi</p>
            <p className="text-sm font-semibold text-[#0f2942] tabular-nums">
              {formatFrequency(journal.publicationFrequencyPerYear)}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {formatMonths(journal.publicationMonths, 'long')}
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500 mb-1">Terakhir Diverifikasi</p>
            <p className="text-sm font-semibold text-[#0f2942] tabular-nums">
              {formatDateId(journal.lastVerifiedAt)}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {journal.lastVerifiedAt ? 'Tanggal pencatatan verifikasi' : 'Belum pernah diverifikasi'}
            </p>
          </div>
        </div>

        {/* Contact & Links */}
        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <section className="p-6 sm:p-8 space-y-5">
            <h2 className="text-base font-semibold text-[#0f2942]">Kontak Editor Resmi</h2>

            <dl className="space-y-4 text-sm">
              <div>
                <dt className="text-xs font-medium text-slate-500">Nama Editor / Redaksi</dt>
                <dd className="mt-1 text-[#0f2942] font-medium">
                  {journal.editorName || (
                    <span className="text-slate-500 font-normal">{UNVERIFIED_LABEL}</span>
                  )}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-medium text-slate-500">Email Redaksi</dt>
                <dd className="mt-1 flex flex-wrap items-center gap-2">
                  {journal.editorEmail ? (
                    <>
                      <span className="font-mono text-[#0f2942] break-all">
                        {journal.editorEmail}
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyEmail}
                        className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-[#1e3a5f] hover:text-[#0f2942] border border-slate-300 hover:bg-slate-50 rounded-md bg-white cursor-pointer"
                      >
                        {copiedEmail ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-700" />
                            Disalin
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            Salin
                          </>
                        )}
                      </button>
                    </>
                  ) : (
                    <span className="text-slate-500">{UNVERIFIED_LABEL}</span>
                  )}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-medium text-slate-500">Telepon / WhatsApp Resmi</dt>
                <dd className="mt-1 flex items-center gap-2">
                  {journal.editorPhone ? (
                    <>
                      <Phone className="w-4 h-4 text-[#13315c] shrink-0" />
                      <span className="font-mono text-[#0f2942] tabular-nums">
                        {journal.editorPhone}
                      </span>
                    </>
                  ) : (
                    <span className="text-slate-500">{UNVERIFIED_LABEL}</span>
                  )}
                </dd>
              </div>
            </dl>

            <div className="pt-2">
              {mailtoUrl ? (
                <a
                  href={mailtoUrl}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#13315c] hover:bg-[#0f2942] rounded-lg transition-colors min-h-[44px]"
                >
                  <Mail className="w-4 h-4" />
                  Kirim Email ke Editor
                </a>
              ) : (
                <div className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-500 bg-slate-50 border border-slate-200 rounded-lg">
                  <Mail className="w-4 h-4" />
                  Email editor belum diverifikasi
                </div>
              )}
              {mailtoUrl && (
                <p className="mt-2 text-xs text-slate-500">
                  Subjek dan isi awal pesan berbahasa Indonesia akan terisi otomatis di aplikasi email Anda.
                </p>
              )}
            </div>
          </section>

          <section className="p-6 sm:p-8 space-y-5">
            <h2 className="text-base font-semibold text-[#0f2942]">Tautan Resmi</h2>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
              {[
                { label: 'Website Jurnal', url: journal.websiteUrl },
                { label: 'Profil SINTA', url: journal.sintaUrl },
                { label: 'Template Naskah', url: journal.templateUrl },
              ].map((item) => {
                const safeUrl = normalizeUrl(item.url);
                const validUrl = isSafeHttpUrl(safeUrl) ? safeUrl : null;
                return (
                  <div
                    key={item.label}
                    className="flex items-center justify-between gap-4 px-4 py-3.5 bg-white hover:bg-[#f8fafc] transition-colors"
                  >
                    <span className="text-sm font-medium text-[#0f2942]">{item.label}</span>
                    {validUrl ? (
                      <a
                        href={validUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#13315c] hover:text-[#0f2942] hover:underline whitespace-nowrap"
                      >
                        Buka Tautan
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    ) : (
                      <span className="text-xs text-slate-500 whitespace-nowrap">
                        {UNVERIFIED_LABEL}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </article>
    </div>
  );
}
