import { ArrowLeft, ExternalLink, Mail, Plus, X } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  buildEditorMailto,
  formatApc,
  formatDateId,
  formatFrequency,
  formatMonths,
  isSafeHttpUrl,
  normalizeUrl,
} from '../lib/journalUtils';
import { MAX_COMPARE_ITEMS, UNVERIFIED_LABEL, type JournalRecord } from '../types/journal';
import { AccreditationWarning, SampleLabel, SintaBadge } from './SintaBadge';

interface CompareViewProps {
  journals: JournalRecord[];
  onRemove: (id: string) => void;
  onClearAll: () => void;
  onSelectDetail: (id: string) => void;
  onBrowseCatalog: () => void;
}

export function CompareView({
  journals,
  onRemove,
  onClearAll,
  onSelectDetail,
  onBrowseCatalog,
}: CompareViewProps) {
  if (journals.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <h2 className="text-lg font-semibold text-[#0f2942] mb-2">
          Belum Ada Jurnal untuk Dibandingkan
        </h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto mb-6">
          Pilih hingga {MAX_COMPARE_ITEMS} jurnal dari katalog menggunakan tombol bandingkan untuk melihat perbandingan berdampingan.
        </p>
        <button
          type="button"
          onClick={onBrowseCatalog}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#13315c] hover:bg-[#0f2942] rounded-lg transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Pilih dari Katalog
        </button>
      </div>
    );
  }

  const rows: Array<{
    label: string;
    render: (j: JournalRecord) => ReactNode;
  }> = [
    {
      label: 'Jenis Jurnal',
      render: (j) => <span className="text-sm text-[#0f2942]">{j.type}</span>,
    },
    {
      label: 'Bidang Keilmuan',
      render: (j) => <span className="text-sm text-[#0f2942]">{j.field}</span>,
    },
    {
      label: 'Penerbit',
      render: (j) =>
        j.publisher ? (
          <span className="text-sm text-[#0f2942]">{j.publisher}</span>
        ) : (
          <span className="text-xs text-slate-500">{UNVERIFIED_LABEL}</span>
        ),
    },
    {
      label: 'e-ISSN',
      render: (j) =>
        j.eIssn ? (
          <span className="font-mono text-sm tabular-nums text-[#0f2942]">{j.eIssn}</span>
        ) : (
          <span className="text-xs text-slate-500">{UNVERIFIED_LABEL}</span>
        ),
    },
    {
      label: 'Peringkat SINTA',
      render: (j) => <SintaBadge rank={j.sintaRank} size="md" />,
    },
    {
      label: 'Masa Berlaku Akreditasi',
      render: (j) => <AccreditationWarning validUntil={j.accreditationValidUntil} />,
    },
    {
      label: 'Frekuensi Terbit',
      render: (j) => (
        <span
          className={`text-sm tabular-nums ${
            j.publicationFrequencyPerYear ? 'text-[#0f2942]' : 'text-slate-500 text-xs'
          }`}
        >
          {formatFrequency(j.publicationFrequencyPerYear)}
        </span>
      ),
    },
    {
      label: 'Bulan Terbit',
      render: (j) => (
        <span
          className={`text-sm ${
            (j.publicationMonths?.length ?? 0) > 0 ? 'text-[#0f2942]' : 'text-slate-500 text-xs'
          }`}
        >
          {formatMonths(j.publicationMonths, 'long')}
        </span>
      ),
    },
    {
      label: 'Biaya Publikasi (APC)',
      render: (j) => {
        const apc = formatApc(j.apcAmount, j.apcCurrency);
        return (
          <div className="space-y-1">
            <p
              className={`text-sm font-semibold tabular-nums ${
                apc.isUnverified
                  ? 'text-slate-500 font-normal text-xs'
                  : apc.isFree
                    ? 'text-emerald-700'
                    : 'text-[#0f2942]'
              }`}
            >
              {apc.primary}
            </p>
            {j.apcNote && <p className="text-xs text-slate-500">{j.apcNote}</p>}
          </div>
        );
      },
    },
    {
      label: 'Nama Editor',
      render: (j) =>
        j.editorName ? (
          <span className="text-sm text-[#0f2942]">{j.editorName}</span>
        ) : (
          <span className="text-xs text-slate-500">{UNVERIFIED_LABEL}</span>
        ),
    },
    {
      label: 'Email Editor',
      render: (j) => {
        const mailto = buildEditorMailto(j);
        if (!j.editorEmail) {
          return <span className="text-xs text-slate-500">{UNVERIFIED_LABEL}</span>;
        }
        return (
          <div className="space-y-2">
            <p className="font-mono text-xs text-[#0f2942] break-all">{j.editorEmail}</p>
            {mailto && (
              <a
                href={mailto}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#0f2942] bg-[#f0f5fa] hover:bg-[#e6eef6] border border-[#bdd0e4] rounded-md transition-colors whitespace-nowrap"
              >
                <Mail className="w-3.5 h-3.5" />
                Email Editor
              </a>
            )}
          </div>
        );
      },
    },
    {
      label: 'Telepon / WhatsApp',
      render: (j) =>
        j.editorPhone ? (
          <span className="font-mono text-xs tabular-nums text-[#0f2942]">{j.editorPhone}</span>
        ) : (
          <span className="text-xs text-slate-500">{UNVERIFIED_LABEL}</span>
        ),
    },
    {
      label: 'Website Jurnal',
      render: (j) => {
        const safeUrl = normalizeUrl(j.websiteUrl);
        return isSafeHttpUrl(safeUrl) ? (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#13315c] hover:text-[#0f2942] hover:underline whitespace-nowrap"
          >
            Buka Website
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        ) : (
          <span className="text-xs text-slate-500">{UNVERIFIED_LABEL}</span>
        );
      },
    },
    {
      label: 'Profil SINTA',
      render: (j) => {
        const safeUrl = normalizeUrl(j.sintaUrl);
        return isSafeHttpUrl(safeUrl) ? (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#13315c] hover:text-[#0f2942] hover:underline whitespace-nowrap"
          >
            Lihat SINTA
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        ) : (
          <span className="text-xs text-slate-500">{UNVERIFIED_LABEL}</span>
        );
      },
    },
    {
      label: 'Template Naskah',
      render: (j) => {
        const safeUrl = normalizeUrl(j.templateUrl);
        return isSafeHttpUrl(safeUrl) ? (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#13315c] hover:text-[#0f2942] hover:underline whitespace-nowrap"
          >
            Unduh Template
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        ) : (
          <span className="text-xs text-slate-500">{UNVERIFIED_LABEL}</span>
        );
      },
    },
    {
      label: 'Terakhir Diverifikasi',
      render: (j) => (
        <span
          className={`text-xs tabular-nums ${
            j.lastVerifiedAt ? 'text-[#0f2942]' : 'text-slate-500'
          }`}
        >
          {formatDateId(j.lastVerifiedAt)}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0f2942]">
            Bandingkan Jurnal ({journals.length}/{MAX_COMPARE_ITEMS})
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Perbandingan berdampingan atribut utama, akreditasi, APC, dan kontak resmi editor.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBrowseCatalog}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#1e3a5f] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            Kembali
          </button>
          <button
            type="button"
            onClick={onClearAll}
            className="px-3.5 py-2 text-sm font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            Kosongkan
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-[#f4f7fa]">
                <th className="w-48 p-4 align-top text-xs font-semibold text-slate-600 border-r border-slate-200">
                  Atribut
                </th>
                {journals.map((j) => (
                  <th
                    key={j.id}
                    className="p-4 align-top border-r last:border-r-0 border-slate-200 min-w-[220px]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1.5">
                        {j.isSample && <SampleLabel />}
                        <button
                          type="button"
                          onClick={() => onSelectDetail(j.id)}
                          className="block text-left text-sm font-semibold text-[#0f2942] hover:text-[#1b4379] leading-snug cursor-pointer"
                        >
                          {j.name}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemove(j.id)}
                        title="Hapus dari perbandingan"
                        aria-label={`Hapus ${j.name} dari perbandingan`}
                        className="p-1 text-slate-400 hover:text-red-700 rounded hover:bg-red-50 transition-colors shrink-0 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr key={row.label} className="hover:bg-[#f8fafc] transition-colors">
                  <td className="p-4 align-top text-xs font-medium text-slate-600 bg-[#f4f7fa] border-r border-slate-200">
                    {row.label}
                  </td>
                  {journals.map((j) => (
                    <td
                      key={`${row.label}-${j.id}`}
                      className="p-4 align-top border-r last:border-r-0 border-slate-200"
                    >
                      {row.render(j)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
