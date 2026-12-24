import type { Timestamp } from 'firebase/firestore';

export type JournalType = 'Penelitian' | 'Pengabdian';

export type JournalField =
  | 'Kesehatan Masyarakat'
  | 'Keperawatan'
  | 'Kebidanan'
  | 'Gizi'
  | 'Farmasi'
  | 'Kesehatan Lingkungan'
  | 'Kedokteran'
  | 'Umum';

export type SintaRank = 1 | 2 | 3 | 4 | 5 | 6;
export type ApcCurrency = 'IDR' | 'USD' | null;

export type ApcFilterRange =
  | 'all'
  | 'free'
  | 'lte_500k'
  | '500k_1500k'
  | 'gt_1500k'
  | 'unverified';

export type SortOption =
  | 'sinta_asc'
  | 'sinta_desc'
  | 'apc_asc'
  | 'apc_desc'
  | 'name_asc'
  | 'name_desc';

export interface JournalRecord {
  id: string;
  name: string;
  publisher: string | null;
  eIssn: string | null;
  type: JournalType;
  field: JournalField;
  sintaRank: SintaRank | null;
  accreditationValidUntil: string | null;
  publicationFrequencyPerYear: number | null;
  publicationMonths: number[] | null;
  editorName: string | null;
  editorEmail: string | null;
  editorPhone: string | null;
  apcAmount: number | null;
  apcCurrency: ApcCurrency;
  apcNote: string | null;
  websiteUrl: string | null;
  sintaUrl: string | null;
  templateUrl: string | null;
  lastVerifiedAt: string | null;
  isSample: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
  updatedBy?: string;
}

export interface JournalInput {
  name: string;
  publisher: string | null;
  eIssn: string | null;
  type: JournalType;
  field: JournalField;
  sintaRank: SintaRank | null;
  accreditationValidUntil: string | null;
  publicationFrequencyPerYear: number | null;
  publicationMonths: number[] | null;
  editorName: string | null;
  editorEmail: string | null;
  editorPhone: string | null;
  apcAmount: number | null;
  apcCurrency: ApcCurrency;
  apcNote: string | null;
  websiteUrl: string | null;
  sintaUrl: string | null;
  templateUrl: string | null;
  lastVerifiedAt: string | null;
  isSample: boolean;
}

export interface CsvImportFailure {
  rowNumber: number;
  journalName: string;
  column: string;
  reason: string;
}

export interface CsvImportProgress {
  currentBatch: number;
  totalBatches: number;
  processedRows: number;
  totalRows: number;
  percentage: number;
  phase: 'dedup' | 'importing' | 'done';
}

export interface CsvImportReport {
  createdCount: number;
  updatedCount: number;
  failedCount: number;
  failures: CsvImportFailure[];
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export const JOURNAL_TYPES: JournalType[] = ['Penelitian', 'Pengabdian'];

export const JOURNAL_FIELDS: JournalField[] = [
  'Kesehatan Masyarakat',
  'Keperawatan',
  'Kebidanan',
  'Gizi',
  'Farmasi',
  'Kesehatan Lingkungan',
  'Kedokteran',
  'Umum',
];

export const SINTA_RANKS: SintaRank[] = [1, 2, 3, 4, 5, 6];

export const REQUIRED_CSV_COLUMNS = [
  'name',
  'type',
  'field',
  'sintaRank',
  'isSample',
] as const;

export const MONTH_NAMES_ID: string[] = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export const MONTH_SHORT_ID: string[] = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

/** Synchronized verbatim with firebase-blueprint.json */
export const FIELD_LIMITS = {
  nameMin: 2,
  nameMax: 200,
  publisherMax: 200,
  eIssnMax: 32,
  dateMax: 10,
  editorNameMax: 120,
  editorEmailMax: 160,
  editorPhoneMax: 40,
  apcMax: 1_000_000_000,
  apcNoteMax: 240,
  urlMax: 500,
  monthsMax: 12,
  freqMin: 1,
  freqMax: 24,
} as const;

export const FIELD_PATTERNS = {
  eIssn: /^$|^[0-9]{4}-[0-9]{3}[0-9Xx]$/,
  date: /^$|^\d{4}-\d{2}-\d{2}$/,
  email: /^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  url: /^$|^https?:\/\/.+$/,
} as const;

export const PRIMARY_ADMIN_EMAIL = 'bqnrlhdy@gmail.com';
export const ADMIN_EMAILS: readonly string[] = [
  'bqnrlhdy@gmail.com',
  'maslalu211@gmail.com',
];

export function normalizeEmail(email: string | null | undefined): string {
  return typeof email === 'string' ? email.toLowerCase().trim() : '';
}

export function isAuthorizedAdminEmail(email: string | null | undefined): boolean {
  const normalized = normalizeEmail(email);
  if (!normalized) return false;
  return ADMIN_EMAILS.some((adminEmail) => normalizeEmail(adminEmail) === normalized);
}

export const MAX_COMPARE_ITEMS = 3;
export const UNVERIFIED_LABEL = 'Belum diverifikasi';
export const IMPORT_BATCH_SIZE = 500;
