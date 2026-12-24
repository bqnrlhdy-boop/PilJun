import { ArrowLeft, ExternalLink, Mail, Plus, X } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  buildEditorMailto,
  formatApc,
  formatDateId,
  formatFrequency,
  formatMonths,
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
      <div className="bg-white border border-[#d7e3e3] rounded-xl p-10 text-center">
        <h2 className="text-lg font-semibold text-[#0f2a2e] mb-2">
          Belum Ada Jurnal untuk Dibandingkan
        </h2>
        <p className="text-sm text-[#4b6367] max-w-md mx-auto mb-6">
          Pilih hingga {MAX_COMPARE_ITEMS} jurnal dari katalog menggunakan tombol bandingkan untuk melihat perbandingan berdampingan.
        </p>
        <button
          type="button"
          onClick={onBrowseCatalog}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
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
      render: (j) => <span className="text-sm text-[#0f2a2e]">{j.type}</span>,
    },
    {
      label: 'Bidang Keilmuan',
      render: (j) => <span className="text-sm text-[#0f2a2e]">{j.field}</span>,
    },
    {
      label: 'Penerbit',
      render: (j) =>
        j.publisher ? (
          <span className="text-sm text-[#0f2a2e]">{j.publisher}</span>
        ) : (
          <span className="text-xs text-[#647b7f]">{UNVERIFIED_LABEL}</span>
        ),
    },
    {
      label: 'e-ISSN',
      render: (j) =>
        j.eIssn ? (
          <span className="font-mono text-sm tabular-nums text-[#0f2a2e]">{j.eIssn}</span>
        ) : (
          <span className="text-xs text-[#647b7f]">{UNVERIFIED_LABEL}</span>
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
            j.publicationFrequencyPerYear ? 'text-[#0f2a2e]' : 'text-[#647b7f] text-xs'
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
            (j.publicationMonths?.length ?? 0) > 0 ? 'text-[#0f2a2e]' : 'text-[#647b7f] text-xs'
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
                  ? 'text-[#647b7f] font-normal text-xs'
                  : apc.isFree
                    ? 'text-teal-700'
                    : 'text-[#0f2a2e]'
              }`}
            >
              {apc.primary}
            </p>
            {j.apcNote && <p className="text-xs text-[#5c7276]">{j.apcNote}</p>}
          </div>
        );
      },
    },
    {
      label: 'Nama Editor',
      render: (j) =>
        j.editorName ? (
          <span className="text-sm text-[#0f2a2e]">{j.editorName}</span>
        ) : (
          <span className="text-xs text-[#647b7f]">{UNVERIFIED_LABEL}</span>
        ),
    },
    {
      label: 'Email Editor',
      render: (j) => {
        const mailto = buildEditorMailto(j);
        if (!j.editorEmail) {
          return <span className="text-xs text-[#647b7f]">{UNVERIFIED_LABEL}</span>;
        }
        return (
          <div className="space-y-2">
            <p className="font-mono text-xs text-[#0f2a2e] break-all">{j.editorEmail}</p>
            {mailto && (
              <a
                href={mailto}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md transition-colors whitespace-nowrap"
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
          <span className="font-mono text-xs tabular-nums text-[#0f2a2e]">{j.editorPhone}</span>
        ) : (
          <span className="text-xs text-[#647b7f]">{UNVERIFIED_LABEL}</span>
        ),
    },
    {
      label: 'Website Jurnal',
      render: (j) =>
        j.websiteUrl ? (
          <a
            href={j.websiteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline whitespace-nowrap"
          >
            Buka Website
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        ) : (
          <span className="text-xs text-[#647b7f]">{UNVERIFIED_LABEL}</span>
        ),
    },
    {
      label: 'Profil SINTA',
      render: (j) =>
        j.sintaUrl ? (
          <a
            href={j.sintaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline whitespace-nowrap"
          >
            Lihat SINTA
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        ) : (
          <span className="text-xs text-[#647b7f]">{UNVERIFIED_LABEL}</span>
        ),
    },
    {
      label: 'Template Naskah',
      render: (j) =>
        j.templateUrl ? (
          <a
            href={j.templateUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline whitespace-nowrap"
          >
            Unduh Template
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        ) : (
          <span className="text-xs text-[#647b7f]">{UNVERIFIED_LABEL}</span>
        ),
    },
    {
      label: 'Terakhir Diverifikasi',
      render: (j) => (
        <span
          className={`text-xs tabular-nums ${
            j.lastVerifiedAt ? 'text-[#0f2a2e]' : 'text-[#647b7f]'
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
          <h1 className="text-2xl font-bold tracking-tight text-[#0f2a2e]">
            Bandingkan Jurnal ({journals.length}/{MAX_COMPARE_ITEMS})
          </h1>
          <p className="text-sm text-[#4b6367] mt-1">
            Perbandingan berdampingan atribut utama, akreditasi, APC, dan kontak resmi editor.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBrowseCatalog}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#2c4a4e] bg-white border border-[#d3e0e0] hover:bg-[#f2f7f7] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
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

      <div className="bg-white border border-[#d7e3e3] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[#e4eeee] bg-[#fbfdfd]">
                <th className="w-48 p-4 align-top text-xs font-semibold text-[#5c7276] border-r border-[#e4eeee]">
                  Atribut
                </th>
                {journals.map((j) => (
                  <th
                    key={j.id}
                    className="p-4 align-top border-r last:border-r-0 border-[#e4eeee] min-w-[220px]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1.5">
                        {j.isSample && <SampleLabel />}
                        <button
                          type="button"
                          onClick={() => onSelectDetail(j.id)}
                          className="block text-left text-sm font-semibold text-[#0f2a2e] hover:text-teal-700 leading-snug cursor-pointer"
                        >
                          {j.name}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemove(j.id)}
                        title="Hapus dari perbandingan"
                        aria-label={`Hapus ${j.name} dari perbandingan`}
                        className="p-1 text-[#647b7f] hover:text-red-700 rounded hover:bg-red-50 transition-colors shrink-0 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef3f3]">
              {rows.map((row) => (
                <tr key={row.label} className="hover:bg-[#f9fcfc] transition-colors">
                  <td className="p-4 align-top text-xs font-medium text-[#4b6367] bg-[#fbfdfd] border-r border-[#e4eeee]">
                    {row.label}
                  </td>
                  {journals.map((j) => (
                    <td
                      key={`${row.label}-${j.id}`}
                      className="p-4 align-top border-r last:border-r-0 border-[#e4eeee]"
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
