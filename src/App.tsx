import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  AlertTriangle,
  Bookmark,
  ChevronRight,
  ExternalLink,
  GitCompareArrows,
  Mail,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminPanel } from './components/AdminPanel';
import { CompareView } from './components/CompareView';
import { JournalDetailView } from './components/JournalDetailView';
import { AccreditationWarning, SampleLabel, SintaBadge } from './components/SintaBadge';
import {
  auth,
  extractFirebaseAuthError,
  firebaseInitError,
  getFirebaseUpgradeLink,
  googleProvider,
  isInIframe,
  isQuotaExceededError,
  shouldFallbackToRedirect,
  testConnection,
  type AuthErrorDetails,
} from './lib/firebase';
import {
  buildEditorMailto,
  formatApc,
  formatDateId,
  formatFrequency,
  formatMonths,
  getApcSortValue,
  isSafeHttpUrl,
  matchesApcRange,
  normalizeSintaRank,
  normalizeUrl,
} from './lib/journalUtils';
import { checkAdminAccess, fetchJournals } from './services/journalService';
import {
  JOURNAL_FIELDS,
  JOURNAL_TYPES,
  MAX_COMPARE_ITEMS,
  MONTH_NAMES_ID,
  SINTA_RANKS,
  UNVERIFIED_LABEL,
  type ApcFilterRange,
  type JournalRecord,
  type SortOption,
} from './types/journal';

type AppTab = 'catalog' | 'compare' | 'favorites';

const FAVORITES_STORAGE_KEY = 'pjk_favorites_v1';
const ADMIN_REDIRECT_FLAG_KEY = 'pjk_admin_redirect_pending';

function setRedirectPendingFlag(active: boolean) {
  try {
    if (active) {
      sessionStorage.setItem(ADMIN_REDIRECT_FLAG_KEY, '1');
    } else {
      sessionStorage.removeItem(ADMIN_REDIRECT_FLAG_KEY);
    }
  } catch {
    // Ignore storage errors inside restricted iframes
  }
}

function hasRedirectPendingFlag(): boolean {
  try {
    return sessionStorage.getItem(ADMIN_REDIRECT_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

interface ToastState {
  message: string;
  tone: 'success' | 'error';
}

function readStoredFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function getValidJournalLinks(journal: Pick<JournalRecord, 'websiteUrl' | 'sintaUrl' | 'templateUrl'>) {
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

function isAdminLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const pathname = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  const hash = window.location.hash.replace(/\/+$/, '').toLowerCase();
  return (
    pathname === '/admin' ||
    pathname.endsWith('/admin') ||
    hash === '#/admin' ||
    hash === '#admin'
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('catalog');
  const [selectedJournalId, setSelectedJournalId] = useState<string | null>(null);
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(isAdminLocation);

  // Admin route auth state (only activated when visiting /admin or #/admin)
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authError, setAuthError] = useState<AuthErrorDetails | null>(null);
  const [signInBusy, setSignInBusy] = useState(false);

  // Data
  const [firestoreJournals, setFirestoreJournals] = useState<JournalRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [quotaError, setQuotaError] = useState(false);

  // User selections
  const [favorites, setFavorites] = useState<string[]>(readStoredFavorites);
  const [compareIds, setCompareIds] = useState<string[]>([]);

  // Filters & sorting
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [fieldFilter, setFieldFilter] = useState<string>('all');
  const [sintaFilter, setSintaFilter] = useState<string>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [apcFilter, setApcFilter] = useState<ApcFilterRange>('all');
  const [sortBy, setSortBy] = useState<SortOption>('sinta_asc');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [toast, setToast] = useState<ToastState | null>(null);

  const notify = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    setToast({ message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favorites));
    } catch {
      // Ignore storage failures
    }
  }, [favorites]);

  const loadJournalsData = useCallback(async () => {
    if (firebaseInitError) {
      setLoadError(firebaseInitError);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    setQuotaError(false);
    try {
      const records = await fetchJournals();
      setFirestoreJournals(records);
    } catch (error) {
      if (isQuotaExceededError(error)) {
        setQuotaError(true);
        setLoadError(
          'Batas kuota harian Firestore telah tercapai. Kuota akan direset keesokan hari (tengah malam waktu Pasifik).',
        );
      } else {
        setLoadError(
          'Koneksi ke Firestore sedang terkendala. Silakan coba lagi beberapa saat.',
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    testConnection();
    loadJournalsData();
  }, [loadJournalsData]);

  useEffect(() => {
    const syncRoute = () => {
      setIsAdminRoute(isAdminLocation());
    };
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  useEffect(() => {
    if (!auth) return;
    let active = true;
    const pendingRedirect = hasRedirectPendingFlag();

    getRedirectResult(auth)
      .then(async (result) => {
        if (!active) return;
        if (result?.user) {
          setRedirectPendingFlag(false);
          setAuthError(null);
          if (pendingRedirect && !isAdminLocation()) {
            setSelectedJournalId(null);
            setIsAdminRoute(true);
            window.location.hash = '/admin';
          }
          setUser(result.user);
          const adminOk = await checkAdminAccess(result.user);
          if (!active) return;
          setIsAdmin(adminOk);
          setAuthReady(true);
          notify(
            adminOk
              ? 'Berhasil masuk ke panel Admin.'
              : 'Berhasil masuk ke akun Google.',
            'success',
          );
        } else if (pendingRedirect) {
          setRedirectPendingFlag(false);
        }
      })
      .catch((error) => {
        if (!active) return;
        setRedirectPendingFlag(false);
        const details = extractFirebaseAuthError(error);
        console.error('Google redirect sign-in failed:', details.code, details.message, error);
        setAuthError(details);
        setAuthReady(true);
        notify(`${details.summary} (${details.code}: ${details.message})`, 'error');
      });

    return () => {
      active = false;
    };
  }, [notify]);

  useEffect(() => {
    if (!isAdminRoute) return;
    if (!auth) {
      setAuthReady(true);
      return;
    }
    let cancelled = false;
    let checkSeq = 0;
    setAuthReady(false);
    try {
      const unsubscribe = onAuthStateChanged(
        auth,
        async (currentUser) => {
          const seq = ++checkSeq;
          setAuthReady(false);
          setUser(currentUser);
          if (currentUser) {
            const adminOk = await checkAdminAccess(currentUser);
            if (!cancelled && seq === checkSeq) {
              setIsAdmin(adminOk);
              setAuthReady(true);
            }
          } else if (!cancelled && seq === checkSeq) {
            setIsAdmin(false);
            setAuthReady(true);
          }
        },
        (error) => {
          console.error('Auth listener error:', error);
          if (!cancelled) {
            setAuthReady(true);
          }
        },
      );
      return () => {
        cancelled = true;
        unsubscribe();
      };
    } catch (error) {
      console.error('Failed to attach auth listener:', error);
      setAuthReady(true);
    }
  }, [isAdminRoute]);

  const handleSignIn = async () => {
    if (!auth || !googleProvider) {
      const msg = 'Layanan login Firebase belum siap.';
      setAuthError({ code: 'auth/not-initialized', message: msg, summary: msg });
      notify(msg, 'error');
      return;
    }
    setAuthError(null);
    setSignInBusy(true);
    try {
      setAuthReady(false);
      const credential = await signInWithPopup(auth, googleProvider);
      setUser(credential.user);
      const adminOk = await checkAdminAccess(credential.user);
      setIsAdmin(adminOk);
      setAuthReady(true);
      notify(
        adminOk
          ? 'Berhasil masuk ke panel Admin.'
          : 'Berhasil masuk ke akun Google.',
        'success',
      );
    } catch (popupError) {
      const popupDetails = extractFirebaseAuthError(popupError);
      console.error(
        'Google popup sign-in failed:',
        popupDetails.code,
        popupDetails.message,
        { inIframe: isInIframe(), error: popupError },
      );

      if (shouldFallbackToRedirect(popupDetails.code)) {
        try {
          setRedirectPendingFlag(true);
          notify(
            `Popup gagal (${popupDetails.code}). Mengalihkan ke metode login redirect Google...`,
            'success',
          );
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectError) {
          setRedirectPendingFlag(false);
          const redirectDetails = extractFirebaseAuthError(redirectError);
          console.error(
            'Google redirect fallback failed:',
            redirectDetails.code,
            redirectDetails.message,
            redirectError,
          );
          setAuthError({
            code: `${popupDetails.code} / ${redirectDetails.code}`,
            message: `Popup: ${popupDetails.message} | Redirect: ${redirectDetails.message}`,
            summary: redirectDetails.summary,
          });
          setAuthReady(true);
          notify(
            `${redirectDetails.summary} (${redirectDetails.code}: ${redirectDetails.message})`,
            'error',
          );
          return;
        }
      }

      setAuthError(popupDetails);
      setAuthReady(true);
      notify(
        `${popupDetails.summary} (${popupDetails.code}: ${popupDetails.message})`,
        'error',
      );
    } finally {
      setSignInBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (!auth) return;
    try {
      await signOut(auth);
      setIsAdmin(false);
      setAuthError(null);
      notify('Anda telah keluar dari akun.', 'success');
    } catch {
      notify('Gagal keluar dari akun.', 'error');
    }
  };

  const activeDataset = firestoreJournals;

  const selectedJournal = useMemo(
    () => activeDataset.find((j) => j.id === selectedJournalId) ?? null,
    [activeDataset, selectedJournalId],
  );

  const comparedJournals = useMemo(
    () =>
      compareIds
        .map((id) => activeDataset.find((j) => j.id === id))
        .filter((j): j is JournalRecord => Boolean(j)),
    [activeDataset, compareIds],
  );

  const toggleFavorite = (id: string) => {
    setFavorites((prev) => {
      const exists = prev.includes(id);
      if (exists) {
        notify('Dihapus dari daftar favorit.', 'success');
        return prev.filter((item) => item !== id);
      }
      notify('Disimpan ke daftar favorit perangkat ini.', 'success');
      return [...prev, id];
    });
  };

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= MAX_COMPARE_ITEMS) {
        notify(`Maksimal ${MAX_COMPARE_ITEMS} jurnal dapat dibandingkan bersamaan.`, 'error');
        return prev;
      }
      return [...prev, id];
    });
  };

  const resetFilters = () => {
    setSearchQuery('');
    setTypeFilter('all');
    setFieldFilter('all');
    setSintaFilter('all');
    setMonthFilter('all');
    setApcFilter('all');
    setSortBy('sinta_asc');
  };

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    typeFilter !== 'all' ||
    fieldFilter !== 'all' ||
    sintaFilter !== 'all' ||
    monthFilter !== 'all' ||
    apcFilter !== 'all';

  const filteredJournals = useMemo(() => {
    const base =
      activeTab === 'favorites'
        ? activeDataset.filter((j) => favorites.includes(j.id))
        : activeDataset;

    const q = searchQuery.trim().toLowerCase();

    const filtered = base.filter((j) => {
      if (q) {
        const haystack = `${j.name} ${j.publisher ?? ''} ${j.field} ${j.eIssn ?? ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      if (typeFilter !== 'all' && j.type !== typeFilter) return false;
      if (fieldFilter !== 'all' && j.field !== fieldFilter) return false;
      if (sintaFilter !== 'all') {
        const rank = normalizeSintaRank(j.sintaRank);
        if (sintaFilter === 'unverified') {
          if (rank !== null) return false;
        } else {
          const targetRank = normalizeSintaRank(sintaFilter);
          if (targetRank === null || rank !== targetRank) return false;
        }
      }
      if (monthFilter !== 'all') {
        if (!(j.publicationMonths ?? []).includes(Number(monthFilter))) return false;
      }
      if (!matchesApcRange(j, apcFilter)) return false;
      return true;
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      switch (sortBy) {
        case 'sinta_asc': {
          const ra = normalizeSintaRank(a.sintaRank) ?? 99;
          const rb = normalizeSintaRank(b.sintaRank) ?? 99;
          if (ra !== rb) return ra - rb;
          return a.name.localeCompare(b.name, 'id');
        }
        case 'sinta_desc': {
          const ra = normalizeSintaRank(a.sintaRank) ?? -1;
          const rb = normalizeSintaRank(b.sintaRank) ?? -1;
          if (ra !== rb) return rb - ra;
          return a.name.localeCompare(b.name, 'id');
        }
        case 'apc_asc': {
          const va = getApcSortValue(a);
          const vb = getApcSortValue(b);
          if (va === null && vb === null) return a.name.localeCompare(b.name, 'id');
          if (va === null) return 1;
          if (vb === null) return -1;
          if (va !== vb) return va - vb;
          return a.name.localeCompare(b.name, 'id');
        }
        case 'apc_desc': {
          const va = getApcSortValue(a);
          const vb = getApcSortValue(b);
          if (va === null && vb === null) return a.name.localeCompare(b.name, 'id');
          if (va === null) return 1;
          if (vb === null) return -1;
          if (va !== vb) return vb - va;
          return a.name.localeCompare(b.name, 'id');
        }
        case 'name_desc':
          return b.name.localeCompare(a.name, 'id');
        case 'name_asc':
        default:
          return a.name.localeCompare(b.name, 'id');
      }
    });

    return sorted;
  }, [
    activeDataset,
    activeTab,
    favorites,
    searchQuery,
    typeFilter,
    fieldFilter,
    sintaFilter,
    monthFilter,
    apcFilter,
    sortBy,
  ]);

  const exitAdminRoute = useCallback(() => {
    setSelectedJournalId(null);
    setIsAdminRoute(false);
    if (typeof window !== 'undefined') {
      const cleanPath = window.location.pathname.replace(/\/admin\/?$/i, '/') || '/';
      window.history.replaceState(null, '', cleanPath);
    }
  }, []);

  const openAdminRoute = useCallback(() => {
    setSelectedJournalId(null);
    setIsAdminRoute(true);
    if (typeof window !== 'undefined') {
      window.location.hash = '/admin';
    }
  }, []);

  const navigateTab = (tab: AppTab) => {
    if (isAdminRoute) {
      exitAdminRoute();
    }
    setSelectedJournalId(null);
    setActiveTab(tab);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#f8fafc] text-[#0f2942]">
      {/* Public Read-Only Top Bar */}
      <header className="sticky top-0 z-30 bg-[#0f2942] text-white border-b border-[#091827]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Single-line Wordmark */}
          <button
            type="button"
            onClick={() => navigateTab('catalog')}
            className="text-base sm:text-lg font-bold tracking-tight text-white hover:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Pilih Jurnal Kesehatan
          </button>

          {/* Zone 2: Clean Typography Nav Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {(
              [
                { id: 'catalog', label: 'Katalog' },
                {
                  id: 'compare',
                  label: compareIds.length > 0 ? `Bandingkan (${compareIds.length})` : 'Bandingkan',
                },
                {
                  id: 'favorites',
                  label: favorites.length > 0 ? `Favorit (${favorites.length})` : 'Favorit',
                },
              ] as const
            ).map((nav) => {
              const active = !isAdminRoute && activeTab === nav.id && !selectedJournal;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => navigateTab(nav.id)}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-white border-white font-semibold'
                      : 'text-slate-300 border-transparent hover:text-white hover:border-slate-400'
                  }`}
                >
                  {nav.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={openAdminRoute}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[36px] ${
                isAdminRoute
                  ? 'bg-white text-[#0f2942] ring-2 ring-white/60'
                  : 'bg-white/15 text-white border border-white/30 hover:bg-white hover:text-[#0f2942]'
              }`}
            >
              Admin
            </button>
          </nav>
        </div>

        {/* Mobile Nav Strip (compact, single line) */}
        <nav className="md:hidden flex items-center gap-1 px-4 pb-2 overflow-x-auto border-t border-white/15 pt-1.5">
          {(
            [
              { id: 'catalog', label: 'Katalog' },
              {
                id: 'compare',
                label: compareIds.length > 0 ? `Banding (${compareIds.length})` : 'Banding',
              },
              {
                id: 'favorites',
                label: favorites.length > 0 ? `Favorit (${favorites.length})` : 'Favorit',
              },
            ] as const
          ).map((nav) => {
            const active = !isAdminRoute && activeTab === nav.id && !selectedJournal;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={() => navigateTab(nav.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white text-[#0f2942] font-semibold'
                    : 'text-slate-200 hover:text-white hover:bg-white/10'
                }`}
              >
                {nav.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={openAdminRoute}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
              isAdminRoute
                ? 'bg-white text-[#0f2942]'
                : 'text-white bg-white/15 border border-white/25 hover:bg-white/25'
            }`}
          >
            Admin
          </button>
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {isAdminRoute ? (
          <AdminPanel
            user={user}
            authReady={authReady}
            isAdmin={isAdmin}
            firebaseError={firebaseInitError}
            authError={authError}
            signInBusy={signInBusy}
            journals={firestoreJournals}
            onBackToCatalog={() => navigateTab('catalog')}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            onRefresh={loadJournalsData}
            onNotify={notify}
          />
        ) : selectedJournal ? (
          <JournalDetailView
            journal={selectedJournal}
            isFavorite={favorites.includes(selectedJournal.id)}
            isCompared={compareIds.includes(selectedJournal.id)}
            compareFull={compareIds.length >= MAX_COMPARE_ITEMS}
            onBack={() => setSelectedJournalId(null)}
            onToggleFavorite={toggleFavorite}
            onToggleCompare={toggleCompare}
          />
        ) : activeTab === 'compare' ? (
          <CompareView
            journals={comparedJournals}
            onRemove={toggleCompare}
            onClearAll={() => setCompareIds([])}
            onSelectDetail={(id) => setSelectedJournalId(id)}
            onBrowseCatalog={() => navigateTab('catalog')}
          />
        ) : (
          <div className="space-y-6">
            {/* Editorial Intro */}
            <section className="space-y-2">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0f2942]">
                {activeTab === 'favorites'
                  ? 'Jurnal Favorit Tersimpan'
                  : 'Direktori Jurnal Penelitian & Pengabdian Kesehatan'}
              </h1>
              <p className="text-sm sm:text-base text-slate-600 max-w-2xl leading-relaxed">
                {activeTab === 'favorites'
                  ? 'Daftar jurnal yang Anda simpan di perangkat ini untuk ditinjau atau dibandingkan kembali.'
                  : 'Bantu dosen, peneliti, dan mahasiswa membandingkan peringkat SINTA, masa berlaku akreditasi, jadwal terbit, APC, serta kontak resmi editor.'}
              </p>
            </section>

            {/* Search & Filters */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama jurnal, penerbit, bidang, atau e-ISSN..."
                    aria-label="Cari jurnal"
                    className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c] min-h-[42px]"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMobileFiltersOpen((v) => !v)}
                    className="lg:hidden inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium text-[#1e3a5f] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg min-h-[42px] cursor-pointer whitespace-nowrap"
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                    Filter
                  </button>

                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    aria-label="Urutkan jurnal"
                    className="flex-1 sm:flex-none px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c] min-h-[42px]"
                  >
                    <option value="sinta_asc">Urut: SINTA Tertinggi</option>
                    <option value="sinta_desc">Urut: SINTA Terendah</option>
                    <option value="apc_asc">Urut: APC Termurah</option>
                    <option value="apc_desc">Urut: APC Termahal</option>
                    <option value="name_asc">Urut: Nama (A–Z)</option>
                    <option value="name_desc">Urut: Nama (Z–A)</option>
                  </select>
                </div>
              </div>

              <div
                className={`${
                  mobileFiltersOpen ? 'grid' : 'hidden'
                } lg:grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-1`}
              >
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  aria-label="Filter jenis jurnal"
                  className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c] min-h-[40px]"
                >
                  <option value="all">Semua Jenis</option>
                  {JOURNAL_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>

                <select
                  value={fieldFilter}
                  onChange={(e) => setFieldFilter(e.target.value)}
                  aria-label="Filter bidang ilmu"
                  className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c] min-h-[40px]"
                >
                  <option value="all">Semua Bidang</option>
                  {JOURNAL_FIELDS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>

                <select
                  value={sintaFilter}
                  onChange={(e) => setSintaFilter(e.target.value)}
                  aria-label="Filter peringkat SINTA"
                  className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c] min-h-[40px]"
                >
                  <option value="all">Semua SINTA</option>
                  {SINTA_RANKS.map((r) => (
                    <option key={r} value={String(r)}>
                      SINTA {r}
                    </option>
                  ))}
                  <option value="unverified">{UNVERIFIED_LABEL}</option>
                </select>

                <select
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
                  aria-label="Filter bulan terbit"
                  className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c] min-h-[40px]"
                >
                  <option value="all">Semua Bulan Terbit</option>
                  {MONTH_NAMES_ID.map((m, idx) => (
                    <option key={m} value={String(idx + 1)}>
                      {m}
                    </option>
                  ))}
                </select>

                <select
                  value={apcFilter}
                  onChange={(e) => setApcFilter(e.target.value as ApcFilterRange)}
                  aria-label="Filter rentang APC"
                  className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#13315c] focus:border-[#13315c] min-h-[40px]"
                >
                  <option value="all">Semua Rentang APC</option>
                  <option value="free">Gratis (Rp0)</option>
                  <option value="lte_500k">&le; Rp500.000</option>
                  <option value="500k_1500k">Rp500.001 – Rp1.500.000</option>
                  <option value="gt_1500k">&gt; Rp1.500.000</option>
                  <option value="unverified">{UNVERIFIED_LABEL}</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-1 border-t border-slate-100">
                <span className="tabular-nums">
                  Menampilkan <strong className="text-[#0f2942]">{filteredJournals.length}</strong>{' '}
                  jurnal
                  {loading ? ' · Memeriksa data terbaru...' : ''}
                </span>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1 text-[#13315c] hover:text-[#0f2942] font-medium cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Filter
                  </button>
                )}
              </div>
            </section>

            {/* Non-blocking Firestore Error Banner */}
            {loadError && (
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-red-200 bg-red-50 text-red-950 text-sm">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium">{loadError}</p>
                    {quotaError && (
                      <a
                        href={getFirebaseUpgradeLink()}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block text-xs font-medium text-[#13315c] underline mt-1"
                      >
                        Lihat informasi kuota Firebase
                      </a>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={loadJournalsData}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#13315c] hover:bg-[#0f2942] rounded-lg cursor-pointer whitespace-nowrap"
                >
                  Coba Lagi
                </button>
              </div>
            )}

            {/* States: Loading / Error / Empty / Data */}
            {filteredJournals.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                <h2 className="text-base font-semibold text-[#0f2942]">
                  {loading && firestoreJournals.length === 0
                    ? 'Memuat katalog jurnal...'
                    : loadError && firestoreJournals.length === 0
                      ? quotaError
                        ? 'Kuota harian Firestore tercapai'
                        : 'Data jurnal belum dapat dimuat'
                      : activeTab === 'favorites'
                        ? 'Belum ada jurnal favorit yang cocok'
                        : firestoreJournals.length === 0
                          ? 'Belum ada data jurnal'
                          : 'Tidak ada jurnal yang sesuai filter'}
                </h2>
                <p className="text-sm text-slate-600 max-w-md mx-auto">
                  {loading && firestoreJournals.length === 0
                    ? 'Sedang mengambil data jurnal terbaru dari Firebase Firestore.'
                    : loadError && firestoreJournals.length === 0
                      ? quotaError
                        ? 'Data sementara tidak dapat ditampilkan karena batas kuota harian. Silakan kembali setelah kuota direset.'
                        : 'Terjadi kendala saat mengambil data dari Firebase Firestore. Tekan "Coba Lagi" di atas untuk memuat ulang.'
                      : activeTab === 'favorites'
                        ? 'Simpan jurnal dari katalog menggunakan ikon penanda agar mudah diakses kembali.'
                        : firestoreJournals.length === 0
                          ? 'Saat ini belum ada jurnal yang tersimpan di basis data katalog.'
                          : 'Coba ubah kata kunci pencarian atau reset filter untuk melihat semua jurnal.'}
                </p>
                {hasActiveFilters && firestoreJournals.length > 0 ? (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="px-4 py-2 text-sm font-medium text-[#0f2942] bg-[#f0f5fa] border border-[#bdd0e4] hover:bg-[#e6eef6] rounded-lg cursor-pointer"
                  >
                    Reset Filter
                  </button>
                ) : activeTab === 'favorites' && firestoreJournals.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => navigateTab('catalog')}
                    className="px-4 py-2 text-sm font-medium text-white bg-[#13315c] hover:bg-[#0f2942] rounded-lg cursor-pointer"
                  >
                    Jelajahi Katalog
                  </button>
                ) : null}
              </div>
            ) : (
              <>
                {/* Desktop Table View (>= lg) */}
                <div className="hidden lg:block bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-[#f4f7fa] border-b border-slate-200">
                        <tr className="text-xs font-semibold text-slate-600">
                          <th className="py-3.5 px-4">Jurnal &amp; Penerbit</th>
                          <th className="py-3.5 px-4">Jenis / Bidang</th>
                          <th className="py-3.5 px-4">SINTA &amp; Akreditasi</th>
                          <th className="py-3.5 px-4">Periode Terbit</th>
                          <th className="py-3.5 px-4 text-right">APC</th>
                          <th className="py-3.5 px-4 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {filteredJournals.map((j) => {
                          const apc = formatApc(j.apcAmount, j.apcCurrency);
                          const isFav = favorites.includes(j.id);
                          const isCmp = compareIds.includes(j.id);
                          const mailto = buildEditorMailto(j);

                          return (
                            <tr
                              key={j.id}
                              onClick={() => setSelectedJournalId(j.id)}
                              className="hover:bg-[#f0f5fa] transition-colors cursor-pointer"
                            >
                              <td className="py-4 px-4 max-w-sm align-top">
                                <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                  {j.isSample && <SampleLabel />}
                                  <span className="font-semibold text-[#0f2942] leading-snug">
                                    {j.name}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-500">
                                  {j.publisher || UNVERIFIED_LABEL}
                                  <span aria-hidden="true"> · </span>
                                  <span className="font-mono tabular-nums">
                                    e-ISSN: {j.eIssn || UNVERIFIED_LABEL}
                                  </span>
                                </p>
                                {(() => {
                                  const links = getValidJournalLinks(j);
                                  return (
                                    <div
                                      className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
                                      onClick={(e) => e.stopPropagation()}
                                    >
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
                                        <span className="text-slate-500">
                                          Tautan: {UNVERIFIED_LABEL}
                                        </span>
                                      )}
                                    </div>
                                  );
                                })()}
                              </td>

                              <td className="py-4 px-4 align-top whitespace-nowrap">
                                <p className="text-sm text-[#0f2942]">{j.field}</p>
                                <p className="text-xs text-slate-500 mt-0.5">{j.type}</p>
                              </td>

                              <td className="py-4 px-4 align-top">
                                <div className="space-y-1.5">
                                  <SintaBadge rank={j.sintaRank} />
                                  <div>
                                    <AccreditationWarning
                                      validUntil={j.accreditationValidUntil}
                                      compact
                                    />
                                  </div>
                                </div>
                              </td>

                              <td className="py-4 px-4 align-top whitespace-nowrap">
                                <p
                                  className={`text-sm tabular-nums ${
                                    j.publicationFrequencyPerYear
                                      ? 'text-[#0f2942]'
                                      : 'text-xs text-slate-500'
                                  }`}
                                >
                                  {formatFrequency(j.publicationFrequencyPerYear)}
                                </p>
                                <p className="text-xs text-slate-500 mt-0.5">
                                  {formatMonths(j.publicationMonths, 'short')}
                                </p>
                              </td>

                              <td className="py-4 px-4 align-top text-right whitespace-nowrap">
                                <p
                                  className={`tabular-nums ${
                                    apc.isUnverified
                                      ? 'text-xs text-slate-500'
                                      : apc.isFree
                                        ? 'text-sm font-semibold text-emerald-700'
                                        : 'text-sm font-semibold text-[#0f2942]'
                                  }`}
                                >
                                  {apc.primary}
                                </p>
                                {j.lastVerifiedAt && (
                                  <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                                    Verif: {formatDateId(j.lastVerifiedAt)}
                                  </p>
                                )}
                              </td>

                              <td
                                className="py-4 px-4 align-top text-right whitespace-nowrap"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => toggleFavorite(j.id)}
                                    title={isFav ? 'Hapus dari favorit' : 'Simpan favorit'}
                                    aria-label={isFav ? 'Hapus dari favorit' : 'Simpan favorit'}
                                    className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                                      isFav
                                        ? 'bg-[#e6eef6] text-[#0f2942] border-[#9db5ce]'
                                        : 'bg-white text-slate-500 border-slate-200 hover:text-[#13315c] hover:bg-slate-50'
                                    }`}
                                  >
                                    <Bookmark
                                      className={`w-4 h-4 ${isFav ? 'fill-[#13315c]' : ''}`}
                                    />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => toggleCompare(j.id)}
                                    title={
                                      isCmp
                                        ? 'Hapus dari perbandingan'
                                        : 'Pilih untuk dibandingkan'
                                    }
                                    aria-label={
                                      isCmp
                                        ? 'Hapus dari perbandingan'
                                        : 'Pilih untuk dibandingkan'
                                    }
                                    className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                                      isCmp
                                        ? 'bg-[#13315c] text-white border-[#13315c]'
                                        : 'bg-white text-slate-500 border-slate-200 hover:text-[#13315c] hover:bg-slate-50'
                                    }`}
                                  >
                                    <GitCompareArrows className="w-4 h-4" />
                                  </button>

                                  {mailto && (
                                    <a
                                      href={mailto}
                                      title="Email editor"
                                      aria-label={`Email editor ${j.name}`}
                                      className="p-2 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-[#13315c] hover:bg-slate-50 transition-colors"
                                    >
                                      <Mail className="w-4 h-4" />
                                    </a>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Mobile & Tablet Card View (< lg) */}
                <div className="lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {filteredJournals.map((j) => {
                    const apc = formatApc(j.apcAmount, j.apcCurrency);
                    const isFav = favorites.includes(j.id);
                    const isCmp = compareIds.includes(j.id);

                    return (
                      <article
                        key={j.id}
                        className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4"
                      >
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <SintaBadge rank={j.sintaRank} />
                              {j.isSample && <SampleLabel />}
                            </div>
                            <span className="text-xs text-slate-500">{j.type}</span>
                          </div>

                          <button
                            type="button"
                            onClick={() => setSelectedJournalId(j.id)}
                            className="text-left text-base font-semibold text-[#0f2942] hover:text-[#1b4379] leading-snug cursor-pointer block"
                          >
                            {j.name}
                          </button>

                          <p className="text-xs text-slate-500">
                            {j.field} · {j.publisher || UNVERIFIED_LABEL}
                          </p>
                        </div>

                        <dl className="grid grid-cols-2 gap-3 text-xs pt-3 border-t border-slate-100">
                          <div>
                            <dt className="text-slate-500">APC</dt>
                            <dd
                              className={`mt-0.5 tabular-nums font-semibold ${
                                apc.isUnverified
                                  ? 'text-slate-500 font-normal'
                                  : apc.isFree
                                    ? 'text-emerald-700'
                                    : 'text-[#0f2942]'
                              }`}
                            >
                              {apc.primary}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">Bulan Terbit</dt>
                            <dd className="mt-0.5 text-[#0f2942]">
                              {formatMonths(j.publicationMonths, 'short')}
                            </dd>
                          </div>
                          <div className="col-span-2">
                            <dt className="text-slate-500 mb-0.5">Akreditasi</dt>
                            <dd>
                              <AccreditationWarning
                                validUntil={j.accreditationValidUntil}
                                compact
                              />
                            </dd>
                          </div>
                          <div className="col-span-2">
                            <dt className="text-slate-500 mb-0.5">Tautan</dt>
                            <dd className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              {(() => {
                                const links = getValidJournalLinks(j);
                                if (links.length === 0) {
                                  return (
                                    <span className="text-slate-500 font-normal">
                                      {UNVERIFIED_LABEL}
                                    </span>
                                  );
                                }
                                return links.map((link, idx) => (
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
                                ));
                              })()}
                            </dd>
                          </div>
                        </dl>

                        <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 mt-auto">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => toggleFavorite(j.id)}
                              className={`inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium rounded-lg border min-h-[40px] cursor-pointer ${
                                isFav
                                  ? 'bg-[#e6eef6] text-[#0f2942] border-[#9db5ce]'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              <Bookmark
                                className={`w-3.5 h-3.5 ${isFav ? 'fill-[#13315c]' : ''}`}
                              />
                              Favorit
                            </button>

                            <button
                              type="button"
                              onClick={() => toggleCompare(j.id)}
                              className={`inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium rounded-lg border min-h-[40px] cursor-pointer ${
                                isCmp
                                  ? 'bg-[#13315c] text-white border-[#13315c]'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              <GitCompareArrows className="w-3.5 h-3.5" />
                              Banding
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => setSelectedJournalId(j.id)}
                            className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#13315c] hover:text-[#0f2942] min-h-[40px] px-1 cursor-pointer"
                          >
                            Detail
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}
      </main>

      {/* Compact Sticky Compare Bar (stays well under 15% mobile height) */}
      {compareIds.length > 0 && activeTab !== 'compare' && !selectedJournal && (
        <div className="sticky bottom-0 z-20 bg-[#0f2942] text-white border-t border-[#1b4379]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3">
            <span className="text-xs sm:text-sm font-medium tabular-nums truncate">
              {compareIds.length}/{MAX_COMPARE_ITEMS} jurnal dipilih untuk dibandingkan
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setCompareIds([])}
                className="px-2.5 py-1.5 text-xs text-slate-200 hover:text-white cursor-pointer"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => navigateTab('compare')}
                className="px-3.5 py-1.5 text-xs font-semibold bg-white text-[#0f2942] hover:bg-[#e6eef6] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Bandingkan Sekarang
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quiet Footer */}
      <footer className="bg-white border-t border-slate-200 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-slate-500">
          <p>&copy; {new Date().getFullYear()} Pilih Jurnal Kesehatan</p>
          <p>
            Selalu konfirmasi status akreditasi SINTA, APC, dan pedoman penulis pada situs resmi jurnal sebelum mengirim naskah.
          </p>
        </div>
      </footer>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-16 right-4 z-50 max-w-sm flex items-center gap-3 px-4 py-3 rounded-lg border text-sm shadow-sm ${
            toast.tone === 'error'
              ? 'bg-red-50 text-red-900 border-red-200'
              : 'bg-white text-[#0f2942] border-[#9db5ce]'
          }`}
        >
          <span className="flex-1">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Tutup pemberitahuan"
            className="text-slate-500 hover:text-[#0f2942] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
