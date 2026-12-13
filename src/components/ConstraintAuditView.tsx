import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  MinusCircle,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  ConstraintAuditReport,
  TripConstraints,
} from '../types/travel';
import { PACE_LIMITS_MINUTES } from '../data/presets';
import { formatCurrency, formatMinutesToDuration } from '../lib/constraints';
import { GlassButton, GlassCard, GlassPanel } from './glass/GlassPrimitives';

interface ConstraintAuditViewProps {
  constraints: TripConstraints;
  audit: ConstraintAuditReport;
  onJumpToActivity: (dayNumber: number, activityId?: string) => void;
  onRepairWithAI: () => void;
  isRepairing: boolean;
}

export const ConstraintAuditView: React.FC<ConstraintAuditViewProps> = ({
  constraints,
  audit,
  onJumpToActivity,
  onRepairWithAI,
  isRepairing,
}) => {
  const paceCapMin = PACE_LIMITS_MINUTES[constraints.pace];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-950 dark:text-white tracking-tight">
            Constraint-Satisfaction Audit
          </h1>
          <p className="text-sm text-slate-700 dark:text-slate-300 mt-1 max-w-2xl leading-relaxed">
            Deterministic verification across budget ceilings, active day windows, overlap collisions, transit buffers, placeholder venue hours, and daily pace limits.
          </p>
        </div>

        {!audit.allPassed && (
          <GlassButton
            variant="primary"
            onClick={onRepairWithAI}
            disabled={isRepairing}
          >
            <Wrench className="w-3.5 h-3.5" />
            {isRepairing ? 'Repairing Itinerary...' : 'Auto-Fix Violations with AI'}
          </GlassButton>
        )}
      </div>

      {/* Rule Evaluation Matrix */}
      <GlassCard className="overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/25 dark:border-white/15 bg-white/15 dark:bg-white/[0.04] flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
            Rule Verification Ledger (7 Rules)
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
            {audit.passedCount} / {audit.activeRuleCount} active rules passed
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/25 dark:border-white/15 text-xs font-medium text-slate-700 dark:text-slate-300">
                <th className="py-2.5 px-5">Constraint Rule</th>
                <th className="py-2.5 px-4">Target Specification</th>
                <th className="py-2.5 px-4">Measured Actual</th>
                <th className="py-2.5 px-5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/20 dark:divide-white/10 text-sm">
              {audit.rules.map((rule) => (
                <tr
                  key={rule.ruleId}
                  className="hover:bg-white/20 dark:hover:bg-white/[0.05] transition-colors"
                >
                  <td className="py-3 px-5 font-medium text-slate-950 dark:text-white">
                    {rule.label}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300">
                    {rule.target}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-950 dark:text-white">
                    {rule.actual}
                  </td>
                  <td className="py-3 px-5 text-right">
                    {rule.status === 'pass' && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium bg-emerald-500/15 border border-emerald-400/35 text-emerald-900 dark:text-emerald-200">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Passed
                      </span>
                    )}
                    {rule.status === 'fail' && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium bg-rose-500/18 border border-rose-400/40 text-rose-900 dark:text-rose-200">
                        <XCircle className="w-3.5 h-3.5" />
                        Failed ({rule.violations.length})
                      </span>
                    )}
                    {rule.status === 'skipped' && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs bg-white/20 dark:bg-white/10 border border-white/25 dark:border-white/15 text-slate-700 dark:text-slate-300">
                        <MinusCircle className="w-3.5 h-3.5" />
                        Disabled
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>

      {/* Active Violations List */}
      {audit.violations.length > 0 ? (
        <GlassCard className="overflow-hidden border-rose-400/40">
          <div className="px-5 py-3.5 bg-rose-500/15 border-b border-rose-400/30 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-rose-950 dark:text-rose-100">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-300" />
              Active Constraint Violations ({audit.violations.length})
            </div>
            <span className="text-xs text-rose-900 dark:text-rose-200">
              Edit items inline or run AI auto-repair
            </span>
          </div>

          <div className="p-4 space-y-2.5">
            {audit.violations.map((v) => (
              <GlassPanel
                key={v.id}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-rose-500/10 border-rose-400/25"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-950 dark:text-white">
                    {v.summary}
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 mt-0.5 leading-relaxed">
                    {v.detail}
                  </p>
                </div>

                {v.dayNumber && (
                  <GlassButton
                    variant="secondary"
                    size="sm"
                    onClick={() => onJumpToActivity(v.dayNumber!, v.activityId)}
                  >
                    Inspect Day {v.dayNumber}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </GlassButton>
                )}
              </GlassPanel>
            ))}
          </div>
        </GlassCard>
      ) : (
        <GlassCard className="px-5 py-4 flex items-start gap-3 border-emerald-400/35 bg-emerald-500/12">
          <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-300 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
              All active constraints satisfied
            </h3>
            <p className="text-xs text-slate-700 dark:text-slate-200 mt-0.5 leading-relaxed">
              Every day fits inside your {formatCurrency(constraints.budget, constraints.currency)}{' '}
              budget ceiling, respects {constraints.dayStartTime}–{constraints.dayEndTime} active hours, maintains required transit gaps, and stays within placeholder venue opening times.
            </p>
          </div>
        </GlassCard>
      )}

      {/* Per-Day Breakdown Ledger */}
      <GlassCard className="overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/25 dark:border-white/15 bg-white/15 dark:bg-white/[0.04]">
          <h2 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
            Daily Budget & Active Hours Breakdown
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/25 dark:border-white/15 text-xs font-medium text-slate-700 dark:text-slate-300">
                <th className="py-2.5 px-5">Day</th>
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4 text-right">Stops</th>
                <th className="py-2.5 px-4 text-right">Active Time</th>
                <th className="py-2.5 px-4 text-right">Daily Spend</th>
                <th className="py-2.5 px-5 text-right">Day Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/20 dark:divide-white/10 text-sm font-mono tabular-nums">
              {audit.dailyTotals.map((day) => {
                const capExceeded =
                  constraints.enforceDailyCap && day.cost > constraints.dailyBudgetCap;
                const paceExceeded = day.activeMinutes > paceCapMin;
                const dayIssues = audit.violations.filter(
                  (v) => v.dayNumber === day.dayNumber
                ).length;

                return (
                  <tr
                    key={day.dayNumber}
                    className="hover:bg-white/20 dark:hover:bg-white/[0.05] transition-colors"
                  >
                    <td className="py-3 px-5 font-sans font-medium text-slate-950 dark:text-white">
                      Day {day.dayNumber}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">
                      {day.date}
                    </td>
                    <td className="py-3 px-4 text-right text-xs text-slate-800 dark:text-slate-200">
                      {day.activityCount}
                    </td>
                    <td
                      className={`py-3 px-4 text-right text-xs ${
                        paceExceeded
                          ? 'text-rose-700 dark:text-rose-300 font-semibold'
                          : 'text-slate-950 dark:text-white'
                      }`}
                    >
                      {formatMinutesToDuration(day.activeMinutes)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right text-xs ${
                        capExceeded
                          ? 'text-rose-700 dark:text-rose-300 font-semibold'
                          : 'text-slate-950 dark:text-white'
                      }`}
                    >
                      {formatCurrency(day.cost, constraints.currency)}
                    </td>
                    <td className="py-3 px-5 text-right font-sans">
                      {dayIssues === 0 ? (
                        <span className="text-xs text-emerald-800 dark:text-emerald-300 font-medium">
                          Valid
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onJumpToActivity(day.dayNumber)}
                          className="text-xs text-rose-800 dark:text-rose-300 hover:underline font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded"
                        >
                          {dayIssues} {dayIssues === 1 ? 'issue' : 'issues'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
};
