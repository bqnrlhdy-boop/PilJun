import { AlertTriangle, Clock } from 'lucide-react';
import { getAccreditationInfo, normalizeSintaRank } from '../lib/journalUtils';
import { UNVERIFIED_LABEL, type SintaRank } from '../types/journal';

interface SintaBadgeProps {
  rank: SintaRank | number | string | null | undefined;
  size?: 'sm' | 'md';
}

const RANK_STYLES: Record<SintaRank, string> = {
  1: 'bg-[#0f2942] text-white border-[#0f2942]',
  2: 'bg-[#1d4e89] text-white border-[#1d4e89]',
  3: 'bg-[#2e6f95] text-white border-[#2e6f95]',
  4: 'bg-[#dbeafe] text-[#1e3a5f] border-[#93c5fd]',
  5: 'bg-[#e2e8f0] text-[#1e293b] border-[#cbd5e1]',
  6: 'bg-white text-[#334155] border-[#94a3b8]',
};

export function SintaBadge({ rank, size = 'sm' }: SintaBadgeProps) {
  const normalizedRank = normalizeSintaRank(rank);
  const paddingClass =
    size === 'md' ? 'px-2.5 py-1 text-xs font-semibold' : 'px-2 py-0.5 text-[11px] font-semibold';

  if (normalizedRank === null) {
    return (
      <span
        className={`inline-flex items-center rounded border border-dashed border-slate-300 bg-slate-50 text-slate-500 whitespace-nowrap shrink-0 ${paddingClass}`}
      >
        {UNVERIFIED_LABEL}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center rounded border tabular-nums tracking-tight whitespace-nowrap shrink-0 ${RANK_STYLES[normalizedRank]} ${paddingClass}`}
    >
      SINTA {normalizedRank}
    </span>
  );
}

export function SampleLabel() {
  return (
    <span className="inline-flex items-center rounded border border-amber-300 bg-amber-50 text-amber-900 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide whitespace-nowrap shrink-0">
      CONTOH
    </span>
  );
}

interface AccreditationWarningProps {
  validUntil: string | null | undefined;
  compact?: boolean;
}

export function AccreditationWarning({ validUntil, compact = false }: AccreditationWarningProps) {
  const info = getAccreditationInfo(validUntil);

  if (info.status === 'expired') {
    return (
      <span
        className="inline-flex items-center gap-1 text-xs font-medium text-red-700"
        title={info.label}
      >
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>{compact ? 'Akreditasi berakhir' : info.label}</span>
      </span>
    );
  }

  if (info.status === 'expiring_soon') {
    return (
      <span
        className="inline-flex items-center gap-1 text-xs font-medium text-amber-800"
        title={info.label}
      >
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>{compact ? info.shortLabel : info.label}</span>
      </span>
    );
  }

  if (info.status === 'unverified') {
    return <span className="text-xs text-slate-500">{UNVERIFIED_LABEL}</span>;
  }

  return (
    <span className="text-xs text-slate-700 tabular-nums">
      {compact ? info.shortLabel : info.label}
    </span>
  );
}
