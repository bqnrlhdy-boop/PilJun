import { AlertTriangle, Clock } from 'lucide-react';
import { getAccreditationInfo } from '../lib/journalUtils';
import { UNVERIFIED_LABEL, type SintaRank } from '../types/journal';

interface SintaBadgeProps {
  rank: SintaRank | null;
  size?: 'sm' | 'md';
}

const RANK_STYLES: Record<SintaRank, string> = {
  1: 'bg-teal-900 text-white border-teal-900',
  2: 'bg-teal-700 text-white border-teal-700',
  3: 'bg-teal-600 text-white border-teal-600',
  4: 'bg-teal-100 text-teal-900 border-teal-300',
  5: 'bg-[#e9f2f2] text-teal-900 border-[#c6dcdc]',
  6: 'bg-white text-[#2f4e52] border-[#c6dcdc]',
};

export function SintaBadge({ rank, size = 'sm' }: SintaBadgeProps) {
  const paddingClass =
    size === 'md' ? 'px-2.5 py-1 text-xs font-semibold' : 'px-2 py-0.5 text-[11px] font-semibold';

  if (rank === null) {
    return (
      <span
        className={`inline-flex items-center rounded border border-dashed border-[#c1d0d0] bg-[#f4f7f7] text-[#5c7276] whitespace-nowrap shrink-0 ${paddingClass}`}
      >
        {UNVERIFIED_LABEL}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center rounded border tabular-nums tracking-tight whitespace-nowrap shrink-0 ${RANK_STYLES[rank]} ${paddingClass}`}
    >
      SINTA {rank}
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
    return <span className="text-xs text-[#647b7f]">{UNVERIFIED_LABEL}</span>;
  }

  return (
    <span className="text-xs text-[#315054] tabular-nums">
      {compact ? info.shortLabel : info.label}
    </span>
  );
}
