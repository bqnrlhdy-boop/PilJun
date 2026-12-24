import type { JournalInput, JournalRecord } from '../types/journal';

/**
 * 3 data CONTOH ilustrasi (bukan jurnal, email, telepon, peringkat, atau APC nyata).
 * Semua rekaman secara eksplisit diberi label "CONTOH" dan isSample: true.
 * Nilai kosong disimpan sebagai null (bukan "" atau 0).
 */
export const SAMPLE_JOURNAL_INPUTS: Array<{ id: string; data: JournalInput }> = [
  {
    id: 'contoh-jurnal-kesehatan-masyarakat',
    data: {
      name: 'CONTOH — Jurnal Riset Kesehatan Masyarakat',
      publisher: 'Penerbit Akademik Contoh A',
      eIssn: '0000-0001',
      type: 'Penelitian',
      field: 'Kesehatan Masyarakat',
      sintaRank: 2,
      accreditationValidUntil: '2027-04-30',
      publicationFrequencyPerYear: 2,
      publicationMonths: [3, 9],
      editorName: 'Dr. Nama Editor Contoh',
      editorEmail: 'editor.contoh1@example.org',
      editorPhone: null,
      apcAmount: 750000,
      apcCurrency: 'IDR',
      apcNote: 'Contoh biaya publikasi untuk ilustrasi tampilan',
      websiteUrl: null,
      sintaUrl: null,
      templateUrl: null,
      lastVerifiedAt: '2026-11-15',
      isSample: true,
    },
  },
  {
    id: 'contoh-jurnal-pengabdian-sehat',
    data: {
      name: 'CONTOH — Jurnal Pengabdian Masyarakat Sehat',
      publisher: 'Lembaga Pengabdian Contoh B',
      eIssn: '0000-0002',
      type: 'Pengabdian',
      field: 'Keperawatan',
      sintaRank: 4,
      accreditationValidUntil: '2026-09-30',
      publicationFrequencyPerYear: 3,
      publicationMonths: [2, 6, 10],
      editorName: 'Nama Redaksi Contoh',
      editorEmail: null,
      editorPhone: null,
      apcAmount: 0,
      apcCurrency: 'IDR',
      apcNote: 'Gratis (contoh ilustrasi)',
      websiteUrl: null,
      sintaUrl: null,
      templateUrl: null,
      lastVerifiedAt: '2026-10-01',
      isSample: true,
    },
  },
  {
    id: 'contoh-jurnal-gizi-kebidanan',
    data: {
      name: 'CONTOH — Jurnal Gizi & Kebidanan Terapan',
      publisher: 'Asosiasi Ilmiah Contoh C',
      eIssn: '0000-0003',
      type: 'Penelitian',
      field: 'Gizi',
      sintaRank: null,
      accreditationValidUntil: null,
      publicationFrequencyPerYear: 4,
      publicationMonths: [1, 4, 7, 10],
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
      isSample: true,
    },
  },
];

export const SAMPLE_JOURNAL_RECORDS: JournalRecord[] = SAMPLE_JOURNAL_INPUTS.map(
  ({ id, data }) => ({
    id,
    ...data,
    createdAt: null,
    updatedAt: null,
  }),
);
