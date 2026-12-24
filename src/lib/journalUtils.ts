import {
  FIELD_LIMITS,
  FIELD_PATTERNS,
  JOURNAL_FIELDS,
  JOURNAL_TYPES,
  MONTH_NAMES_ID,
  MONTH_SHORT_ID,
  REQUIRED_CSV_COLUMNS,
  UNVERIFIED_LABEL,
  type ApcCurrency,
  type ApcFilterRange,
  type JournalField,
  type JournalInput,
  type JournalRecord,
  type JournalType,
  type SintaRank,
} from '../types/journal';

export type AccreditationStatus = 'expired' | 'expiring_soon' | 'active' | 'unverified';

export interface AccreditationInfo {
  status: AccreditationStatus;
  label: string;
  shortLabel: string;
  daysRemaining: number | null;
}

const SIX_MONTHS_MS = 183 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Hapus semua properti bernilai undefined agar Firestore tidak pernah menerima undefined. */
export function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const result: Partial<T> = {};
  for (const key of Object.keys(obj) as Array<keyof T>) {
    const val = obj[key];
    if (val !== undefined) {
      result[key] = val;
    }
  }
  return result;
}

/** Konversi string kosong/whitespace menjadi null. */
export function emptyToNull(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

export function getAccreditationInfo(validUntil: string | null | undefined): AccreditationInfo {
  const clean = emptyToNull(validUntil);
  if (!clean || !FIELD_PATTERNS.date.test(clean)) {
    return {
      status: 'unverified',
      label: UNVERIFIED_LABEL,
      shortLabel: UNVERIFIED_LABEL,
      daysRemaining: null,
    };
  }

  const end = new Date(`${clean}T23:59:59`);
  if (Number.isNaN(end.getTime())) {
    return {
      status: 'unverified',
      label: UNVERIFIED_LABEL,
      shortLabel: UNVERIFIED_LABEL,
      daysRemaining: null,
    };
  }

  const now = new Date();
  const diffMs = end.getTime() - now.getTime();
  const daysRemaining = Math.ceil(diffMs / DAY_MS);

  if (diffMs < 0) {
    return {
      status: 'expired',
      label: `Akreditasi sudah berakhir (${formatDateId(clean)})`,
      shortLabel: 'Sudah berakhir',
      daysRemaining,
    };
  }

  if (diffMs <= SIX_MONTHS_MS) {
    return {
      status: 'expiring_soon',
      label: `Akreditasi akan berakhir dalam ${daysRemaining} hari (${formatDateId(clean)})`,
      shortLabel: `Berakhir ${daysRemaining} hr`,
      daysRemaining,
    };
  }

  return {
    status: 'active',
    label: `Berlaku hingga ${formatDateId(clean)}`,
    shortLabel: formatDateId(clean),
    daysRemaining,
  };
}

export function formatDateId(isoDate: string | null | undefined): string {
  const clean = emptyToNull(isoDate);
  if (!clean || !FIELD_PATTERNS.date.test(clean)) return UNVERIFIED_LABEL;
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3) return UNVERIFIED_LABEL;
  const [year, month, day] = parts;
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return UNVERIFIED_LABEL;
  return `${day} ${MONTH_NAMES_ID[month - 1]} ${year}`;
}

export function formatApc(
  amount: number | null | undefined,
  currency: ApcCurrency | '' | undefined,
): { primary: string; isUnverified: boolean; isFree: boolean } {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return { primary: UNVERIFIED_LABEL, isUnverified: true, isFree: false };
  }
  if (amount === 0) {
    return { primary: 'Gratis', isUnverified: false, isFree: true };
  }
  if (currency === 'USD') {
    const formatted = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 2,
    }).format(amount);
    return { primary: formatted, isUnverified: false, isFree: false };
  }
  const formatted = new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
  return { primary: formatted, isUnverified: false, isFree: false };
}

export function matchesApcRange(journal: JournalRecord, range: ApcFilterRange): boolean {
  if (range === 'all') return true;
  if (range === 'unverified') return journal.apcAmount === null;
  if (journal.apcAmount === null) return false;
  if (range === 'free') return journal.apcAmount === 0;
  if (journal.apcCurrency === 'USD' && journal.apcAmount > 0) return false;
  if (range === 'lte_500k') return journal.apcAmount > 0 && journal.apcAmount <= 500_000;
  if (range === '500k_1500k') {
    return journal.apcAmount > 500_000 && journal.apcAmount <= 1_500_000;
  }
  if (range === 'gt_1500k') return journal.apcAmount > 1_500_000;
  return true;
}

export function getApcSortValue(journal: JournalRecord): number | null {
  if (journal.apcAmount === null) return null;
  if (journal.apcCurrency === 'USD') return journal.apcAmount * 16_000;
  return journal.apcAmount;
}

export function formatMonths(
  months: number[] | null | undefined,
  style: 'short' | 'long' = 'short',
): string {
  if (!months || months.length === 0) return UNVERIFIED_LABEL;
  const unique = Array.from(new Set(months))
    .filter((m) => m >= 1 && m <= 12)
    .sort((a, b) => a - b);
  if (unique.length === 0) return UNVERIFIED_LABEL;
  const labels = style === 'short' ? MONTH_SHORT_ID : MONTH_NAMES_ID;
  return unique.map((m) => labels[m - 1]).join(', ');
}

export function formatFrequency(freq: number | null | undefined): string {
  if (freq === null || freq === undefined || freq <= 0) return UNVERIFIED_LABEL;
  return `${freq}× / tahun`;
}

export function buildEditorMailto(journal: JournalRecord): string | null {
  const email = emptyToNull(journal.editorEmail);
  if (!email || !FIELD_PATTERNS.email.test(email)) return null;
  const subject = `Pertanyaan Publikasi Naskah - ${journal.name}`;
  const greeting = emptyToNull(journal.editorName)
    ? `Yth. ${journal.editorName!.trim()}`
    : 'Yth. Redaksi / Editor';
  const body = [
    `${greeting},`,
    '',
    `Perkenalkan saya peneliti/dosen/mahasiswa yang berencana mengajukan naskah ${journal.type.toLowerCase()} di bidang ${journal.field} ke ${journal.name}.`,
    '',
    'Mohon informasi mengenai:',
    '1. Kesesuaian fokus dan ruang lingkup naskah kami dengan edisi terdekat.',
    '2. Estimasi jadwal review dan terbit.',
    '3. Konfirmasi biaya publikasi (APC) dan ketentuan template naskah terbaru.',
    '',
    'Terima kasih atas perhatian dan informasinya.',
    '',
    'Hormat saya,',
    '[Nama Lengkap]',
    '[Institusi / Afiliasi]',
    '[Nomor Kontak]',
  ].join('\n');

  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function normalizeEIssn(raw: string | null | undefined): string | null {
  const trimmed = emptyToNull(raw);
  if (!trimmed) return null;
  const cleaned = trimmed.toUpperCase().replace(/[^0-9X]/g, '');
  if (!cleaned) return null;
  if (cleaned.length === 8) {
    return `${cleaned.slice(0, 4)}-${cleaned.slice(4)}`;
  }
  return trimmed.toUpperCase();
}

/**
 * Normalisasi sintaRank dari berbagai format data (number, "3", "SINTA 3", "S3")
 * menjadi bilangan bulat 1–6 atau null.
 * Catatan: validasi ketat impor CSV (/^[1-6]$/) tetap dilakukan terpisah di parseCsvToJournals.
 */
export function normalizeSintaRank(value: unknown): SintaRank | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    if (Number.isInteger(value) && value >= 1 && value <= 6) {
      return value as SintaRank;
    }
    return null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const directMatch = /^([1-6])$/.exec(trimmed);
    if (directMatch) return Number(directMatch[1]) as SintaRank;
    const labeledMatch = /^(?:sinta|s)\s*[-:]?\s*([1-6])$/i.exec(trimmed);
    if (labeledMatch) return Number(labeledMatch[1]) as SintaRank;
  }
  return null;
}

/** Alias nama kolom URL yang umum dipakai pada ekspor CSV / SINTA / Excel. */
export const URL_FIELD_ALIASES = {
  websiteUrl: [
    'websiteUrl',
    'website_url',
    'website',
    'web',
    'websiteJurnal',
    'website_jurnal',
    'webJurnal',
    'web_jurnal',
    'linkWebsite',
    'link_website',
    'urlWebsite',
    'url_website',
    'linkJurnal',
    'link_jurnal',
    'urlJurnal',
    'url_jurnal',
    'ojsUrl',
    'ojs_url',
    'ojs',
    'homepage',
    'url',
    'link',
  ],
  sintaUrl: [
    'sintaUrl',
    'sinta_url',
    'sintaLink',
    'sinta_link',
    'linkSinta',
    'link_sinta',
    'urlSinta',
    'url_sinta',
    'profilSinta',
    'profil_sinta',
    'profileSinta',
    'profile_sinta',
    'sintaProfile',
    'sinta_profile',
    'sinta',
  ],
  templateUrl: [
    'templateUrl',
    'template_url',
    'templateLink',
    'template_link',
    'linkTemplate',
    'link_template',
    'urlTemplate',
    'url_template',
    'templateNaskah',
    'template_naskah',
    'linkTemplateNaskah',
    'link_template_naskah',
    'manuscriptTemplate',
    'manuscript_template',
    'template',
  ],
} as const;

const PLACEHOLDER_URL_VALUES = new Set([
  '-',
  '—',
  '–',
  'n/a',
  'na',
  'null',
  'none',
  'nil',
  'tidak ada',
  'belum ada',
  'belum tersedia',
  'belum diverifikasi',
]);

/**
 * Normalisasi URL:
 * - Kosong / placeholder ("-", "N/A", "null") -> null
 * - Skema protokol-relatif ("//...") -> "https://..."
 * - Domain tanpa protokol ("sinta.kemdikbud.go.id/...") -> "https://..."
 * - Skema berbahaya (javascript:, data:, dll.) dibiarkan apa adanya agar ditolak validasi.
 */
export function normalizeUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (PLACEHOLDER_URL_VALUES.has(trimmed.toLowerCase())) return null;
  if (/^(javascript|data|vbscript|file|mailto):/i.test(trimmed)) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (!/\s/.test(trimmed) && /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#:].*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

export function isSafeHttpUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  return FIELD_PATTERNS.url.test(url.trim());
}

function normalizeHeaderKey(header: string): string {
  return header
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
}

export function normalizeTextKey(raw: string | null | undefined): string {
  return (raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/** Kunci deduplikasi: eIssn (dinormalisasi) atau kombinasi name + publisher (lowercase/trim). */
export function buildDedupKey(journal: {
  eIssn?: string | null;
  name?: string | null;
  publisher?: string | null;
}): { key: string; by: 'eIssn' | 'namePublisher' } {
  const normIssn = normalizeEIssn(journal.eIssn);
  if (normIssn) {
    return { key: `issn:${normIssn}`, by: 'eIssn' };
  }
  const normName = normalizeTextKey(journal.name);
  const normPub = normalizeTextKey(journal.publisher);
  return { key: `np:${normName}||${normPub}`, by: 'namePublisher' };
}

export interface ValidationIssue {
  column: string;
  reason: string;
}

export function validateJournalInputDetailed(input: JournalInput): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const name = (input.name ?? '').trim();
  if (name.length < FIELD_LIMITS.nameMin || name.length > FIELD_LIMITS.nameMax) {
    issues.push({
      column: 'name',
      reason: `Wajib diisi (${FIELD_LIMITS.nameMin}–${FIELD_LIMITS.nameMax} karakter).`,
    });
  }
  if (input.publisher !== null && input.publisher.length > FIELD_LIMITS.publisherMax) {
    issues.push({
      column: 'publisher',
      reason: `Maksimal ${FIELD_LIMITS.publisherMax} karakter.`,
    });
  }
  if (input.eIssn !== null && !FIELD_PATTERNS.eIssn.test(input.eIssn.trim())) {
    issues.push({
      column: 'eIssn',
      reason: 'Format harus XXXX-XXXX (contoh: 1234-5678) atau kosong.',
    });
  }
  if (!JOURNAL_TYPES.includes(input.type)) {
    issues.push({
      column: 'type',
      reason: 'Harus bernilai "Penelitian" atau "Pengabdian".',
    });
  }
  if (!JOURNAL_FIELDS.includes(input.field)) {
    issues.push({
      column: 'field',
      reason: 'Bidang ilmu tidak sesuai daftar yang tersedia.',
    });
  }
  if (
    input.sintaRank !== null &&
    (!Number.isInteger(input.sintaRank) || input.sintaRank < 1 || input.sintaRank > 6)
  ) {
    issues.push({
      column: 'sintaRank',
      reason: 'Hanya menerima angka bulat 1 sampai 6.',
    });
  }
  if (
    input.accreditationValidUntil !== null &&
    !FIELD_PATTERNS.date.test(input.accreditationValidUntil.trim())
  ) {
    issues.push({
      column: 'accreditationValidUntil',
      reason: 'Format tanggal harus YYYY-MM-DD atau kosong.',
    });
  }
  if (
    input.publicationFrequencyPerYear !== null &&
    (!Number.isInteger(input.publicationFrequencyPerYear) ||
      input.publicationFrequencyPerYear < FIELD_LIMITS.freqMin ||
      input.publicationFrequencyPerYear > FIELD_LIMITS.freqMax)
  ) {
    issues.push({
      column: 'publicationFrequencyPerYear',
      reason: `Harus angka bulat ${FIELD_LIMITS.freqMin}–${FIELD_LIMITS.freqMax} atau kosong.`,
    });
  }
  if (input.publicationMonths !== null && input.publicationMonths.length > FIELD_LIMITS.monthsMax) {
    issues.push({
      column: 'publicationMonths',
      reason: 'Maksimal 12 bulan terbit.',
    });
  }
  if (input.editorName !== null && input.editorName.length > FIELD_LIMITS.editorNameMax) {
    issues.push({
      column: 'editorName',
      reason: `Maksimal ${FIELD_LIMITS.editorNameMax} karakter.`,
    });
  }
  if (input.editorEmail !== null && !FIELD_PATTERNS.email.test(input.editorEmail.trim())) {
    issues.push({
      column: 'editorEmail',
      reason: 'Format email editor tidak valid.',
    });
  }
  if (input.editorPhone !== null && input.editorPhone.length > FIELD_LIMITS.editorPhoneMax) {
    issues.push({
      column: 'editorPhone',
      reason: `Maksimal ${FIELD_LIMITS.editorPhoneMax} karakter.`,
    });
  }
  if (
    input.apcAmount !== null &&
    (Number.isNaN(input.apcAmount) || input.apcAmount < 0 || input.apcAmount > FIELD_LIMITS.apcMax)
  ) {
    issues.push({
      column: 'apcAmount',
      reason: 'Nominal APC harus bernilai 0 hingga 1.000.000.000 atau kosong.',
    });
  }
  if (input.apcNote !== null && input.apcNote.length > FIELD_LIMITS.apcNoteMax) {
    issues.push({
      column: 'apcNote',
      reason: `Maksimal ${FIELD_LIMITS.apcNoteMax} karakter.`,
    });
  }
  if (input.websiteUrl !== null && !FIELD_PATTERNS.url.test(input.websiteUrl.trim())) {
    issues.push({
      column: 'websiteUrl',
      reason: 'Harus diawali http:// atau https://.',
    });
  }
  if (input.sintaUrl !== null && !FIELD_PATTERNS.url.test(input.sintaUrl.trim())) {
    issues.push({
      column: 'sintaUrl',
      reason: 'Harus diawali http:// atau https://.',
    });
  }
  if (input.templateUrl !== null && !FIELD_PATTERNS.url.test(input.templateUrl.trim())) {
    issues.push({
      column: 'templateUrl',
      reason: 'Harus diawali http:// atau https://.',
    });
  }
  if (input.lastVerifiedAt !== null && !FIELD_PATTERNS.date.test(input.lastVerifiedAt.trim())) {
    issues.push({
      column: 'lastVerifiedAt',
      reason: 'Format tanggal harus YYYY-MM-DD atau kosong.',
    });
  }
  return issues;
}

export function validateJournalInput(input: JournalInput): string[] {
  return validateJournalInputDetailed(input).map((i) => `${i.column}: ${i.reason}`);
}

/** Normalisasi payload: seluruh kolom opsional kosong menjadi null (bukan "" atau 0). */
export function sanitizeJournalPayload(input: JournalInput): JournalInput {
  const uniqueMonths = input.publicationMonths
    ? Array.from(new Set(input.publicationMonths))
        .map((m) => Math.trunc(m))
        .filter((m) => m >= 1 && m <= 12)
        .sort((a, b) => a - b)
        .slice(0, FIELD_LIMITS.monthsMax)
    : [];

  const normalizedMonths = uniqueMonths.length > 0 ? uniqueMonths : null;

  const normalizedApc =
    input.apcAmount === null || input.apcAmount === undefined || Number.isNaN(input.apcAmount)
      ? null
      : Math.max(0, Math.min(FIELD_LIMITS.apcMax, Number(input.apcAmount)));

  const normalizedCurrency: ApcCurrency =
    normalizedApc === null
      ? input.apcCurrency === 'USD'
        ? 'USD'
        : input.apcCurrency === 'IDR'
          ? 'IDR'
          : null
      : input.apcCurrency === 'USD'
        ? 'USD'
        : 'IDR';

  const pub = emptyToNull(input.publisher);
  const issn = normalizeEIssn(input.eIssn);
  const accDate = emptyToNull(input.accreditationValidUntil);
  const edName = emptyToNull(input.editorName);
  const edEmail = emptyToNull(input.editorEmail);
  const edPhone = emptyToNull(input.editorPhone);
  const apcNote = emptyToNull(input.apcNote);
  const webUrl = normalizeUrl(input.websiteUrl);
  const sintaUrl = normalizeUrl(input.sintaUrl);
  const tplUrl = normalizeUrl(input.templateUrl);
  const verifDate = emptyToNull(input.lastVerifiedAt);

  return {
    name: (input.name ?? '').trim().slice(0, FIELD_LIMITS.nameMax),
    publisher: pub ? pub.slice(0, FIELD_LIMITS.publisherMax) : null,
    eIssn: issn ? issn.slice(0, FIELD_LIMITS.eIssnMax) : null,
    type: JOURNAL_TYPES.includes(input.type) ? input.type : 'Penelitian',
    field: JOURNAL_FIELDS.includes(input.field) ? input.field : 'Umum',
    sintaRank: normalizeSintaRank(input.sintaRank),
    accreditationValidUntil: accDate ? accDate.slice(0, FIELD_LIMITS.dateMax) : null,
    publicationFrequencyPerYear:
      input.publicationFrequencyPerYear !== null &&
      input.publicationFrequencyPerYear !== undefined &&
      !Number.isNaN(input.publicationFrequencyPerYear) &&
      input.publicationFrequencyPerYear >= 1
        ? Math.min(FIELD_LIMITS.freqMax, Math.trunc(input.publicationFrequencyPerYear))
        : null,
    publicationMonths: normalizedMonths,
    editorName: edName ? edName.slice(0, FIELD_LIMITS.editorNameMax) : null,
    editorEmail: edEmail ? edEmail.slice(0, FIELD_LIMITS.editorEmailMax) : null,
    editorPhone: edPhone ? edPhone.slice(0, FIELD_LIMITS.editorPhoneMax) : null,
    apcAmount: normalizedApc,
    apcCurrency: normalizedCurrency,
    apcNote: apcNote ? apcNote.slice(0, FIELD_LIMITS.apcNoteMax) : null,
    websiteUrl: webUrl ? webUrl.slice(0, FIELD_LIMITS.urlMax) : null,
    sintaUrl: sintaUrl ? sintaUrl.slice(0, FIELD_LIMITS.urlMax) : null,
    templateUrl: tplUrl ? tplUrl.slice(0, FIELD_LIMITS.urlMax) : null,
    lastVerifiedAt: verifDate ? verifDate.slice(0, FIELD_LIMITS.dateMax) : null,
    isSample: Boolean(input.isSample),
  };
}

export const CSV_HEADERS = [
  'name',
  'publisher',
  'eIssn',
  'type',
  'field',
  'sintaRank',
  'accreditationValidUntil',
  'publicationFrequencyPerYear',
  'publicationMonths',
  'editorName',
  'editorEmail',
  'editorPhone',
  'apcAmount',
  'apcCurrency',
  'apcNote',
  'websiteUrl',
  'sintaUrl',
  'templateUrl',
  'lastVerifiedAt',
  'isSample',
] as const;

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportJournalsToCsv(journals: JournalRecord[]): string {
  const rows = [
    CSV_HEADERS.join(','),
    ...journals.map((j) =>
      CSV_HEADERS.map((key) => {
        if (key === 'publicationMonths') {
          return escapeCsvCell(j.publicationMonths ? j.publicationMonths.join(';') : '');
        }
        return escapeCsvCell(j[key]);
      }).join(','),
    ),
  ];
  return `\uFEFF${rows.join('\r\n')}`;
}

export function buildCsvTemplate(): string {
  const sampleRow = [
    'CONTOH - Nama Jurnal',
    'Nama Penerbit',
    '0000-0000',
    'Penelitian',
    'Kesehatan Masyarakat',
    '2',
    '2028-12-31',
    '2',
    '3;9',
    'Nama Editor',
    'editor@example.org',
    '',
    '500000',
    'IDR',
    'Biaya publikasi (contoh)',
    '',
    '',
    '',
    '2026-12-01',
    'true',
  ].map(escapeCsvCell);
  return `\uFEFF${CSV_HEADERS.join(',')}\r\n${sampleRow.join(',')}`;
}

export function downloadTextFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

/** RFC 4180 CSV parser supporting quoted commas & newlines */
function parseCsvRows(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

export type CsvDetectedFormat = 'standard' | 'sinta_scraper';

export interface CsvParsedItem {
  rowNumber: number;
  data: JournalInput;
  issues: ValidationIssue[];
  errors: string[];
}

export interface CsvParseResult {
  items: CsvParsedItem[];
  headerError?: string;
  detectedFormat?: CsvDetectedFormat;
  rawRowCount?: number;
  mergedRowCount?: number;
}

const SINTA_PROFILE_URL_RE =
  /^https?:\/\/sinta\.(?:kemdikbud|kemdiktisaintek|ristekbrin|ristekdikti)\.go\.id\/journals\/(?:profile\/\d+|detail(?:\?|$))/i;

const GENERIC_OR_INDEX_HOST_RE =
  /(?:^|\.)(?:scholar\.google\.[a-z.]+|garuda\.(?:kemdikbud|kemdiktisaintek|ristekbrin|ristekdikti)\.go\.id|portalgaruda\.org|arjuna\.(?:kemdikbud|kemdiktisaintek|ristekbrin|ristekdikti)\.go\.id|rama\.(?:kemdikbud|kemdiktisaintek|ristekbrin|ristekdikti)\.go\.id|bima\.(?:kemdikbud|kemdiktisaintek|ristekbrin|ristekdikti)\.go\.id|pddikti\.(?:kemdikbud|kemdiktisaintek|ristekbrin|ristekdikti)\.go\.id|scopus\.com|onesearch\.id|semanticscholar\.org|dimensions\.ai|researchgate\.net|academia\.edu|facebook\.com|instagram\.com|twitter\.com|x\.com|youtube\.com|linkedin\.com|whatsapp\.com|wa\.me|t\.me|moraref\.kemenag\.go\.id)$/i;

const SINTA_ANY_HOST_RE =
  /(?:^|\.)sinta\.(?:kemdikbud|kemdiktisaintek|ristekbrin|ristekdikti)\.go\.id$/i;

const IMAGE_EXT_RE = /\.(?:png|jpe?g|gif|svg|webp|ico|bmp)(?:[?#].*)?$/i;

const METADATA_ONLY_LINE_RE =
  /^(?:(?:e|p)\s*[-–]?\s*issn|issn|subject\s*area|bidang|focus|scope|accredit(?:ed|ation)?|history\s*accreditation|terakreditasi|peringkat|sinta\s*[1-6]|s\s*[1-6]\s*accredited|s\s*[1-6]|impact(?:\s*factor)?|h\s*5?\s*[-_]?\s*index|citations?|sitasi|google\s*scholar|garuda|scopus|doaj|crossref|doi|indexed|editor\s*url|website(?:\s*url)?|journal\s*url|link\s*jurnal|ojs|homepage|template(?:\s*naskah)?|author\s*guidelines|publisher|penerbit|affiliation|afiliasi)\b/i;

const PUBLISHER_HINT_RE =
  /\b(?:universitas|university|institut|institute|politeknik|poltekkes|stikes|stie|stkip|sekolah\s+tinggi|akademi|fakultas|faculty|jurusan|prodi|program\s+studi|departemen|department|lppm|yayasan|perkumpulan|asosiasi|ikatan|persatuan|himpunan|perhimpunan|organisasi|kementerian|kemenkes|dinas|badan|balai|pusat|lembaga|rumah\s+sakit|rsud|rsup|penerbit|press|publishing|publisher|cv\.|pt\.)\b/i;

const PENGABDIAN_HINT_RE =
  /\b(?:pengabdian|abdimas|abmas|pkm|community\s+(?:service|engagement|development|empowerment|dedication)|pemberdayaan\s+masyarakat|khidmat|darma\s+masyarakat)\b/i;

const SUBJECT_FIELD_RULES: Array<{ field: JournalField; pattern: RegExp }> = [
  {
    field: 'Keperawatan',
    pattern: /\b(?:keperawatan|nursing|nurse|ners)\b/i,
  },
  {
    field: 'Kebidanan',
    pattern: /\b(?:kebidanan|midwifery|midwife|bidan|maternal\s+health)\b/i,
  },
  {
    field: 'Gizi',
    pattern: /\b(?:gizi|nutrition|nutritional|dietetic|dietetika|food\s+and\s+nutrition)\b/i,
  },
  {
    field: 'Farmasi',
    pattern:
      /\b(?:farmasi|pharmacy|pharmaceutical|farmakologi|pharmacology|apoteker|herbal\s+medicine|drug\s+(?:delivery|research|development)|medicinal\s+chemistry)\b/i,
  },
  {
    field: 'Kesehatan Lingkungan',
    pattern:
      /\b(?:kesehatan\s+lingkungan|environmental\s+health|sanitasi|sanitation|hygiene|higiene|kesling)\b/i,
  },
  {
    field: 'Kesehatan Masyarakat',
    pattern:
      /\b(?:kesehatan\s+masyarakat|public\s+health|epidemiolog|biostatistik|biostatistics|promosi\s+kesehatan|health\s+promotion|health\s+policy|kebijakan\s+kesehatan|keselamatan\s+dan\s+kesehatan\s+kerja|occupational\s+health|health\s+administration|health\s+management|kesehatan\s+reproduksi|reproductive\s+health|kesmas)\b/i,
  },
  {
    field: 'Kedokteran',
    pattern:
      /\b(?:kedokteran|medicine|medical|clinical|klinis|surgery|bedah|pediatr|obstetr|gynecolog|kardiolog|cardiolog|neurolog|psikiatr|psychiatr|radiolog|patolog|patholog|anestesi|anaesthes|dentistry|dental|kedokteran\s+gigi|biomed|biomedical|anatomy|anatomi|histolog|fisiolog|physiolog|dermatolog|ophthalmolog|orthoped|urolog|oncolog)\b/i,
  },
];

function isWebScraperSintaHeaders(headers: string[]): boolean {
  const norm = headers.map((h) => normalizeHeaderKey(h));
  const hasOrder = norm.includes('webscraperorder');
  const hasDataCols = headers.some((h) => /^data\d*$/i.test(h.trim()));
  return hasOrder && hasDataCols;
}

function getScraperOrderParts(orderRaw: string): {
  exactId: string;
  groupPrefix: string;
  scrapePrefix: string;
} {
  const trimmed = orderRaw.trim();
  if (!trimmed) {
    return { exactId: '', groupPrefix: '', scrapePrefix: '' };
  }
  const dotIdx = trimmed.indexOf('.');
  const withoutDot = dotIdx >= 0 ? trimmed.slice(0, dotIdx) : trimmed;
  const dashParts = withoutDot.split('-').filter(Boolean);
  const scrapePrefix = dashParts.length > 0 ? dashParts[0] : withoutDot;
  const groupPrefix =
    dashParts.length >= 3 ? `${dashParts[0]}-${dashParts[1]}` : withoutDot;
  return {
    exactId: trimmed,
    groupPrefix,
    scrapePrefix,
  };
}

function isUrlLikeToken(value: string): boolean {
  const t = value.trim();
  if (!t || /\s/.test(t)) return false;
  if (/^https?:\/\//i.test(t) || t.startsWith('//')) return true;
  if (/^www\.[a-z0-9-]+\.[a-z]{2,}/i.test(t)) return true;
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+\/(?:.*)?$/i.test(t);
}

function isIgnoredScraperHeader(header: string): boolean {
  const norm = normalizeHeaderKey(header);
  return (
    norm === 'webscraperorder' ||
    norm === 'webscraperstarturl' ||
    norm.startsWith('pagination') ||
    norm === 'image' ||
    norm === 'imagesrc' ||
    norm === 'img' ||
    norm === 'imgsrc'
  );
}

function classifyScraperUrl(
  rawValue: string,
  headerHint: string,
  labelHint: string,
  startUrls: Set<string>,
): { kind: 'sinta' | 'template' | 'website'; url: string } | null {
  const normalized = normalizeUrl(rawValue);
  if (!normalized || !isSafeHttpUrl(normalized)) return null;
  if (normalized.length > FIELD_LIMITS.urlMax) return null;
  if (IMAGE_EXT_RE.test(normalized)) return null;

  const canonical = normalized.replace(/\/+$/, '').toLowerCase();
  if (startUrls.has(canonical)) return null;

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname.toLowerCase().replace(/\/+$/, '');
  const context = `${headerHint} ${labelHint}`.toLowerCase();

  // SINTA host: only keep actual journal profile/detail URLs
  if (SINTA_ANY_HOST_RE.test(host)) {
    if (SINTA_PROFILE_URL_RE.test(normalized)) {
      return { kind: 'sinta', url: normalized };
    }
    return null;
  }

  // Filter out generic index/aggregator/social hosts
  if (GENERIC_OR_INDEX_HOST_RE.test(host)) {
    return null;
  }

  // Filter out bare generic index roots like doi.org / crossref.org / kemdikbud.go.id / doaj.org
  if (
    (/(?:^|\.)(?:doi\.org|dx\.doi\.org|crossref\.org|doaj\.org|kemdikbud\.go\.id|kemdiktisaintek\.go\.id|ristekbrin\.go\.id|ristekdikti\.go\.id)$/i.test(
      host,
    ) &&
      (path === '' || path === '/journals' || path === '/search' || path === '/toc')) ||
    (context.includes('doi') && /(?:^|\.)doi\.org$/i.test(host))
  ) {
    return null;
  }

  // Filter out pure pagination/listing URLs
  if (/\/journals\/?$/i.test(path) && parsed.searchParams.has('page')) {
    return null;
  }

  if (/\b(?:template|guideline|petunjuk|format\s+naskah)\b/i.test(context)) {
    return { kind: 'template', url: normalized };
  }

  return { kind: 'website', url: normalized };
}

function extractUrlsFromText(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s"'<>|;,)]+/gi) ?? [];
  return matches.map((m) => m.replace(/[.)]+$/, ''));
}

function mapSubjectAreaToField(
  subjectArea: string | null,
  journalName: string,
): JournalField {
  if (subjectArea) {
    for (const rule of SUBJECT_FIELD_RULES) {
      if (rule.pattern.test(subjectArea)) {
        return rule.field;
      }
    }
  }
  if (journalName) {
    for (const rule of SUBJECT_FIELD_RULES) {
      if (rule.pattern.test(journalName)) {
        return rule.field;
      }
    }
  }
  return 'Umum';
}

function extractSintaRankFromText(text: string): SintaRank | null {
  const accredited = /\bs\s*([1-6])\s*(?:[-–]?\s*accredited|terakreditasi)\b/i.exec(text);
  if (accredited) return Number(accredited[1]) as SintaRank;
  const sintaLabel = /\bsinta\s*[-:]?\s*([1-6])\b/i.exec(text);
  if (sintaLabel) return Number(sintaLabel[1]) as SintaRank;
  const standalone = /^(?:s\s*([1-6])|([1-6]))$/i.exec(text.trim());
  if (standalone) return Number(standalone[1] || standalone[2]) as SintaRank;
  return null;
}

function extractEIssnFromText(text: string): string | null {
  const explicit =
    /\be\s*[-–]?\s*issn\s*[:=]?\s*([0-9]{4}\s*[-–]?\s*[0-9]{3}[0-9Xx])\b/i.exec(text);
  if (explicit) {
    return normalizeEIssn(explicit[1].replace(/[–]/g, '-'));
  }
  return null;
}

function stripLabeledMetadata(text: string): string {
  return text
    .replace(/(?:e|p)\s*[-–]?\s*issn\s*[:=]?\s*[0-9Xx\-–\s]*/gi, ' ')
    .replace(/\bsubject\s*area\s*[:=]?\s*/gi, ' ')
    .replace(/\b(?:publisher|penerbit)\s*[:=]?\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isPureMetadataSegment(segment: string): boolean {
  const t = segment.trim();
  if (!t) return true;
  if (isUrlLikeToken(t)) return true;
  if (/^https?:\/\//i.test(t)) return true;
  if (PLACEHOLDER_URL_VALUES.has(t.toLowerCase())) return true;
  if (METADATA_ONLY_LINE_RE.test(t)) return true;
  if (/^[0-9]{4}-[0-9]{3}[0-9Xx]$/.test(t)) return true;
  if (/^[0-9.,\s%+-]+$/.test(t)) return true;
  if (/^(?:s\s*[1-6]|sinta\s*[1-6])$/i.test(t)) return true;
  return false;
}

function parseLabeledSegments(tokens: Array<{ header: string; text: string }>): {
  lines: string[];
  eIssn: string | null;
  subjectArea: string | null;
  publisher: string | null;
  sintaRank: SintaRank | null;
  editorEmail: string | null;
  typeHint: JournalType | null;
  hasExplicitJournalNameCandidate: boolean;
} {
  const lines: string[] = [];
  let eIssn: string | null = null;
  let subjectArea: string | null = null;
  let publisher: string | null = null;
  let sintaRank: SintaRank | null = null;
  let editorEmail: string | null = null;
  let typeHint: JournalType | null = null;
  let hasExplicitJournalNameCandidate = false;

  for (const token of tokens) {
    const rawParts = token.text
      .split(/[\r\n]+|\s*\|\s*/)
      .map((p) => p.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    for (const part of rawParts) {
      lines.push(part);
    }
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const nextLine = i + 1 < lines.length ? lines[i + 1] : '';

    if (!eIssn) {
      const inlineEIssn = extractEIssnFromText(line);
      if (inlineEIssn) {
        eIssn = inlineEIssn;
      } else if (/^e\s*[-–]?\s*issn\s*[:=]?$/i.test(line) && nextLine) {
        const cleanedNext = nextLine.replace(/[–]/g, '-').trim();
        if (/^[0-9]{4}\s*-?\s*[0-9]{3}[0-9Xx]$/.test(cleanedNext)) {
          eIssn = normalizeEIssn(cleanedNext);
        }
      }
    }

    if (!sintaRank) {
      const rank = extractSintaRankFromText(line);
      if (rank !== null) sintaRank = rank;
    }

    if (!subjectArea) {
      const subInline = /^subject\s*area\s*[:=]\s*(.+)$/i.exec(line);
      if (subInline) {
        const candidate = subInline[1]
          .replace(/\b(?:s\s*[1-6]\s*accredited|accredited|impact|h5[-_\s]?index|citations?|google\s*scholar|garuda|editor\s*url)\b.*$/i, '')
          .trim();
        if (candidate && !PLACEHOLDER_URL_VALUES.has(candidate.toLowerCase())) {
          subjectArea = candidate;
        }
      } else if (/^subject\s*area\s*[:=]?$/i.test(line) && nextLine && !isPureMetadataSegment(nextLine)) {
        subjectArea = nextLine;
      }
    }

    if (!publisher) {
      const pubInline = /^(?:publisher|penerbit)\s*[:=]\s*(.+)$/i.exec(line);
      if (pubInline) {
        const val = emptyToNull(pubInline[1]);
        if (val && !PLACEHOLDER_URL_VALUES.has(val.toLowerCase())) {
          publisher = val;
        }
      } else if (
        /^(?:publisher|penerbit)\s*[:=]?$/i.test(line) &&
        nextLine &&
        !isPureMetadataSegment(nextLine)
      ) {
        publisher = nextLine;
      }
    }

    if (!editorEmail) {
      const emailMatch = /([^\s@"'<>]+@[^\s@"'<>]+\.[^\s@"'<>]+)/.exec(line);
      if (emailMatch && FIELD_PATTERNS.email.test(emailMatch[1])) {
        editorEmail = emailMatch[1];
      }
    }

    if (
      !typeHint &&
      /^(?:jenis|type)\s*[:=]?\s*(penelitian|pengabdian)\b/i.test(line)
    ) {
      typeHint = /pengabdian/i.test(line) ? 'Pengabdian' : 'Penelitian';
    }
  }

  for (const token of tokens) {
    const normHeader = normalizeHeaderKey(token.header);
    if (normHeader.includes('href') || normHeader.includes('url') || normHeader.includes('link')) {
      continue;
    }
    const rawParts = token.text
      .split(/[\r\n]+|\s*\|\s*/)
      .map((p) => p.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    for (const part of rawParts) {
      if (
        !isPureMetadataSegment(part) &&
        part.length >= FIELD_LIMITS.nameMin &&
        !PUBLISHER_HINT_RE.test(part)
      ) {
        hasExplicitJournalNameCandidate = true;
        break;
      }
      if (!isPureMetadataSegment(part) && /\b(?:jurnal|journal|buletin|bulletin|majalah|media|archives|review)\b/i.test(part)) {
        hasExplicitJournalNameCandidate = true;
        break;
      }
    }
    if (hasExplicitJournalNameCandidate) break;
  }

  return {
    lines,
    eIssn,
    subjectArea,
    publisher,
    sintaRank,
    editorEmail,
    typeHint,
    hasExplicitJournalNameCandidate,
  };
}

function parseWebScraperSintaCsv(headers: string[], dataRows: string[][]): CsvParseResult {
  const startUrlIdx = headers.findIndex((h) => normalizeHeaderKey(h) === 'webscraperstarturl');
  const orderIdx = headers.findIndex((h) => normalizeHeaderKey(h) === 'webscraperorder');

  const startUrls = new Set<string>();
  if (startUrlIdx >= 0) {
    for (const r of dataRows) {
      const val = r[startUrlIdx]?.trim();
      if (val) {
        const norm = normalizeUrl(val);
        if (norm) startUrls.add(norm.replace(/\/+$/, '').toLowerCase());
      }
    }
  }

  interface ScraperRow {
    rowNumber: number;
    cells: string[];
    order: ReturnType<typeof getScraperOrderParts>;
    nonEmptyDataTokens: Array<{ colIdx: number; header: string; text: string }>;
    isMetadataOnly: boolean;
    hasAnyContent: boolean;
  }

  const parsedRows: ScraperRow[] = [];

  for (let i = 0; i < dataRows.length; i += 1) {
    const row = dataRows[i];
    const orderRaw = orderIdx >= 0 && orderIdx < row.length ? row[orderIdx] : '';
    const order = getScraperOrderParts(orderRaw);

    const tokens: Array<{ colIdx: number; header: string; text: string }> = [];
    for (let c = 0; c < headers.length; c += 1) {
      const h = headers[c];
      if (isIgnoredScraperHeader(h)) continue;
      const text = c < row.length ? row[c].trim() : '';
      if (!text) continue;
      tokens.push({ colIdx: c, header: h, text });
    }

    if (tokens.length === 0) continue;

    // Check if row only carries metadata/links (continuation fragment) rather than a new journal entry
    const textTokens = tokens.filter((t) => {
      const nh = normalizeHeaderKey(t.header);
      return !nh.includes('href');
    });
    const hasTitleLikeText = textTokens.some((t) => {
      const parts = t.text
        .split(/[\r\n]+|\s*\|\s*/)
        .map((p) => p.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      return parts.some((p) => {
        if (isPureMetadataSegment(p)) return false;
        if (p.length < 4) return false;
        if (/^data$/i.test(t.header.trim())) return true;
        return /\b(?:jurnal|journal|buletin|bulletin|majalah|media|archives|review|annals)\b/i.test(p);
      });
    });

    const primaryColIdx = headers.findIndex((h) => /^data$/i.test(h.trim()));
    const primaryCellVal =
      primaryColIdx >= 0 && primaryColIdx < row.length ? row[primaryColIdx].trim() : '';
    const primaryLooksMetadata =
      !primaryCellVal ||
      primaryCellVal
        .split(/[\r\n]+|\s*\|\s*/)
        .map((p) => p.trim())
        .filter(Boolean)
        .every((p) => isPureMetadataSegment(p));

    const isMetadataOnly = !hasTitleLikeText && primaryLooksMetadata;

    parsedRows.push({
      rowNumber: i + 2,
      cells: row,
      order,
      nonEmptyDataTokens: tokens,
      isMetadataOnly,
      hasAnyContent: tokens.length > 0,
    });
  }

  // Merge continuation rows belonging to the same prefix ID
  interface ScraperGroup {
    rowNumber: number;
    groupPrefix: string;
    scrapePrefix: string;
    tokens: Array<{ header: string; text: string }>;
    rowsMerged: number;
  }

  const groups: ScraperGroup[] = [];
  const groupByExact = new Map<string, ScraperGroup>();
  const groupByHierarchical = new Map<string, ScraperGroup>();

  for (const sRow of parsedRows) {
    const { exactId, groupPrefix, scrapePrefix } = sRow.order;

    // 1. Exact same web_scraper_order ID or hierarchical child (e.g. 1798089751-1 & 1798089751-1-2)
    let targetGroup: ScraperGroup | undefined;
    if (exactId && groupByExact.has(exactId)) {
      targetGroup = groupByExact.get(exactId);
    } else if (groupPrefix && groupByHierarchical.has(groupPrefix) && exactId !== groupPrefix) {
      targetGroup = groupByHierarchical.get(groupPrefix);
    } else if (!exactId && groups.length > 0 && sRow.isMetadataOnly) {
      // Continuation row with empty web_scraper_order
      targetGroup = groups[groups.length - 1];
    } else if (
      scrapePrefix &&
      groups.length > 0 &&
      groups[groups.length - 1].scrapePrefix === scrapePrefix &&
      sRow.isMetadataOnly
    ) {
      // Same scrape batch prefix (e.g. 1798089751-1 followed by metadata-only 1798089751-2)
      targetGroup = groups[groups.length - 1];
    }

    if (targetGroup) {
      for (const tok of sRow.nonEmptyDataTokens) {
        targetGroup.tokens.push({ header: tok.header, text: tok.text });
      }
      targetGroup.rowsMerged += 1;
      if (exactId) groupByExact.set(exactId, targetGroup);
      if (groupPrefix && !groupByHierarchical.has(groupPrefix)) {
        groupByHierarchical.set(groupPrefix, targetGroup);
      }
    } else {
      const newGroup: ScraperGroup = {
        rowNumber: sRow.rowNumber,
        groupPrefix,
        scrapePrefix,
        tokens: sRow.nonEmptyDataTokens.map((t) => ({ header: t.header, text: t.text })),
        rowsMerged: 1,
      };
      groups.push(newGroup);
      if (exactId) groupByExact.set(exactId, newGroup);
      if (groupPrefix) groupByHierarchical.set(groupPrefix, newGroup);
    }
  }

  let mergedRowCount = 0;
  const items: CsvParsedItem[] = [];

  for (const group of groups) {
    if (group.rowsMerged > 1) {
      mergedRowCount += group.rowsMerged - 1;
    }

    const parsed = parseLabeledSegments(group.tokens);

    // Check explicit column headers for overrides (e.g. e_issn, subject_area, publisher, sinta_rank)
    let headerEIssn: string | null = null;
    let headerSubjectArea: string | null = null;
    let headerPublisher: string | null = null;
    let headerSintaRank: SintaRank | null = null;
    let headerName: string | null = null;
    let headerType: JournalType | null = null;

    // Pair text tokens with adjacent `-href` / label context for URL classification
    const sintaUrls: string[] = [];
    const templateUrls: string[] = [];
    const websiteUrlsPrimary: string[] = []; // explicit website/editor/journal URLs
    const websiteUrlsFallback: string[] = []; // any other clean non-index URL

    const labelByBaseHeader = new Map<string, string>();
    for (const tok of group.tokens) {
      const h = tok.header.trim();
      if (!/[-_]href$/i.test(h)) {
        const base = normalizeHeaderKey(h);
        const existingLabel = labelByBaseHeader.get(base) ?? '';
        labelByBaseHeader.set(base, `${existingLabel} ${tok.text}`.trim());
      }
    }

    for (const tok of group.tokens) {
      const h = tok.header.trim();
      const nh = normalizeHeaderKey(h);
      const isHrefCol = /[-_]href$/i.test(h);
      const baseKey = normalizeHeaderKey(h.replace(/[-_]href$/i, ''));
      const labelHint = isHrefCol ? labelByBaseHeader.get(baseKey) ?? '' : tok.text;

      // Collect URLs from direct cell values and embedded URLs in text
      const candidateUrls: string[] = [];
      if (isHrefCol || isUrlLikeToken(tok.text)) {
        candidateUrls.push(tok.text);
      } else {
        candidateUrls.push(...extractUrlsFromText(tok.text));
      }

      for (const rawUrl of candidateUrls) {
        const classified = classifyScraperUrl(rawUrl, h, labelHint, startUrls);
        if (!classified) continue;
        if (classified.kind === 'sinta') {
          sintaUrls.push(classified.url);
        } else if (classified.kind === 'template') {
          templateUrls.push(classified.url);
        } else {
          const ctx = `${h} ${labelHint}`.toLowerCase();
          if (/\b(?:website|web\s*jurnal|editor|ojs|homepage|journal\s*url|link\s*jurnal)\b/i.test(ctx)) {
            websiteUrlsPrimary.push(classified.url);
          } else {
            websiteUrlsFallback.push(classified.url);
          }
        }
      }

      if (isHrefCol) continue;

      if (!headerName && /^(?:name|namajurnal|journalname|title|judul)$/.test(nh)) {
        headerName = emptyToNull(tok.text.replace(/\s+/g, ' '));
      } else if (!headerEIssn && /^(?:eissn|electronicissn)$/.test(nh)) {
        headerEIssn = extractEIssnFromText(`E-ISSN: ${tok.text}`) ?? normalizeEIssn(tok.text);
      } else if (!headerSubjectArea && /^(?:subjectarea|subject|bidang)$/.test(nh)) {
        headerSubjectArea = emptyToNull(tok.text.replace(/\s+/g, ' '));
      } else if (!headerPublisher && /^(?:publisher|penerbit|affiliation|afiliasi)$/.test(nh)) {
        headerPublisher = emptyToNull(tok.text.replace(/\s+/g, ' '));
      } else if (!headerSintaRank && /^(?:sintarank|sinta|rank|peringkat|accreditation)$/.test(nh)) {
        headerSintaRank = extractSintaRankFromText(tok.text);
      } else if (!headerType && /^(?:type|jenis)$/.test(nh)) {
        if (/pengabdian/i.test(tok.text)) headerType = 'Pengabdian';
        else if (/penelitian/i.test(tok.text)) headerType = 'Penelitian';
      }
    }

    // Extract journal name & publisher from unlabeled lines (data, data2..data20)
    const candidateTextLines: string[] = [];
    for (const line of parsed.lines) {
      if (isPureMetadataSegment(line)) continue;
      if (PLACEHOLDER_URL_VALUES.has(line.toLowerCase())) continue;
      if (/^https?:\/\//i.test(line)) continue;
      const cleanedLine = stripLabeledMetadata(line);
      if (cleanedLine.length < FIELD_LIMITS.nameMin) continue;
      if (isPureMetadataSegment(cleanedLine)) continue;
      candidateTextLines.push(cleanedLine);
    }

    // Deduplicate candidate lines preserving order
    const uniqueCandidates: string[] = [];
    for (const line of candidateTextLines) {
      const key = line.toLowerCase();
      if (!uniqueCandidates.some((c) => c.toLowerCase() === key)) {
        uniqueCandidates.push(line);
      }
    }

    let journalName = headerName ?? '';
    if (!journalName) {
      // Prefer a line explicitly naming a journal, else first non-publisher line, else first candidate
      const journalLike = uniqueCandidates.find((l) =>
        /\b(?:jurnal|journal|buletin|bulletin|majalah|media|archives|review|annals|proceedings|prosiding)\b/i.test(
          l,
        ),
      );
      const nonPub = uniqueCandidates.find((l) => !PUBLISHER_HINT_RE.test(l));
      journalName = journalLike ?? nonPub ?? uniqueCandidates[0] ?? '';
    }

    let publisher = headerPublisher ?? parsed.publisher;
    if (!publisher) {
      const nameLower = journalName.toLowerCase();
      const pubCandidates = uniqueCandidates.filter(
        (l) => l.toLowerCase() !== nameLower && l !== parsed.subjectArea,
      );
      const explicitPub = pubCandidates.find((l) => PUBLISHER_HINT_RE.test(l));
      publisher = explicitPub ?? pubCandidates[0] ?? null;
    }

    // E-ISSN priority strictly; if empty/missing, keep null (never substitute P-ISSN)
    const eIssn = headerEIssn ?? parsed.eIssn ?? null;
    const finalEIssn =
      eIssn && FIELD_PATTERNS.eIssn.test(eIssn.trim()) ? eIssn.trim() : null;

    const subjectArea = headerSubjectArea ?? parsed.subjectArea ?? null;
    const sintaRank = headerSintaRank ?? parsed.sintaRank ?? null;
    const field = mapSubjectAreaToField(subjectArea, journalName);

    const type: JournalType =
      headerType ??
      parsed.typeHint ??
      (PENGABDIAN_HINT_RE.test(`${journalName} ${subjectArea ?? ''}`)
        ? 'Pengabdian'
        : 'Penelitian');

    const websiteUrl = websiteUrlsPrimary[0] ?? websiteUrlsFallback[0] ?? null;
    const sintaUrl = sintaUrls[0] ?? null;
    const templateUrl = templateUrls[0] ?? null;

    const rawData: JournalInput = {
      name: journalName.slice(0, FIELD_LIMITS.nameMax),
      publisher: publisher ? publisher.slice(0, FIELD_LIMITS.publisherMax) : null,
      eIssn: finalEIssn,
      type,
      field,
      sintaRank,
      accreditationValidUntil: null,
      publicationFrequencyPerYear: null,
      publicationMonths: null,
      editorName: null,
      editorEmail: parsed.editorEmail,
      editorPhone: null,
      apcAmount: null,
      apcCurrency: null,
      apcNote: null,
      websiteUrl,
      sintaUrl,
      templateUrl,
      lastVerifiedAt: null,
      isSample: false,
    };

    const issues: ValidationIssue[] = [];
    if (!rawData.name || rawData.name.trim().length < FIELD_LIMITS.nameMin) {
      issues.push({
        column: 'name',
        reason: `Nama jurnal tidak terdeteksi (minimal ${FIELD_LIMITS.nameMin} karakter).`,
      });
    }
    if (rawData.sintaRank === null) {
      issues.push({
        column: 'sintaRank',
        reason: 'Peringkat SINTA (S1–S6 Accredited) tidak ditemukan atau tidak valid.',
      });
    }

    const extraIssues = validateJournalInputDetailed(rawData);
    for (const extra of extraIssues) {
      if (!issues.some((i) => i.column === extra.column)) {
        issues.push(extra);
      }
    }

    const data = sanitizeJournalPayload(rawData);

    items.push({
      rowNumber: group.rowNumber,
      data,
      issues,
      errors: issues.map((i) => `${i.column}: ${i.reason}`),
    });
  }

  return {
    items,
    detectedFormat: 'sinta_scraper',
    rawRowCount: dataRows.length,
    mergedRowCount,
  };
}

export function parseCsvToJournals(csvText: string): CsvParseResult {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    return {
      items: [],
      headerError: 'File CSV kosong atau tidak memiliki baris data di bawah header.',
    };
  }

  const headers = rows[0].map((h) => h.trim());
  const hasAllStandardRequired = REQUIRED_CSV_COLUMNS.every((col) => headers.includes(col));

  // Auto-detect Web Scraper SINTA CSV format when standard required columns are absent
  if (!hasAllStandardRequired && isWebScraperSintaHeaders(headers)) {
    return parseWebScraperSintaCsv(headers, rows.slice(1));
  }

  const normalizedHeaderMap = new Map<string, number>();
  headers.forEach((h, i) => {
    const key = normalizeHeaderKey(h);
    if (key && !normalizedHeaderMap.has(key)) {
      normalizedHeaderMap.set(key, i);
    }
  });

  const missingRequired = REQUIRED_CSV_COLUMNS.filter((col) => !headers.includes(col));
  if (missingRequired.length > 0) {
    return {
      items: [],
      headerError: `Header CSV wajib belum lengkap. Kolom yang kurang: ${missingRequired.join(', ')}. Unduh template CSV atau gunakan file ekspor Web Scraper SINTA.`,
    };
  }

  const indexOf = (col: string) => headers.indexOf(col);
  const getCell = (row: string[], col: string) => {
    const idx = indexOf(col);
    return idx >= 0 && idx < row.length ? row[idx].trim() : '';
  };
  const getCellWithAliases = (row: string[], aliases: readonly string[]) => {
    for (const alias of aliases) {
      const exactIdx = headers.indexOf(alias);
      if (exactIdx >= 0 && exactIdx < row.length) {
        const val = row[exactIdx].trim();
        if (val !== '') return val;
      }
      const normIdx = normalizedHeaderMap.get(normalizeHeaderKey(alias));
      if (normIdx !== undefined && normIdx < row.length) {
        const val = row[normIdx].trim();
        if (val !== '') return val;
      }
    }
    return '';
  };

  const items: CsvParsedItem[] = rows.slice(1).map((row, idx) => {
    const issues: ValidationIssue[] = [];

    // 1. Required: name
    const rawName = getCell(row, 'name');
    if (rawName.length < FIELD_LIMITS.nameMin) {
      issues.push({
        column: 'name',
        reason: `Wajib diisi minimal ${FIELD_LIMITS.nameMin} karakter.`,
      });
    } else if (rawName.length > FIELD_LIMITS.nameMax) {
      issues.push({
        column: 'name',
        reason: `Maksimal ${FIELD_LIMITS.nameMax} karakter.`,
      });
    }

    // 2. Required: type
    const rawType = getCell(row, 'type');
    let type: JournalType = 'Penelitian';
    if (!rawType) {
      issues.push({
        column: 'type',
        reason: 'Wajib diisi ("Penelitian" atau "Pengabdian").',
      });
    } else {
      const matchedType = JOURNAL_TYPES.find((t) => t.toLowerCase() === rawType.toLowerCase());
      if (!matchedType) {
        issues.push({
          column: 'type',
          reason: `Nilai "${rawType}" tidak valid. Gunakan "Penelitian" atau "Pengabdian".`,
        });
      } else {
        type = matchedType;
      }
    }

    // 3. Required: field
    const rawField = getCell(row, 'field');
    let field: JournalField = 'Umum';
    if (!rawField) {
      issues.push({
        column: 'field',
        reason: 'Wajib diisi sesuai daftar bidang kesehatan.',
      });
    } else {
      const matchedField = JOURNAL_FIELDS.find((f) => f.toLowerCase() === rawField.toLowerCase());
      if (!matchedField) {
        issues.push({
          column: 'field',
          reason: `Nilai "${rawField}" tidak dikenali.`,
        });
      } else {
        field = matchedField;
      }
    }

    // 4. Required: sintaRank (strict integer 1..6)
    const rawSinta = getCell(row, 'sintaRank');
    let sintaRank: SintaRank | null = null;
    if (!rawSinta) {
      issues.push({
        column: 'sintaRank',
        reason: 'Wajib diisi angka bulat 1 sampai 6.',
      });
    } else if (!/^[1-6]$/.test(rawSinta)) {
      issues.push({
        column: 'sintaRank',
        reason: `Nilai "${rawSinta}" tidak valid. Hanya menerima angka bulat 1 sampai 6.`,
      });
    } else {
      sintaRank = Number(rawSinta) as SintaRank;
    }

    // 5. Required: isSample
    const rawSample = getCell(row, 'isSample').toLowerCase();
    let isSample = false;
    if (!rawSample) {
      issues.push({
        column: 'isSample',
        reason: 'Wajib diisi "true" atau "false".',
      });
    } else if (rawSample === 'true' || rawSample === '1' || rawSample === 'ya') {
      isSample = true;
    } else if (rawSample === 'false' || rawSample === '0' || rawSample === 'tidak') {
      isSample = false;
    } else {
      issues.push({
        column: 'isSample',
        reason: `Nilai "${rawSample}" tidak valid. Gunakan "true" atau "false".`,
      });
    }

    // Optional: publicationFrequencyPerYear (empty -> null)
    const rawFreq = getCell(row, 'publicationFrequencyPerYear');
    let publicationFrequencyPerYear: number | null = null;
    if (rawFreq !== '') {
      const parsedFreq = Number(rawFreq);
      if (!Number.isInteger(parsedFreq) || parsedFreq < FIELD_LIMITS.freqMin || parsedFreq > FIELD_LIMITS.freqMax) {
        issues.push({
          column: 'publicationFrequencyPerYear',
          reason: `Nilai "${rawFreq}" tidak valid. Gunakan angka bulat ${FIELD_LIMITS.freqMin}–${FIELD_LIMITS.freqMax} atau kosongkan.`,
        });
      } else {
        publicationFrequencyPerYear = parsedFreq;
      }
    }

    // Optional: publicationMonths (empty -> null)
    const rawMonths = getCell(row, 'publicationMonths');
    let publicationMonths: number[] | null = null;
    if (rawMonths !== '') {
      const tokens = rawMonths.split(/[;|,\s]+/).filter(Boolean);
      const parsedMonths: number[] = [];
      let badMonth: string | null = null;
      for (const tok of tokens) {
        if (!/^(1[0-2]|[1-9])$/.test(tok)) {
          badMonth = tok;
          break;
        }
        parsedMonths.push(Number(tok));
      }
      if (badMonth !== null) {
        issues.push({
          column: 'publicationMonths',
          reason: `Nilai bulan "${badMonth}" tidak valid. Gunakan angka 1–12 dipisah ";" atau kosongkan.`,
        });
      } else if (parsedMonths.length > 0) {
        publicationMonths = Array.from(new Set(parsedMonths)).sort((a, b) => a - b);
      }
    }

    // Optional: apcAmount (empty -> null, NEVER 0)
    const rawApc = getCell(row, 'apcAmount');
    let apcAmount: number | null = null;
    if (rawApc !== '') {
      const cleanedApc = rawApc.replace(/[,\s]/g, '');
      const parsedApc = Number(cleanedApc);
      if (Number.isNaN(parsedApc) || parsedApc < 0 || parsedApc > FIELD_LIMITS.apcMax) {
        issues.push({
          column: 'apcAmount',
          reason: `Nilai "${rawApc}" tidak valid. Gunakan angka >= 0 atau kosongkan jika belum diverifikasi.`,
        });
      } else {
        apcAmount = parsedApc;
      }
    }

    // Optional: apcCurrency (empty -> null unless apcAmount filled)
    const rawCurrency = getCell(row, 'apcCurrency').toUpperCase();
    let apcCurrency: ApcCurrency = null;
    if (rawCurrency !== '') {
      if (rawCurrency === 'IDR' || rawCurrency === 'USD') {
        apcCurrency = rawCurrency;
      } else {
        issues.push({
          column: 'apcCurrency',
          reason: `Nilai "${rawCurrency}" tidak valid. Gunakan "IDR", "USD", atau kosongkan.`,
        });
      }
    } else if (apcAmount !== null) {
      apcCurrency = 'IDR';
    }

    const rawData: JournalInput = {
      name: rawName,
      publisher: emptyToNull(getCell(row, 'publisher')),
      eIssn: normalizeEIssn(getCell(row, 'eIssn')),
      type,
      field,
      sintaRank,
      accreditationValidUntil: emptyToNull(getCell(row, 'accreditationValidUntil')),
      publicationFrequencyPerYear,
      publicationMonths,
      editorName: emptyToNull(getCell(row, 'editorName')),
      editorEmail: emptyToNull(getCell(row, 'editorEmail')),
      editorPhone: emptyToNull(getCell(row, 'editorPhone')),
      apcAmount,
      apcCurrency,
      apcNote: emptyToNull(getCell(row, 'apcNote')),
      websiteUrl: normalizeUrl(getCellWithAliases(row, URL_FIELD_ALIASES.websiteUrl)),
      sintaUrl: normalizeUrl(getCellWithAliases(row, URL_FIELD_ALIASES.sintaUrl)),
      templateUrl: normalizeUrl(getCellWithAliases(row, URL_FIELD_ALIASES.templateUrl)),
      lastVerifiedAt: emptyToNull(getCell(row, 'lastVerifiedAt')),
      isSample,
    };

    // Check remaining optional formats (eIssn, email, dates, urls, max lengths)
    const extraIssues = validateJournalInputDetailed(rawData);
    for (const extra of extraIssues) {
      if (!issues.some((i) => i.column === extra.column)) {
        issues.push(extra);
      }
    }

    const data = sanitizeJournalPayload(rawData);

    return {
      rowNumber: idx + 2,
      data,
      issues,
      errors: issues.map((i) => `${i.column}: ${i.reason}`),
    };
  });

  return {
    items,
    detectedFormat: 'standard',
    rawRowCount: rows.length - 1,
    mergedRowCount: 0,
  };
}
