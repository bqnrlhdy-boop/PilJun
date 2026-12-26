import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Lock,
  LogOut,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import type { AuthErrorDetails } from '../lib/firebase';
import {
  buildCsvTemplate,
  downloadTextFile,
  exportJournalsToCsv,
  formatApc,
  formatDateId,
  getAccreditationInfo,
  isSafeHttpUrl,
  normalizeUrl,
  parseCsvToJournals,
  type CsvDetectedFormat,
  type CsvParsedItem,
} from '../lib/journalUtils';
import {
  batchImportJournalsWithMerge,
  createJournal,
  deleteJournal,
  seedSampleJournals,
  updateJournal,
} from '../services/journalService';
import {
  IMPORT_BATCH_SIZE,
  REQUIRED_CSV_COLUMNS,
  UNVERIFIED_LABEL,
  isAuthorizedAdminEmail,
  type CsvImportProgress,
  type CsvImportReport,
  type JournalInput,
  type JournalRecord,
} from '../types/journal';
import { JournalFormModal } from './JournalFormModal';
import { AccreditationWarning, SampleLabel, SintaBadge } from './SintaBadge';

interface AdminPanelProps {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  firebaseError?: string | null;
  authError?: AuthErrorDetails | null;
  signInBusy?: boolean;
  journals: JournalRecord[];
  onBackToCatalog: () => void;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

function getValidJournalLinks(journal: Pick<JournalInput, 'websiteUrl' | 'sintaUrl' | 'templateUrl'>) {
  const candidates = [
    { label: 'Website', raw: journal.websiteUrl },
    { label: 'SINTA', raw: journal.sintaUrl },
    { label: 'Template', raw: journal.templateUrl },
  ];
  const valid: Array<{ label: string; url: string }> = [];
  for (const item of candidates) {
    const normalized = normalizeUrl(item.raw);
    if (isSafeHttpUrl(normalized)) {
      valid.push({ label: item.label, url: normalized });
    }
  }
  return valid;
}

export function AdminPanel({
  user,
  authReady,
  isAdmin,
  firebaseError,
  authError,
  signInBusy = false,
  journals,
  onBackToCatalog,
  onSignIn,
  onSignOut,
  onRefresh,
  onNotify,
}: AdminPanelProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingJournal, setEditingJournal] = useState<JournalRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<JournalRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [csvPreview, setCsvPreview] = useState<CsvParsedItem[] | null>(null);
  const [csvFormatInfo, setCsvFormatInfo] = useState<{
    format: CsvDetectedFormat;
    rawRowCount: number;
    mergedRowCount: number;
  } | null>(null);
  const [csvHeaderError, setCsvHeaderError] = useState<string | null>(null);
  const [importProgress, setImportProgress] = useState<CsvImportProgress | null>(null);
  const [importReport, setImportReport] = useState<CsvImportReport | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const backButton = (
    <button
      type="button"
      onClick={onBackToCatalog}
      className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1e3a5f] hover:text-[#0f2942] transition-colors cursor-pointer"
    >
      <ArrowLeft className="w-4 h-4" />
      Kembali ke Katalog Publik
    </button>
  );

  if (firebaseError) {
    return (
      <div className="space-y-4">
        {backButton}
        <div className="max-w-lg mx-auto bg-white border border-red-200 rounded-xl p-8 text-center space-y-4">
          <div className="mx-auto w-11 h-11 rounded-lg bg-red-50 text-red-700 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#0f2942]">Koneksi Firebase Tidak Tersedia</h1>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">{firebaseError}</p>
          </div>
        </div>
      </div>
    );
  }

  if (!authReady) {
    return (
      <div className="space-y-4">
        {backButton}
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-600">
          Memeriksa status masuk akun...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="space-y-4">
        {backButton}
        <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-xl p-8 text-center space-y-5">
          <div className="mx-auto w-11 h-11 rounded-lg bg-[#e6eef6] text-[#0f2942] flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#0f2942]">Panel Admin</h1>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              Hanya admin terverifikasi yang dapat menambah, mengubah, menghapus, serta mengimpor data jurnal ke Firebase Firestore.
            </p>
          </div>
          {authError && (
            <div
              role="alert"
              className="text-left p-4 rounded-lg border border-red-200 bg-red-50 text-red-950 space-y-1.5"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <div className="space-y-1 min-w-0">
                  <p className="text-sm font-semibold">{authError.summary}</p>
                  <p className="text-xs font-mono text-red-800 break-all">
                    Kode: {authError.code}
                  </p>
                  <p className="text-xs text-red-900/90 break-words leading-relaxed">
                    {authError.message}
                  </p>
                </div>
              </div>
            </div>
          )}
          <button
            type="button"
            disabled={signInBusy}
            onClick={onSignIn}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#13315c] hover:bg-[#0f2942] disabled:opacity-60 rounded-lg transition-colors cursor-pointer min-h-[44px]"
          >
            {signInBusy ? 'Menghubungkan ke Google...' : 'Masuk dengan Akun Google Admin'}
          </button>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    const isListedButUnverified =
      !user.emailVerified &&
      isAuthorizedAdminEmail(
        user.email ?? user.providerData?.find((provider) => Boolean(provider.email))?.email ?? null,
      );
    return (
      <div className="space-y-4">
        {backButton}
        <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
          <div className="mx-auto w-11 h-11 rounded-lg bg-amber-50 text-amber-800 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#0f2942]">
              {isListedButUnverified ? 'Verifikasi Email Diperlukan' : 'Akses Admin Diperlukan'}
            </h1>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              {isListedButUnverified ? (
                <>
                  Akun <span className="font-medium text-[#0f2942]">{user.email}</span> terdaftar
                  sebagai admin, namun status email belum terverifikasi oleh Firebase Auth. Silakan
                  keluar lalu masuk kembali menggunakan akun Google yang sudah terverifikasi.
                </>
              ) : (
                <>
                  Akun <span className="font-medium text-[#0f2942]">{user.email}</span> belum
                  terdaftar sebagai admin pengelola katalog.
                </>
              )}
            </p>
            <p className="text-xs font-mono text-slate-600 mt-3 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 break-all">
              UID: {user.uid}
            </p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Keluar Akun
          </button>
        </div>
      </div>
    );
  }

  const totalCount = journals.length;
  const researchCount = journals.filter((j) => j.type === 'Penelitian').length;
  const serviceCount = journals.filter((j) => j.type === 'Pengabdian').length;
  const alertCount = journals.filter((j) => {
    const status = getAccreditationInfo(j.accreditationValidUntil).status;
    return status === 'expired' || status === 'expiring_soon';
  }).length;

  const handleSave = async (data: JournalInput) => {
    setBusy(true);
    try {
      if (editingJournal) {
        await updateJournal(editingJournal.id, data, user.uid, editingJournal.createdAt);
        onNotify('Perubahan data jurnal berhasil disimpan.', 'success');
      } else {
        await createJournal(data, user.uid);
        onNotify('Jurnal baru berhasil ditambahkan.', 'success');
      }
      setModalOpen(false);
      setEditingJournal(null);
      await onRefresh();
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal menyimpan jurnal.', 'error');
      throw error;
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await deleteJournal(deleteTarget.id);
      setDeleteTarget(null);
      onNotify('Data jurnal berhasil dihapus.', 'success');
      await onRefresh();
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal menghapus jurnal.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSeedSamples = async () => {
    setBusy(true);
    try {
      const count = await seedSampleJournals(user.uid);
      onNotify(`${count} data contoh berhasil dimuat ke Firestore.`, 'success');
      await onRefresh();
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal memuat data contoh.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    const csv = exportJournalsToCsv(journals);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadTextFile(csv, `pilih-jurnal-kesehatan-${stamp}.csv`, 'text/csv;charset=utf-8;');
    onNotify(`Berhasil mengekspor ${journals.length} jurnal ke CSV.`, 'success');
  };

  const handleDownloadTemplate = () => {
    downloadTextFile(
      buildCsvTemplate(),
      'template-impor-jurnal-kesehatan.csv',
      'text/csv;charset=utf-8;',
    );
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const result = parseCsvToJournals(text);
      setImportReport(null);
      setImportProgress(null);
      if (result.headerError) {
        setCsvHeaderError(result.headerError);
        setCsvPreview(null);
        setCsvFormatInfo(null);
      } else {
        setCsvHeaderError(null);
        setCsvPreview(result.items);
        setCsvFormatInfo(
          result.detectedFormat
            ? {
                format: result.detectedFormat,
                rawRowCount: result.rawRowCount ?? result.items.length,
                mergedRowCount: result.mergedRowCount ?? 0,
              }
            : null,
        );
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleCommitImport = async () => {
    if (!csvPreview) return;
    setBusy(true);
    setImportReport(null);
    setImportProgress({
      currentBatch: 0,
      totalBatches: Math.max(1, Math.ceil(csvPreview.length / IMPORT_BATCH_SIZE)),
      processedRows: 0,
      totalRows: csvPreview.length,
      percentage: 0,
      phase: 'dedup',
    });

    try {
      const report = await batchImportJournalsWithMerge(csvPreview, user.uid, {
        onProgress: (progress) => setImportProgress(progress),
      });
      setImportReport(report);
      setCsvPreview(null);
      setCsvFormatInfo(null);
      const msg = `Impor selesai: ${report.createdCount} baru, ${report.updatedCount} diperbarui, ${report.failedCount} gagal.`;
      onNotify(msg, report.failedCount > 0 && report.createdCount + report.updatedCount === 0 ? 'error' : 'success');
      await onRefresh();
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal mengimpor CSV.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const validCsvCount = csvPreview ? csvPreview.filter((i) => i.issues.length === 0).length : 0;
  const invalidCsvCount = csvPreview ? csvPreview.filter((i) => i.issues.length > 0).length : 0;

  return (
    <div className="space-y-6">
      {backButton}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0f2942]">Kelola Katalog Jurnal</h1>
          <p className="text-sm text-slate-600 mt-1">
            Masuk sebagai <span className="font-medium text-[#0f2942]">{user.email}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingJournal(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#13315c] hover:bg-[#0f2942] rounded-lg transition-colors cursor-pointer whitespace-nowrap min-h-[42px]"
          >
            <Plus className="w-4 h-4" />
            Tambah Jurnal
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap min-h-[42px]"
          >
            <LogOut className="w-4 h-4" />
            Keluar
          </button>
        </div>
      </div>

      {/* Compact KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4 sm:p-5">
          <p className="text-xs text-slate-500">Total Ditampilkan</p>
          <p className="text-2xl font-bold text-[#0f2942] tabular-nums mt-1">{totalCount}</p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-slate-500">Jurnal Penelitian</p>
          <p className="text-2xl font-bold text-[#0f2942] tabular-nums mt-1">{researchCount}</p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-slate-500">Jurnal Pengabdian</p>
          <p className="text-2xl font-bold text-[#0f2942] tabular-nums mt-1">{serviceCount}</p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-slate-500">Perlu Cek Akreditasi</p>
          <p className="text-2xl font-bold text-amber-800 tabular-nums mt-1">{alertCount}</p>
        </div>
      </div>

      {/* Toolbar CSV & Seed */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={handleFileChange}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1e3a5f] bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            Impor CSV
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={journals.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1e3a5f] bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Ekspor CSV
          </button>

          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1e3a5f] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Unduh Template CSV
          </button>

          {journals.length === 0 && (
            <button
              type="button"
              onClick={handleSeedSamples}
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0f2942] bg-[#f0f5fa] border border-[#bdd0e4] hover:bg-[#e6eef6] rounded-lg transition-colors cursor-pointer whitespace-nowrap sm:ml-auto"
            >
              <Database className="w-4 h-4" />
              Muat 3 Data Contoh ke Database
            </button>
          )}
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          Kolom wajib impor CSV standar:{' '}
          <span className="font-mono text-[#0f2942]">{REQUIRED_CSV_COLUMNS.join(', ')}</span>.
          Mendukung deteksi otomatis format ekspor{' '}
          <strong className="font-semibold text-[#0f2942]">Web Scraper SINTA</strong>{' '}
          (<code className="font-mono">web_scraper_order</code>, <code className="font-mono">data</code>..<code className="font-mono">data20</code>).
          Kolom lain opsional (kosong disimpan sebagai <code className="font-mono">null</code> dan tampil sebagai &ldquo;{UNVERIFIED_LABEL}&rdquo;).
          Impor diproses per batch maks {IMPORT_BATCH_SIZE} baris dengan deduplikasi berdasarkan <code className="font-mono">eIssn</code> atau kombinasi <code className="font-mono">name + publisher</code>.
        </p>
      </div>

      {/* Live Batch Progress Bar */}
      {importProgress && busy && (
        <div className="bg-white border border-[#9db5ce] rounded-xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#0f2942]">
              {importProgress.phase === 'dedup'
                ? 'Memeriksa data duplikat di Firestore...'
                : `Memproses batch ke-${importProgress.currentBatch} dari ${importProgress.totalBatches}`}
            </span>
            <span className="font-mono tabular-nums text-[#13315c] font-semibold">
              {importProgress.processedRows} / {importProgress.totalRows} baris ({importProgress.percentage}%)
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full bg-[#13315c] transition-all duration-200"
              style={{ width: `${Math.max(4, importProgress.percentage)}%` }}
            />
          </div>
        </div>
      )}

      {csvHeaderError && (
        <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-red-900 text-sm flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{csvHeaderError}</span>
        </div>
      )}

      {/* Import Result Report */}
      {importReport && !busy && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
              <h2 className="text-sm font-semibold text-[#0f2942]">Laporan Hasil Impor CSV</h2>
            </div>
            <button
              type="button"
              onClick={() => setImportReport(null)}
              aria-label="Tutup laporan impor"
              className="p-1.5 text-slate-500 hover:text-[#0f2942] rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 divide-x divide-slate-200 border-b border-slate-200 bg-[#f4f7fa]">
            <div className="p-4">
              <p className="text-xs text-slate-500">Berhasil (Baru)</p>
              <p className="text-xl font-bold text-emerald-700 tabular-nums mt-0.5">
                {importReport.createdCount}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">Diperbarui (Merge)</p>
              <p className="text-xl font-bold text-[#13315c] tabular-nums mt-0.5">
                {importReport.updatedCount}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">Gagal</p>
              <p
                className={`text-xl font-bold tabular-nums mt-0.5 ${
                  importReport.failedCount > 0 ? 'text-red-700' : 'text-slate-500'
                }`}
              >
                {importReport.failedCount}
              </p>
            </div>
          </div>

          {importReport.failures.length > 0 && (
            <div className="max-h-72 overflow-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#f4f7fa] border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="p-3 font-semibold text-slate-600">Baris</th>
                    <th className="p-3 font-semibold text-slate-600">Nama Jurnal</th>
                    <th className="p-3 font-semibold text-slate-600">Kolom</th>
                    <th className="p-3 font-semibold text-slate-600">Alasan Gagal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {importReport.failures.map((f, idx) => (
                    <tr key={`${f.rowNumber}-${f.column}-${idx}`}>
                      <td className="p-3 font-mono tabular-nums text-slate-500">{f.rowNumber}</td>
                      <td className="p-3 font-medium text-[#0f2942]">{f.journalName}</td>
                      <td className="p-3 font-mono text-red-800">{f.column}</td>
                      <td className="p-3 text-red-700">{f.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* CSV Preview Before Commit */}
      {csvPreview && (
        <div className="bg-white border border-[#9db5ce] rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 bg-[#f0f5fa] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#0f2942]">
                Pratinjau Impor CSV ({validCsvCount} valid, {invalidCsvCount} gagal validasi)
              </h2>
              {csvFormatInfo?.format === 'sinta_scraper' ? (
                <p className="text-xs text-[#13315c] font-medium mt-0.5">
                  Format terdeteksi otomatis: Web Scraper SINTA ({csvFormatInfo.rawRowCount} baris CSV
                  {csvFormatInfo.mergedRowCount > 0
                    ? `, ${csvFormatInfo.mergedRowCount} baris lanjutan digabung`
                    : ''}
                  {' → '}
                  {csvPreview.length} jurnal; default <code className="font-mono">type=&quot;Penelitian&quot;</code>,{' '}
                  <code className="font-mono">isSample=false</code>).
                </p>
              ) : (
                <p className="text-xs text-slate-600 mt-0.5">
                  Baris valid akan digabungkan dengan aman (field kosong dari CSV tidak menimpa data yang sudah terisi).
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setCsvPreview(null);
                  setCsvFormatInfo(null);
                }}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleCommitImport}
                disabled={busy}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#13315c] hover:bg-[#0f2942] disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {busy
                  ? 'Mengimpor...'
                  : validCsvCount > 0
                    ? `Proses Impor (${validCsvCount} Valid)`
                    : 'Tampilkan Laporan Gagal'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-72">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#f4f7fa] border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="p-3 font-semibold text-slate-600">Baris</th>
                  <th className="p-3 font-semibold text-slate-600">Nama Jurnal</th>
                  <th className="p-3 font-semibold text-slate-600">e-ISSN</th>
                  <th className="p-3 font-semibold text-slate-600">Jenis / Bidang</th>
                  <th className="p-3 font-semibold text-slate-600">SINTA</th>
                  <th className="p-3 font-semibold text-slate-600">APC</th>
                  <th className="p-3 font-semibold text-slate-600">Tautan</th>
                  <th className="p-3 font-semibold text-slate-600">Status Validasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {csvPreview.map((item) => {
                  const apc = formatApc(item.data.apcAmount, item.data.apcCurrency);
                  const links = getValidJournalLinks(item.data);
                  return (
                    <tr key={item.rowNumber}>
                      <td className="p-3 font-mono tabular-nums text-slate-500">
                        {item.rowNumber}
                      </td>
                      <td className="p-3 font-medium text-[#0f2942]">{item.data.name || '-'}</td>
                      <td className="p-3 font-mono text-slate-600">
                        {item.data.eIssn || UNVERIFIED_LABEL}
                      </td>
                      <td className="p-3 text-slate-600">
                        {item.data.type} · {item.data.field}
                      </td>
                      <td className="p-3">
                        <SintaBadge rank={item.data.sintaRank} />
                      </td>
                      <td className="p-3 tabular-nums text-slate-600">{apc.primary}</td>
                      <td className="p-3 whitespace-nowrap">
                        {links.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            {links.map((link, idx) => (
                              <span key={link.label} className="inline-flex items-center gap-2">
                                {idx > 0 && (
                                  <span aria-hidden="true" className="text-slate-300">
                                    ·
                                  </span>
                                )}
                                <a
                                  href={link.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-medium text-[#13315c] hover:text-[#0f2942] hover:underline"
                                >
                                  {link.label}
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-500">{UNVERIFIED_LABEL}</span>
                        )}
                      </td>
                      <td className="p-3">
                        {item.issues.length === 0 ? (
                          <span className="text-emerald-700 font-medium">Siap diimpor</span>
                        ) : (
                          <div className="space-y-0.5 text-red-700">
                            {item.issues.map((issue) => (
                              <p key={`${issue.column}-${issue.reason}`}>
                                <span className="font-mono font-semibold">{issue.column}</span>:{' '}
                                {issue.reason}
                              </p>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Admin Journal List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {journals.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-medium text-[#0f2942]">
              Basis data Firestore masih kosong.
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Tambahkan jurnal baru, impor dari file CSV, atau muat 3 data contoh untuk mulai menguji alur admin.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left border-collapse">
              <thead className="bg-[#f4f7fa] border-b border-slate-200">
                <tr className="text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Jurnal</th>
                  <th className="py-3 px-4">SINTA &amp; Masa Berlaku</th>
                  <th className="py-3 px-4 text-right">APC</th>
                  <th className="py-3 px-4">Verifikasi</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {journals.map((j) => {
                  const apc = formatApc(j.apcAmount, j.apcCurrency);
                  return (
                    <tr key={j.id} className="hover:bg-[#f0f5fa] transition-colors">
                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                          {j.isSample && <SampleLabel />}
                          <span className="font-semibold text-[#0f2942] leading-snug">{j.name}</span>
                        </div>
                        <p className="text-xs text-slate-500">
                          {j.type} · {j.field}
                          {j.eIssn ? ` · ${j.eIssn}` : ` · ${UNVERIFIED_LABEL}`}
                        </p>
                        {(() => {
                          const links = getValidJournalLinks(j);
                          return (
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                              {links.length > 0 ? (
                                links.map((link, idx) => (
                                  <span key={link.label} className="inline-flex items-center gap-2">
                                    {idx > 0 && (
                                      <span aria-hidden="true" className="text-slate-300">
                                        ·
                                      </span>
                                    )}
                                    <a
                                      href={link.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 font-medium text-[#13315c] hover:text-[#0f2942] hover:underline whitespace-nowrap"
                                    >
                                      {link.label}
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  </span>
                                ))
                              ) : (
                                <span className="text-slate-500">Tautan: {UNVERIFIED_LABEL}</span>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="space-y-1">
                          <SintaBadge rank={j.sintaRank} />
                          <div>
                            <AccreditationWarning validUntil={j.accreditationValidUntil} compact />
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right tabular-nums">
                        <span
                          className={
                            apc.isUnverified
                              ? 'text-xs text-slate-500'
                              : apc.isFree
                                ? 'text-sm font-medium text-emerald-700'
                                : 'text-sm font-medium text-[#0f2942]'
                          }
                        >
                          {apc.primary}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs tabular-nums text-slate-500">
                        {formatDateId(j.lastVerifiedAt)}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingJournal(j);
                              setModalOpen(true);
                            }}
                            title="Ubah jurnal"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1e3a5f] hover:text-[#0f2942] border border-slate-300 rounded-md bg-white hover:bg-slate-50 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Ubah
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(j)}
                            title="Hapus jurnal"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 border border-red-200 rounded-md bg-white hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <JournalFormModal
        isOpen={modalOpen}
        initialJournal={editingJournal}
        saving={busy}
        onClose={() => {
          if (!busy) {
            setModalOpen(false);
            setEditingJournal(null);
          }
        }}
        onSubmit={handleSave}
      />

      {/* Delete Confirmation Dialog */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#0f2942]/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-semibold text-[#0f2942]">Hapus Jurnal?</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Anda yakin ingin menghapus{' '}
              <span className="font-semibold text-[#0f2942]">{deleteTarget.name}</span> dari database? Tindakan ini tidak dapat dibatalkan.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-sm font-medium text-white bg-red-700 hover:bg-red-800 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {busy ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
