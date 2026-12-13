import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Wrench,
} from 'lucide-react';
import { ConstraintAuditReport, Itinerary, TripConstraints } from '../types/travel';
import { formatCurrency, formatMinutesToDuration } from '../lib/constraints';
import { CostBreakdownChart } from './CostBreakdownChart';
import { GlassCard } from './glass/GlassPrimitives';

interface SummaryMetricsBarProps {
  itinerary: Itinerary;
  constraints: TripConstraints;
  audit: ConstraintAuditReport;
  theme: 'dark' | 'light';
  onOpenAudit: () => void;
  onRepairWithAI: () => void;
  onUpdateEstimates: (updates: {
    flightCostEstimate?: number;
    hotelCostEstimate?: number;
  }) => void;
  isRepairing: boolean;
}

export const SummaryMetricsBar: React.FC<SummaryMetricsBarProps> = ({
  itinerary,
  constraints,
  audit,
  theme,
  onOpenAudit,
  onRepairWithAI,
  onUpdateEstimates,
  isRepairing,
}) => {
  const [showChart, setShowChart] = useState(true);
  const totalStops = itinerary.days.reduce((sum, d) => sum + d.activities.length, 0);
  const avgActiveMin =
    audit.dailyTotals.length > 0
      ? Math.round(
          audit.dailyTotals.reduce((s, d) => s + d.activeMinutes, 0) /
            audit.dailyTotals.length
        )
      : 0;

  const budgetRatio =
    constraints.budget > 0
      ? Math.min(100, Math.round((audit.totalSpend / constraints.budget) * 100))
      : 100;
  const overBudget = audit.budgetRemaining < 0;

  return (
    <div className="space-y-4">
      <GlassCard
        as="div"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/25 dark:divide-white/15 overflow-hidden"
      >
        {/* Metric 1: Budget Utilization */}
        <div className="px-5 py-4">
          <div className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
            <span>Itinerary Spend</span>
            <button
              type="button"
              onClick={() => setShowChart((prev) => !prev)}
              className="inline-flex items-center gap-1 text-cyan-800 dark:text-cyan-300 hover:underline font-medium whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-md px-1"
            >
              {showChart ? 'Hide chart' : 'Cost chart'}
              {showChart ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5 font-mono tabular-nums">
            <span className="text-xl font-semibold text-slate-950 dark:text-white">
              {formatCurrency(audit.totalSpend, constraints.currency)}
            </span>
            <span className="text-xs text-slate-600 dark:text-slate-400">
              / {formatCurrency(constraints.budget, constraints.currency)}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full bg-slate-900/12 dark:bg-white/15 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ease-out rounded-full ${
                overBudget
                  ? 'bg-gradient-to-r from-rose-500 to-red-500'
                  : budgetRatio > 90
                    ? 'bg-gradient-to-r from-amber-400 to-orange-500'
                    : 'bg-gradient-to-r from-cyan-400 to-sky-500'
              }`}
              style={{ width: `${budgetRatio}%` }}
            />
          </div>
          <div
            className={`mt-1.5 text-[11px] font-medium ${
              overBudget
                ? 'text-rose-800 dark:text-rose-300'
                : 'text-emerald-800 dark:text-emerald-300'
            }`}
          >
            {overBudget
              ? `Over by ${formatCurrency(Math.abs(audit.budgetRemaining), constraints.currency)}`
              : `${formatCurrency(audit.budgetRemaining, constraints.currency)} remaining`}
          </div>
        </div>

        {/* Metric 2: Schedule Density */}
        <div className="px-5 py-4">
          <div className="text-xs text-slate-700 dark:text-slate-300">
            Schedule Scope
          </div>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-xl font-semibold text-slate-950 dark:text-white">
              {itinerary.days.length} {itinerary.days.length === 1 ? 'day' : 'days'}
            </span>
            <span className="text-xs text-slate-600 dark:text-slate-400">
              · {totalStops} stops
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-700 dark:text-slate-300 font-mono tabular-nums">
            Avg {formatMinutesToDuration(avgActiveMin)} active / day · {constraints.travelers}{' '}
            {constraints.travelers === 1 ? 'traveler' : 'travelers'}
          </div>
        </div>

        {/* Metric 3: Constraint Satisfaction */}
        <div className="px-5 py-4">
          <div className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
            <span>Constraint Evaluation</span>
            <button
              type="button"
              onClick={onOpenAudit}
              className="text-cyan-800 dark:text-cyan-300 hover:underline font-medium whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-md px-1"
            >
              Inspect
            </button>
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            {audit.allPassed ? (
              <CheckCircle2
                className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0"
                strokeWidth={1.75}
              />
            ) : (
              <AlertTriangle
                className="w-5 h-5 text-rose-700 dark:text-rose-400 shrink-0"
                strokeWidth={1.75}
              />
            )}
            <span className="text-xl font-semibold font-mono tabular-nums text-slate-950 dark:text-white">
              {audit.passedCount} / {audit.activeRuleCount}
            </span>
            <span
              className={`text-xs font-medium ${
                audit.allPassed
                  ? 'text-emerald-800 dark:text-emerald-300'
                  : 'text-rose-800 dark:text-rose-300'
              }`}
            >
              {audit.allPassed
                ? 'All checks passed'
                : `${audit.violations.length} ${
                    audit.violations.length === 1 ? 'issue' : 'issues'
                  }`}
            </span>
          </div>
          {!audit.allPassed ? (
            <div className="mt-2">
              <button
                type="button"
                onClick={onRepairWithAI}
                disabled={isRepairing}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-800 dark:text-cyan-300 hover:underline disabled:opacity-50 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-md"
              >
                <Wrench className="w-3.5 h-3.5" />
                {isRepairing ? 'Repairing schedule...' : 'Auto-fix violations with AI'}
              </button>
            </div>
          ) : (
            <div className="mt-2 text-xs text-slate-700 dark:text-slate-300">
              Budget, times, gaps & venue hours verified
            </div>
          )}
        </div>

        {/* Metric 4: Calendar Export Readiness */}
        <div className="px-5 py-4">
          <div className="text-xs text-slate-700 dark:text-slate-300">
            Calendar Format
          </div>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-xl font-semibold text-slate-950 dark:text-white">
              {totalStops} events
            </span>
            <span className="text-xs text-slate-600 dark:text-slate-400">
              RFC 5545 .ics
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-700 dark:text-slate-300 font-mono truncate">
            TZ: {constraints.timezone}
          </div>
        </div>
      </GlassCard>

      {showChart && (
        <CostBreakdownChart
          itinerary={itinerary}
          constraints={constraints}
          theme={theme}
          onUpdateEstimates={onUpdateEstimates}
          variant="summary"
        />
      )}
    </div>
  );
};
