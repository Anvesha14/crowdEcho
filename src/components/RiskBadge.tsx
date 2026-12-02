import { AlertTriangle, CheckCircle2, HelpCircle, ShieldAlert } from 'lucide-react';
import type { RiskBand } from '../types/crowd';

interface RiskBadgeProps {
  band: RiskBand;
  score?: number | null;
}

/**
 * Colour-blind-friendly risk indicator always paired with text label and icon.
 * Uses Sky-Teal (Low), Amber (Moderate), and Vermilion Orange (High).
 */
export function RiskBadge({ band, score }: RiskBadgeProps) {
  if (band === 'High') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-orange-300">
        <ShieldAlert className="h-3.5 w-3.5 text-orange-400 shrink-0" aria-hidden="true" />
        <span>High</span>
        {typeof score === 'number' && (
          <span className="font-mono tabular-nums text-orange-200">({score}/100)</span>
        )}
      </span>
    );
  }

  if (band === 'Moderate') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300">
        <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" aria-hidden="true" />
        <span>Moderate</span>
        {typeof score === 'number' && (
          <span className="font-mono tabular-nums text-amber-200">({score}/100)</span>
        )}
      </span>
    );
  }

  if (band === 'Low') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-300">
        <CheckCircle2 className="h-3.5 w-3.5 text-sky-400 shrink-0" aria-hidden="true" />
        <span>Low</span>
        {typeof score === 'number' && (
          <span className="font-mono tabular-nums text-sky-200">({score}/100)</span>
        )}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400">
      <HelpCircle className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
      <span>Insufficient data</span>
    </span>
  );
}
