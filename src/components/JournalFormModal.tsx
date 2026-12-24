import { AlertTriangle, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  emptyToNull,
  sanitizeJournalPayload,
  validateJournalInput,
} from '../lib/journalUtils';
import {
  FIELD_LIMITS,
  JOURNAL_FIELDS,
  JOURNAL_TYPES,
  MONTH_SHORT_ID,
  SINTA_RANKS,
  type ApcCurrency,
  type JournalField,
  type JournalInput,
  type JournalRecord,
  type JournalType,
  type SintaRank,
} from '../types/journal';

interface JournalFormModalProps {
  isOpen: boolean;
  initialJournal: JournalRecord | null;
  saving: boolean;
  onClose: () => void;
  onSubmit: (data: JournalInput) => Promise<void>;
}

type ApcMode = 'unverified' | 'free' | 'paid';

const EMPTY_INPUT: JournalInput = {
  name: '',
  publisher: null,
  eIssn: null,
  type: 'Penelitian',
  field: 'Kesehatan Masyarakat',
  sintaRank: null,
  accreditationValidUntil: null,
  publicationFrequencyPerYear: null,
  publicationMonths: null,
  editorName: null,
  editorEmail: null,
  editorPhone: null,
  apcAmount: null,
  apcCurrency: null,
  apcNote: null,
  websiteUrl: null,
  sintaUrl: null,
  templateUrl: null,
  lastVerifiedAt: null,
  isSample: false,
};

export function JournalFormModal({
  isOpen,
  initialJournal,
  saving,
  onClose,
  onSubmit,
}: JournalFormModalProps) {
  const [form, setForm] = useState<JournalInput>(EMPTY_INPUT);
  const [apcMode, setApcMode] = useState<ApcMode>('unverified');
  const [apcAmountText, setApcAmountText] = useState('');
  const [freqText, setFreqText] = useState('');
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    if (initialJournal) {
      setForm({
        name: initialJournal.name,
        publisher: initialJournal.publisher,
        eIssn: initialJournal.eIssn,
        type: initialJournal.type,
        field: initialJournal.field,
        sintaRank: initialJournal.sintaRank,
        accreditationValidUntil: initialJournal.accreditationValidUntil,
        publicationFrequencyPerYear: initialJournal.publicationFrequencyPerYear,
        publicationMonths: initialJournal.publicationMonths
          ? [...initialJournal.publicationMonths]
          : null,
        editorName: initialJournal.editorName,
        editorEmail: initialJournal.editorEmail,
        editorPhone: initialJournal.editorPhone,
        apcAmount: initialJournal.apcAmount,
        apcCurrency: initialJournal.apcCurrency,
        apcNote: initialJournal.apcNote,
        websiteUrl: initialJournal.websiteUrl,
        sintaUrl: initialJournal.sintaUrl,
        templateUrl: initialJournal.templateUrl,
        lastVerifiedAt: initialJournal.lastVerifiedAt,
        isSample: initialJournal.isSample,
      });
      if (initialJournal.apcAmount === null) {
        setApcMode('unverified');
        setApcAmountText('');
      } else if (initialJournal.apcAmount === 0) {
        setApcMode('free');
        setApcAmountText('0');
      } else {
        setApcMode('paid');
        setApcAmountText(String(initialJournal.apcAmount));
      }
      setFreqText(
        initialJournal.publicationFrequencyPerYear !== null
          ? String(initialJournal.publicationFrequencyPerYear)
          : '',
      );
    } else {
      const today = new Date().toISOString().slice(0, 10);
      setForm({ ...EMPTY_INPUT, lastVerifiedAt: today });
      setApcMode('unverified');
      setApcAmountText('');
      setFreqText('');
    }
    setErrors([]);
  }, [isOpen, initialJournal]);

  if (!isOpen) return null;

  const selectedMonths = form.publicationMonths ?? [];

  const toggleMonth = (month: number) => {
    setForm((prev) => {
      const current = prev.publicationMonths ?? [];
      const exists = current.includes(month);
      const next = exists
        ? current.filter((m) => m !== month)
        : [...current, month].sort((a, b) => a - b);
      return { ...prev, publicationMonths: next.length > 0 ? next : null };
    });
  };

  const handleApcModeChange = (mode: ApcMode) => {
    setApcMode(mode);
    if (mode === 'unverified') {
      setApcAmountText('');
      setForm((prev) => ({ ...prev, apcAmount: null, apcCurrency: null }));
    } else if (mode === 'free') {
      setApcAmountText('0');
      setForm((prev) => ({
        ...prev,
        apcAmount: 0,
        apcCurrency: 'IDR',
        apcNote: prev.apcNote || 'Gratis',
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        apcCurrency: prev.apcCurrency === 'USD' ? 'USD' : 'IDR',
      }));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const parsedFreq = freqText.trim() === '' ? null : Number(freqText);

    let parsedApc: number | null = null;
    let parsedCurrency: ApcCurrency = null;
    if (apcMode === 'free') {
      parsedApc = 0;
      parsedCurrency = 'IDR';
    } else if (apcMode === 'paid') {
      const num = apcAmountText.trim() === '' ? NaN : Number(apcAmountText);
      parsedApc = num;
      parsedCurrency = form.apcCurrency === 'USD' ? 'USD' : 'IDR';
    }

    const candidate: JournalInput = {
      ...form,
      publicationFrequencyPerYear: parsedFreq,
      apcAmount: parsedApc,
      apcCurrency: parsedCurrency,
    };

    const sanitized = sanitizeJournalPayload(candidate);
    const validationErrors = validateJournalInput(sanitized);
    if (apcMode === 'paid' && (apcAmountText.trim() === '' || Number.isNaN(parsedApc))) {
      validationErrors.unshift(
        'Masukkan nominal APC yang valid atau pilih status Belum diverifikasi / Gratis.',
      );
    }

    if (validationErrors.length > 0) {
      setErrors(validationErrors);
      return;
    }

    setErrors([]);
    try {
      await onSubmit(sanitized);
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Gagal menyimpan data jurnal.']);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0f2942]/50 flex items-start sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="journal-form-title"
    >
      <div className="bg-white w-full sm:max-w-3xl sm:rounded-xl border border-slate-200 max-h-full sm:max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 bg-[#f4f7fa] shrink-0">
          <div>
            <h2 id="journal-form-title" className="text-lg font-semibold text-[#0f2942]">
              {initialJournal ? 'Ubah Data Jurnal' : 'Tambah Jurnal Baru'}
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Kolom opsional yang kosong akan disimpan sebagai <code className="font-mono">null</code> dan tampil sebagai &ldquo;Belum diverifikasi&rdquo;.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup formulir"
            className="p-2 text-slate-500 hover:text-[#0f2942] rounded-lg hover:bg-slate-200/60 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto flex-1 px-6 py-5 space-y-6">
          {errors.length > 0 && (
            <div className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-red-900 text-xs space-y-1">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Periksa kembali isian berikut:</span>
              </div>
              <ul className="list-disc pl-5 space-y-0.5">
                {errors.map((err) => (
                  <li key={err}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Identitas */}
          <fieldset className="space-y-4">
            <legend className="text-sm font-semibold text-[#0f2942] pb-1 border-b border-slate-200 w-full">
              Identitas Jurnal
            </legend>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Jurnal <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.nameMax}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Contoh: Jurnal ..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Penerbit</label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.publisherMax}
                  value={form.publisher ?? ''}
                  onChange={(e) => setForm({ ...form, publisher: emptyToNull(e.target.value) })}
                  placeholder="Nama institusi atau penerbit"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">e-ISSN</label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.eIssnMax}
                  value={form.eIssn ?? ''}
                  onChange={(e) => setForm({ ...form, eIssn: emptyToNull(e.target.value) })}
                  placeholder="1234-5678 (kosongkan jika belum ada)"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Jenis Jurnal <span className="text-red-600">*</span>
                </label>
                <select
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value as JournalType })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c]"
                >
                  {JOURNAL_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Bidang Keilmuan <span className="text-red-600">*</span>
                </label>
                <select
                  value={form.field}
                  onChange={(e) => setForm({ ...form, field: e.target.value as JournalField })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c]"
                >
                  {JOURNAL_FIELDS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </fieldset>

          {/* Akreditasi & Periode */}
          <fieldset className="space-y-4">
            <legend className="text-sm font-semibold text-[#0f2942] pb-1 border-b border-slate-200 w-full">
              Akreditasi &amp; Periode Publikasi
            </legend>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Peringkat SINTA
                </label>
                <select
                  value={form.sintaRank ?? ''}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      sintaRank: e.target.value ? (Number(e.target.value) as SintaRank) : null,
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c]"
                >
                  <option value="">Belum diverifikasi</option>
                  {SINTA_RANKS.map((rank) => (
                    <option key={rank} value={rank}>
                      SINTA {rank}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Akreditasi Berlaku Hingga
                </label>
                <input
                  type="date"
                  value={form.accreditationValidUntil ?? ''}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      accreditationValidUntil: emptyToNull(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Frekuensi per Tahun
                </label>
                <input
                  type="number"
                  min={FIELD_LIMITS.freqMin}
                  max={FIELD_LIMITS.freqMax}
                  value={freqText}
                  onChange={(e) => setFreqText(e.target.value)}
                  placeholder="Contoh: 2"
                  className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c]"
                />
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-2">Bulan Terbit</span>
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                {MONTH_SHORT_ID.map((label, idx) => {
                  const monthNum = idx + 1;
                  const active = selectedMonths.includes(monthNum);
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => toggleMonth(monthNum)}
                      className={`px-2 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#13315c] text-white border-[#13315c]'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </fieldset>

          {/* APC */}
          <fieldset className="space-y-4">
            <legend className="text-sm font-semibold text-[#0f2942] pb-1 border-b border-slate-200 w-full">
              Biaya Publikasi (APC)
            </legend>

            <div className="inline-flex rounded-lg bg-slate-100 p-1 gap-1">
              {(
                [
                  { id: 'unverified', label: 'Belum diverifikasi' },
                  { id: 'free', label: 'Gratis (Rp0)' },
                  { id: 'paid', label: 'Berbayar' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleApcModeChange(opt.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    apcMode === opt.id
                      ? 'bg-white text-[#0f2942] shadow-xs'
                      : 'text-slate-600 hover:text-[#0f2942]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {apcMode === 'paid' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Mata Uang</label>
                  <select
                    value={form.apcCurrency === 'USD' ? 'USD' : 'IDR'}
                    onChange={(e) =>
                      setForm({ ...form, apcCurrency: e.target.value as ApcCurrency })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c]"
                  >
                    <option value="IDR">IDR (Rupiah)</option>
                    <option value="USD">USD (Dolar AS)</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nominal APC</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    max={FIELD_LIMITS.apcMax}
                    value={apcAmountText}
                    onChange={(e) => setApcAmountText(e.target.value)}
                    placeholder="Contoh: 750000"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c]"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Keterangan Biaya
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.apcNoteMax}
                value={form.apcNote ?? ''}
                onChange={(e) => setForm({ ...form, apcNote: emptyToNull(e.target.value) })}
                placeholder="Misalnya: Gratis untuk penulis luar negeri, atau biaya submit + publikasi"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c]"
              />
            </div>
          </fieldset>

          {/* Kontak & Tautan */}
          <fieldset className="space-y-4">
            <legend className="text-sm font-semibold text-[#0f2942] pb-1 border-b border-slate-200 w-full">
              Kontak Editor &amp; Tautan Resmi
            </legend>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nama Editor</label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.editorNameMax}
                  value={form.editorName ?? ''}
                  onChange={(e) => setForm({ ...form, editorName: emptyToNull(e.target.value) })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email Resmi</label>
                <input
                  type="email"
                  maxLength={FIELD_LIMITS.editorEmailMax}
                  value={form.editorEmail ?? ''}
                  onChange={(e) => setForm({ ...form, editorEmail: emptyToNull(e.target.value) })}
                  placeholder="redaksi@domain.ac.id"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Telepon / WhatsApp
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.editorPhoneMax}
                  value={form.editorPhone ?? ''}
                  onChange={(e) => setForm({ ...form, editorPhone: emptyToNull(e.target.value) })}
                  placeholder="+62..."
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  URL Website Jurnal
                </label>
                <input
                  type="text"
                  inputMode="url"
                  maxLength={FIELD_LIMITS.urlMax}
                  value={form.websiteUrl ?? ''}
                  onChange={(e) => setForm({ ...form, websiteUrl: emptyToNull(e.target.value) })}
                  placeholder="https://..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  URL Profil SINTA
                </label>
                <input
                  type="text"
                  inputMode="url"
                  maxLength={FIELD_LIMITS.urlMax}
                  value={form.sintaUrl ?? ''}
                  onChange={(e) => setForm({ ...form, sintaUrl: emptyToNull(e.target.value) })}
                  placeholder="https://sinta.kemdikbud.go.id/..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  URL Template Naskah
                </label>
                <input
                  type="text"
                  inputMode="url"
                  maxLength={FIELD_LIMITS.urlMax}
                  value={form.templateUrl ?? ''}
                  onChange={(e) => setForm({ ...form, templateUrl: emptyToNull(e.target.value) })}
                  placeholder="https://..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1 items-center">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tanggal Terakhir Diverifikasi
                </label>
                <input
                  type="date"
                  value={form.lastVerifiedAt ?? ''}
                  onChange={(e) =>
                    setForm({ ...form, lastVerifiedAt: emptyToNull(e.target.value) })
                  }
                  className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c]"
                />
              </div>

              <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer pt-5">
                <input
                  type="checkbox"
                  checked={form.isSample}
                  onChange={(e) => setForm({ ...form, isSample: e.target.checked })}
                  className="w-4 h-4 accent-[#13315c] rounded"
                />
                <span>Tandai sebagai data contoh (CONTOH)</span>
              </label>
            </div>
          </fieldset>

          <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-[#13315c] hover:bg-[#0f2942] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {saving ? 'Menyimpan...' : initialJournal ? 'Simpan Perubahan' : 'Simpan Jurnal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
