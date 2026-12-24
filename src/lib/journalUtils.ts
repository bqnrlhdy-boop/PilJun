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

export interface CsvParsedItem {
  rowNumber: number;
  data: JournalInput;
  issues: ValidationIssue[];
  errors: string[];
}

export function parseCsvToJournals(csvText: string): {
  items: CsvParsedItem[];
  headerError?: string;
} {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    return {
      items: [],
      headerError: 'File CSV kosong atau tidak memiliki baris data di bawah header.',
    };
  }

  const headers = rows[0].map((h) => h.trim());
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
      headerError: `Header CSV wajib belum lengkap. Kolom yang kurang: ${missingRequired.join(', ')}. Unduh template CSV untuk format yang benar.`,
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

  return { items };
}
