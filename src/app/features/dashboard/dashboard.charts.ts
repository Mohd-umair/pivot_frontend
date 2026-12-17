import { ComplianceStatus } from '../../shared/ui/status-pill';
import { InductionCounts } from './dashboard.models';

/** Stack order: good to bad, so the eye reads the problem at the bar's end. */
export const STATUS_ORDER: readonly ComplianceStatus[] = [
  'valid',
  'due_soon',
  'overdue',
  'missing',
];

export const STATUS_META: Record<ComplianceStatus, { label: string; icon: string }> = {
  valid: { label: 'Valid', icon: 'check_circle' },
  due_soon: { label: 'Due soon', icon: 'schedule' },
  overdue: { label: 'Overdue', icon: 'error' },
  missing: { label: 'Missing', icon: 'help' },
};

export interface StackSegment {
  readonly status: ComplianceStatus;
  readonly count: number;
  /** Share of the row total, 0..1. */
  readonly share: number;
}

/** Non-empty segments of one 100% stacked bar. */
export function stackSegments(counts: InductionCounts): StackSegment[] {
  const total = STATUS_ORDER.reduce((sum, s) => sum + (counts[s] ?? 0), 0);
  if (total === 0) return [];
  return STATUS_ORDER.filter((s) => (counts[s] ?? 0) > 0).map((s) => ({
    status: s,
    count: counts[s],
    share: counts[s] / total,
  }));
}

export interface DonutArc {
  readonly key: string;
  readonly value: number;
  readonly share: number;
  /** stroke-dasharray / stroke-dashoffset for a circle of circumference `circumference`. */
  readonly dashArray: string;
  readonly dashOffset: number;
}

/**
 * Arcs for an SVG donut drawn with stroked circles starting at 12 o'clock.
 * A `gap` (in stroke units) separates touching arcs, like the 2px spacer
 * between stacked fills.
 */
export function donutArcs(
  parts: readonly { key: string; value: number }[],
  circumference: number,
  gap = 2,
): DonutArc[] {
  const total = parts.reduce((sum, p) => sum + Math.max(0, p.value), 0);
  if (total === 0) return [];
  const visible = parts.filter((p) => p.value > 0);
  const spacer = visible.length > 1 ? gap : 0;
  let start = 0;
  return visible.map((p) => {
    const share = p.value / total;
    const length = Math.max(share * circumference - spacer, 0.5);
    const arc: DonutArc = {
      key: p.key,
      value: p.value,
      share,
      dashArray: `${length} ${circumference - length}`,
      dashOffset: -start,
    };
    start += share * circumference;
    return arc;
  });
}

/** A small coloured badge: tone picks the status colour. */
export interface Badge {
  readonly label: string;
  readonly tone: 'valid' | 'due' | 'overdue';
}

/**
 * Induction compliance thresholds (share of active workers whose induction is
 * valid or due soon). Change them here; the badge and banner follow.
 */
export const COMPLIANCE_THRESHOLDS = { onTrack: 90, attention: 60 } as const;

export function complianceBadge(percent: number | null): Badge | null {
  if (percent === null) return null;
  if (percent >= COMPLIANCE_THRESHOLDS.onTrack) return { label: 'On track', tone: 'valid' };
  if (percent >= COMPLIANCE_THRESHOLDS.attention) return { label: 'Needs attention', tone: 'due' };
  return { label: 'Critical', tone: 'overdue' };
}

/** Badge for a "something is expiring" tile: expired beats due soon beats on track. */
export function expiryBadge(dueSoon: number, overdue = 0, overdueWord = 'expired'): Badge {
  if (overdue > 0) return { label: `${overdue} ${overdueWord}`, tone: 'overdue' };
  if (dueSoon > 0) return { label: `${dueSoon} due soon`, tone: 'due' };
  return { label: 'On track', tone: 'valid' };
}

/** Share in percent; keeps small but non-zero shares visible (0.01%, not 0%). */
export function percentOf(part: number, total: number): number | null {
  if (total <= 0) return null;
  return (part * 100) / total;
}

export function formatPercent(percent: number | null): string {
  if (percent === null) return '—';
  if (percent === 0 || percent === 100) return `${percent}%`;
  const digits = percent < 1 ? 2 : percent < 10 ? 1 : 0;
  const rounded = Number(percent.toFixed(digits));
  // Never round a non-zero share down to 0% or a partial share up to 100%.
  if (rounded === 0) return `<${(1 / 10 ** digits).toFixed(digits)}%`;
  if (rounded === 100) return '>99%';
  return `${rounded.toLocaleString('en-US', { maximumFractionDigits: digits })}%`;
}
