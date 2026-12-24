import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
  type Timestamp,
} from 'firebase/firestore';
import { SAMPLE_JOURNAL_INPUTS } from '../data/sampleJournals';
import { db, handleFirestoreError, isQuotaExceededError } from '../lib/firebase';
import {
  buildDedupKey,
  emptyToNull,
  isSafeHttpUrl,
  normalizeEIssn,
  normalizeSintaRank,
  normalizeUrl,
  sanitizeJournalPayload,
  stripUndefined,
  URL_FIELD_ALIASES,
  validateJournalInput,
  type CsvParsedItem,
} from '../lib/journalUtils';
import {
  IMPORT_BATCH_SIZE,
  OperationType,
  isAuthorizedAdminEmail,
  type CsvImportFailure,
  type CsvImportProgress,
  type CsvImportReport,
  type JournalInput,
  type JournalRecord,
} from '../types/journal';

const JOURNALS_COLLECTION = 'journals';
const ADMINS_COLLECTION = 'admins';
const LIST_PAGE_SIZE = 500;
const MAX_LIST_PAGES = 20;
const FALLBACK_LIST_LIMIT = 5000;

const OPTIONAL_STRING_FIELDS = [
  'publisher',
  'eIssn',
  'accreditationValidUntil',
  'editorName',
  'editorEmail',
  'editorPhone',
  'apcNote',
  'websiteUrl',
  'sintaUrl',
  'templateUrl',
  'lastVerifiedAt',
] as const;

function generateSafeId(prefix = 'jrn'): string {
  const raw = `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return raw.replace(/[^a-zA-Z0-9_-]/g, '');
}

function normalizeFieldKey(key: string): string {
  return key.trim().toLowerCase().replace(/[\s_-]+/g, '');
}

function pickFirstUrl(data: Record<string, unknown>, keys: readonly string[]): string | null {
  for (const key of keys) {
    const candidate = normalizeUrl(data[key]);
    if (candidate && isSafeHttpUrl(candidate)) {
      return candidate;
    }
  }
  const normalizedData = new Map<string, unknown>();
  for (const [k, v] of Object.entries(data)) {
    const normKey = normalizeFieldKey(k);
    if (normKey && !normalizedData.has(normKey)) {
      normalizedData.set(normKey, v);
    }
  }
  for (const key of keys) {
    const candidate = normalizeUrl(normalizedData.get(normalizeFieldKey(key)));
    if (candidate && isSafeHttpUrl(candidate)) {
      return candidate;
    }
  }
  return null;
}

function mapDocToJournal(id: string, data: Record<string, unknown>): JournalRecord {
  const sintaRank = normalizeSintaRank(data.sintaRank);

  const freqRaw = data.publicationFrequencyPerYear ?? data.frequency;
  const publicationFrequencyPerYear =
    typeof freqRaw === 'number' && freqRaw >= 1 ? Math.trunc(freqRaw) : null;

  const monthsSource = Array.isArray(data.publicationMonths)
    ? data.publicationMonths
    : Array.isArray(data.publishMonths)
      ? data.publishMonths
      : [];
  const parsedMonths = monthsSource
    .map((m) => Number(m))
    .filter((m) => Number.isInteger(m) && m >= 1 && m <= 12)
    .sort((a, b) => a - b);
  const publicationMonths = parsedMonths.length > 0 ? Array.from(new Set(parsedMonths)) : null;

  const apcRaw = data.apcAmount;
  const apcAmount =
    typeof apcRaw === 'number' && !Number.isNaN(apcRaw) && apcRaw >= 0 ? apcRaw : null;

  const currencyRaw = typeof data.apcCurrency === 'string' ? data.apcCurrency : '';
  const apcCurrency: JournalRecord['apcCurrency'] =
    currencyRaw === 'USD'
      ? 'USD'
      : currencyRaw === 'IDR'
        ? 'IDR'
        : apcAmount !== null
          ? 'IDR'
          : null;

  const accDateRaw =
    typeof data.accreditationValidUntil === 'string'
      ? emptyToNull(data.accreditationValidUntil)
      : typeof data.accreditationExpiry === 'string'
        ? emptyToNull(data.accreditationExpiry)
        : null;

  return {
    id,
    name: typeof data.name === 'string' ? data.name : '',
    publisher: typeof data.publisher === 'string' ? emptyToNull(data.publisher) : null,
    eIssn: typeof data.eIssn === 'string' ? normalizeEIssn(data.eIssn) : null,
    type: data.type === 'Pengabdian' ? 'Pengabdian' : 'Penelitian',
    field: (typeof data.field === 'string' ? data.field : 'Umum') as JournalRecord['field'],
    sintaRank,
    accreditationValidUntil: accDateRaw,
    publicationFrequencyPerYear,
    publicationMonths,
    editorName: typeof data.editorName === 'string' ? emptyToNull(data.editorName) : null,
    editorEmail: typeof data.editorEmail === 'string' ? emptyToNull(data.editorEmail) : null,
    editorPhone: typeof data.editorPhone === 'string' ? emptyToNull(data.editorPhone) : null,
    apcAmount,
    apcCurrency,
    apcNote: typeof data.apcNote === 'string' ? emptyToNull(data.apcNote) : null,
    websiteUrl: pickFirstUrl(data, URL_FIELD_ALIASES.websiteUrl),
    sintaUrl: pickFirstUrl(data, URL_FIELD_ALIASES.sintaUrl),
    templateUrl: pickFirstUrl(data, URL_FIELD_ALIASES.templateUrl),
    lastVerifiedAt:
      typeof data.lastVerifiedAt === 'string' ? emptyToNull(data.lastVerifiedAt) : null,
    isSample: Boolean(data.isSample),
    createdAt: (data.createdAt as Timestamp | undefined) ?? null,
    updatedAt: (data.updatedAt as Timestamp | undefined) ?? null,
    updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
  };
}

function requireDb() {
  if (!db) {
    throw new Error('Koneksi Firebase Firestore belum siap.');
  }
  return db;
}

/**
 * Muat seluruh jurnal secara berhalaman agar filter SINTA 1–6, pencarian,
 * dan admin selalu melihat seluruh data di Firestore (tidak terpotong di 200 baris).
 */
async function fetchAllJournalsPaginated(): Promise<JournalRecord[]> {
  const activeDb = requireDb();
  const seenIds = new Set<string>();
  const results: JournalRecord[] = [];
  let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;

  try {
    for (let page = 0; page < MAX_LIST_PAGES; page += 1) {
      // Explicit where('type', 'in', ...) matches Firestore security rule query enforcer
      const q: Query<DocumentData> = lastDoc
        ? query(
            collection(activeDb, JOURNALS_COLLECTION),
            where('type', 'in', ['Penelitian', 'Pengabdian']),
            orderBy(documentId()),
            startAfter(lastDoc),
            limit(LIST_PAGE_SIZE),
          )
        : query(
            collection(activeDb, JOURNALS_COLLECTION),
            where('type', 'in', ['Penelitian', 'Pengabdian']),
            orderBy(documentId()),
            limit(LIST_PAGE_SIZE),
          );

      const snapshot: QuerySnapshot<DocumentData> = await getDocs(q);
      for (const snap of snapshot.docs) {
        if (!seenIds.has(snap.id)) {
          seenIds.add(snap.id);
          results.push(mapDocToJournal(snap.id, snap.data() as Record<string, unknown>));
        }
      }
      if (snapshot.docs.length < LIST_PAGE_SIZE) break;
      lastDoc = snapshot.docs[snapshot.docs.length - 1];
    }
    return results;
  } catch (error) {
    if (isQuotaExceededError(error)) {
      handleFirestoreError(error, OperationType.LIST, JOURNALS_COLLECTION);
    }

    // Fallback tanpa orderBy documentId jika indeks komposit belum tersedia
    const fallbackQ = query(
      collection(activeDb, JOURNALS_COLLECTION),
      where('type', 'in', ['Penelitian', 'Pengabdian']),
      limit(FALLBACK_LIST_LIMIT),
    );
    try {
      const fallbackSnap = await getDocs(fallbackQ);
      return fallbackSnap.docs.map((snap) =>
        mapDocToJournal(snap.id, snap.data() as Record<string, unknown>),
      );
    } catch {
      handleFirestoreError(error, OperationType.LIST, JOURNALS_COLLECTION);
    }
  }
}

export async function fetchJournals(): Promise<JournalRecord[]> {
  return fetchAllJournalsPaginated();
}

/** Muat seluruh jurnal yang ada (berhalaman) untuk deduplikasi impor CSV. */
async function fetchAllExistingForDedup(): Promise<JournalRecord[]> {
  return fetchAllJournalsPaginated();
}

/** Susun payload update yang aman: hanya timpa field opsional jika nilai baru tidak null. */
function buildSafeMergePatch(
  incoming: JournalInput,
  existing: JournalRecord,
  adminUid: string,
): Record<string, unknown> {
  const patch: Record<string, unknown> = {
    name: incoming.name,
    type: incoming.type,
    field: incoming.field,
    sintaRank: incoming.sintaRank !== null ? incoming.sintaRank : existing.sintaRank,
    isSample: incoming.isSample,
    updatedAt: serverTimestamp(),
    updatedBy: adminUid,
  };

  for (const key of OPTIONAL_STRING_FIELDS) {
    const newVal = incoming[key];
    if (newVal !== null) {
      patch[key] = newVal;
    }
  }

  if (incoming.publicationFrequencyPerYear !== null) {
    patch.publicationFrequencyPerYear = incoming.publicationFrequencyPerYear;
  }

  if (incoming.publicationMonths !== null && incoming.publicationMonths.length > 0) {
    patch.publicationMonths = incoming.publicationMonths;
  }

  if (incoming.apcAmount !== null) {
    patch.apcAmount = incoming.apcAmount;
    patch.apcCurrency = incoming.apcCurrency ?? existing.apcCurrency ?? 'IDR';
  } else if (incoming.apcCurrency !== null) {
    patch.apcCurrency = incoming.apcCurrency;
  }

  return stripUndefined(patch);
}

/** Terapkan patch merge ke objek JournalRecord lokal (untuk deduplikasi intra-CSV). */
function applyMergeInMemory(
  existing: JournalRecord,
  incoming: JournalInput,
): JournalRecord {
  const merged: JournalRecord = {
    ...existing,
    name: incoming.name,
    type: incoming.type,
    field: incoming.field,
    sintaRank: incoming.sintaRank !== null ? incoming.sintaRank : existing.sintaRank,
    isSample: incoming.isSample,
  };

  for (const key of OPTIONAL_STRING_FIELDS) {
    if (incoming[key] !== null) {
      merged[key] = incoming[key];
    }
  }

  if (incoming.publicationFrequencyPerYear !== null) {
    merged.publicationFrequencyPerYear = incoming.publicationFrequencyPerYear;
  }

  if (incoming.publicationMonths !== null && incoming.publicationMonths.length > 0) {
    merged.publicationMonths = incoming.publicationMonths;
  }

  if (incoming.apcAmount !== null) {
    merged.apcAmount = incoming.apcAmount;
    merged.apcCurrency = incoming.apcCurrency ?? existing.apcCurrency ?? 'IDR';
  } else if (incoming.apcCurrency !== null) {
    merged.apcCurrency = incoming.apcCurrency;
  }

  return merged;
}

export async function checkAdminAccess(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  const candidateEmail =
    user.email ?? user.providerData?.find((provider) => Boolean(provider.email))?.email ?? null;
  if (isAuthorizedAdminEmail(candidateEmail)) return true;
  if (!db) return false;

  const adminDocPath = `${ADMINS_COLLECTION}/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, ADMINS_COLLECTION, user.uid));
    return snap.exists();
  } catch (error) {
    console.warn('Admin check denied:', adminDocPath, error);
    return false;
  }
}

export async function createJournal(input: JournalInput, adminUid: string): Promise<string> {
  const activeDb = requireDb();
  const sanitized = sanitizeJournalPayload(input);
  const errors = validateJournalInput(sanitized);
  if (errors.length > 0) {
    throw new Error(errors[0]);
  }
  const id = generateSafeId('jrn');
  const path = `${JOURNALS_COLLECTION}/${id}`;
  const payload = stripUndefined({
    ...sanitized,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    updatedBy: adminUid,
  });
  try {
    await setDoc(doc(activeDb, JOURNALS_COLLECTION, id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateJournal(
  id: string,
  input: JournalInput,
  adminUid: string,
  existingCreatedAt?: Timestamp | null,
): Promise<void> {
  const activeDb = requireDb();
  const sanitized = sanitizeJournalPayload(input);
  const errors = validateJournalInput(sanitized);
  if (errors.length > 0) {
    throw new Error(errors[0]);
  }
  const path = `${JOURNALS_COLLECTION}/${id}`;
  const rawPayload: Record<string, unknown> = {
    ...sanitized,
    updatedAt: serverTimestamp(),
    updatedBy: adminUid,
  };
  if (existingCreatedAt) {
    rawPayload.createdAt = existingCreatedAt;
  }
  const payload = stripUndefined(rawPayload);
  try {
    await updateDoc(doc(activeDb, JOURNALS_COLLECTION, id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteJournal(id: string): Promise<void> {
  const activeDb = requireDb();
  const path = `${JOURNALS_COLLECTION}/${id}`;
  try {
    await deleteDoc(doc(activeDb, JOURNALS_COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedSampleJournals(adminUid: string): Promise<number> {
  const activeDb = requireDb();
  try {
    const batch = writeBatch(activeDb);
    for (const item of SAMPLE_JOURNAL_INPUTS) {
      const ref = doc(activeDb, JOURNALS_COLLECTION, item.id);
      const payload = stripUndefined({
        ...sanitizeJournalPayload(item.data),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        updatedBy: adminUid,
      });
      batch.set(ref, payload);
    }
    await batch.commit();
    return SAMPLE_JOURNAL_INPUTS.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, JOURNALS_COLLECTION);
  }
}

export interface BatchImportOptions {
  onProgress?: (progress: CsvImportProgress) => void;
  preFailed?: CsvImportFailure[];
}

export async function batchImportJournalsWithMerge(
  parsedItems: CsvParsedItem[],
  adminUid: string,
  options: BatchImportOptions = {},
): Promise<CsvImportReport> {
  const activeDb = requireDb();
  const { onProgress, preFailed = [] } = options;

  const failures: CsvImportFailure[] = [...preFailed];
  let createdCount = 0;
  let updatedCount = 0;

  const validItems: CsvParsedItem[] = [];
  for (const item of parsedItems) {
    if (item.issues.length > 0) {
      for (const issue of item.issues) {
        failures.push({
          rowNumber: item.rowNumber,
          journalName: item.data.name || '(tanpa nama)',
          column: issue.column,
          reason: issue.reason,
        });
      }
    } else {
      validItems.push(item);
    }
  }

  if (validItems.length === 0) {
    return {
      createdCount: 0,
      updatedCount: 0,
      failedCount: failures.length,
      failures,
    };
  }

  onProgress?.({
    currentBatch: 0,
    totalBatches: Math.ceil(validItems.length / IMPORT_BATCH_SIZE),
    processedRows: 0,
    totalRows: validItems.length,
    percentage: 0,
    phase: 'dedup',
  });

  // 1. Fetch existing records to build lookup index
  const existingRecords = await fetchAllExistingForDedup();
  const indexByIssn = new Map<string, JournalRecord>();
  const indexByNamePub = new Map<string, JournalRecord>();

  const registerRecord = (rec: JournalRecord) => {
    const normIssn = normalizeEIssn(rec.eIssn);
    if (normIssn) {
      indexByIssn.set(normIssn, rec);
    }
    const npKey = buildDedupKey({ eIssn: null, name: rec.name, publisher: rec.publisher }).key;
    indexByNamePub.set(npKey, rec);
  };

  for (const rec of existingRecords) {
    registerRecord(rec);
  }

  // 2. Plan operations per record so duplicate rows within the same CSV merge safely
  type PlannedOp =
    | {
        kind: 'create';
        id: string;
        rowNumber: number;
        journalName: string;
        payload: Record<string, unknown>;
      }
    | {
        kind: 'update';
        id: string;
        rowNumber: number;
        journalName: string;
        payload: Record<string, unknown>;
      };

  const plannedById = new Map<string, PlannedOp>();
  const plannedOrder: string[] = [];

  for (const item of validItems) {
    const clean = sanitizeJournalPayload(item.data);
    const normIssn = normalizeEIssn(clean.eIssn);
    const npKey = buildDedupKey({ eIssn: null, name: clean.name, publisher: clean.publisher }).key;

    const matched = normIssn
      ? indexByIssn.get(normIssn) ?? indexByNamePub.get(npKey) ?? null
      : indexByNamePub.get(npKey) ?? null;

    if (matched) {
      const mergedInMem = applyMergeInMemory(matched, clean);
      registerRecord(mergedInMem);

      const existingPending = plannedById.get(matched.id);
      if (existingPending && existingPending.kind === 'create') {
        // Still a new doc in this same import run -> keep it as 'create' with merged values
        const { createdAt: _c, updatedAt: _u, updatedBy: _b, id: _i, ...mergedFields } = mergedInMem;
        existingPending.payload = stripUndefined({
          ...mergedFields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          updatedBy: adminUid,
        });
      } else if (existingPending && existingPending.kind === 'update') {
        // Combine patch onto pending update for the same existing Firestore doc
        const patch = buildSafeMergePatch(clean, matched, adminUid);
        existingPending.payload = stripUndefined({
          ...existingPending.payload,
          ...patch,
        });
      } else {
        const patch = buildSafeMergePatch(clean, matched, adminUid);
        plannedById.set(matched.id, {
          kind: 'update',
          id: matched.id,
          rowNumber: item.rowNumber,
          journalName: clean.name,
          payload: patch,
        });
        plannedOrder.push(matched.id);
      }
    } else {
      const newId = generateSafeId('imp');
      const newDocRecord: JournalRecord = {
        id: newId,
        ...clean,
        createdAt: null,
        updatedAt: null,
      };
      registerRecord(newDocRecord);

      plannedById.set(newId, {
        kind: 'create',
        id: newId,
        rowNumber: item.rowNumber,
        journalName: clean.name,
        payload: stripUndefined({
          ...clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          updatedBy: adminUid,
        }),
      });
      plannedOrder.push(newId);
    }
  }

  const operations = plannedOrder
    .map((id) => plannedById.get(id))
    .filter((op): op is PlannedOp => Boolean(op));

  const totalBatches = Math.max(1, Math.ceil(operations.length / IMPORT_BATCH_SIZE));
  let processedOps = 0;

  for (let i = 0; i < operations.length; i += IMPORT_BATCH_SIZE) {
    const chunk = operations.slice(i, i + IMPORT_BATCH_SIZE);
    const batchNumber = Math.floor(i / IMPORT_BATCH_SIZE) + 1;

    onProgress?.({
      currentBatch: batchNumber,
      totalBatches,
      processedRows: processedOps,
      totalRows: operations.length,
      percentage: Math.round((processedOps / operations.length) * 100),
      phase: 'importing',
    });

    const batch = writeBatch(activeDb);
    for (const op of chunk) {
      const ref = doc(activeDb, JOURNALS_COLLECTION, op.id);
      if (op.kind === 'create') {
        batch.set(ref, stripUndefined(op.payload));
      } else {
        batch.update(ref, stripUndefined(op.payload));
      }
    }

    try {
      await batch.commit();
      for (const op of chunk) {
        if (op.kind === 'create') createdCount += 1;
        else updatedCount += 1;
      }
    } catch (error) {
      const reason = isQuotaExceededError(error)
        ? 'Kuota harian Firestore telah tercapai.'
        : error instanceof Error
          ? error.message
          : 'Gagal menyimpan batch ke Firestore.';

      for (const op of chunk) {
        failures.push({
          rowNumber: op.rowNumber,
          journalName: op.journalName,
          column: 'firestore_batch',
          reason: `Batch ${batchNumber} gagal: ${reason}`,
        });
      }
      if (isQuotaExceededError(error)) {
        break;
      }
    }

    processedOps += chunk.length;
    onProgress?.({
      currentBatch: batchNumber,
      totalBatches,
      processedRows: processedOps,
      totalRows: operations.length,
      percentage: Math.round((processedOps / operations.length) * 100),
      phase: processedOps >= operations.length ? 'done' : 'importing',
    });
  }

  return {
    createdCount,
    updatedCount,
    failedCount: failures.length,
    failures,
  };
}
