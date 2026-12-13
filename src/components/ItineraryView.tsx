import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  MinusCircle,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Undo2,
  X,
  XCircle,
} from 'lucide-react';
import {
  Activity,
  ActivityCategory,
  ConstraintAuditReport,
  DayPlan,
  Itinerary,
  TripConstraints,
} from '../types/travel';
import {
  formatCurrency,
  formatMinutesToDuration,
  parseTimeToMinutes,
  sortActivitiesChronologically,
} from '../lib/constraints';
import { WeatherForecastWidget } from './WeatherForecastWidget';
import {
  GlassButton,
  GlassCard,
  GlassInput,
  GlassPanel,
  GlassSelect,
} from './glass/GlassPrimitives';

interface ItineraryViewProps {
  itinerary: Itinerary;
  constraints: TripConstraints;
  audit: ConstraintAuditReport;
  selectedDay: number | 'all';
  onSelectDay: (day: number | 'all') => void;
  highlightedActivityId: string | null;
  onUpdateActivity: (dayNumber: number, updated: Activity) => void;
  onDeleteActivity: (dayNumber: number, activityId: string) => void;
  onAddActivity: (dayNumber: number, newActivity: Activity) => void;
  canUndo: boolean;
  canReset: boolean;
  onUndo: () => void;
  onResetPlan: () => void;
  onOpenAudit: () => void;
  isLoading: boolean;
}

const CATEGORIES: ActivityCategory[] = [
  'sightseeing',
  'dining',
  'museum',
  'nature',
  'culture',
  'shopping',
  'transit',
  'rest',
];

function formatDateLabel(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export const ItineraryView: React.FC<ItineraryViewProps> = ({
  itinerary,
  constraints,
  audit,
  selectedDay,
  onSelectDay,
  highlightedActivityId,
  onUpdateActivity,
  onDeleteActivity,
  onAddActivity,
  canUndo,
  canReset,
  onUndo,
  onResetPlan,
  onOpenAudit,
  isLoading,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [addingToDay, setAddingToDay] = useState<number | null>(null);
  const [draft, setDraft] = useState<Activity | null>(null);

  const startEditing = (activity: Activity) => {
    setAddingToDay(null);
    setEditingId(activity.id);
    setDraft({ ...activity });
  };

  const cancelEditing = () => {
    setEditingId(null);
    setAddingToDay(null);
    setDraft(null);
  };

  const saveEditing = (dayNumber: number) => {
    if (!draft) return;
    const cleaned: Activity = {
      ...draft,
      title: draft.title.trim() || 'Untitled Activity',
      neighborhood: draft.neighborhood.trim() || 'Central',
      estimatedCost: Math.max(0, Math.round(Number(draft.estimatedCost) || 0)),
    };
    if (addingToDay === dayNumber) {
      onAddActivity(dayNumber, cleaned);
    } else {
      onUpdateActivity(dayNumber, cleaned);
    }
    setEditingId(null);
    setAddingToDay(null);
    setDraft(null);
  };

  const handleQuickAdd = (day: DayPlan) => {
    const sorted = sortActivitiesChronologically(day.activities);
    const last = sorted[sorted.length - 1];
    let defaultStart = constraints.dayStartTime;
    let defaultEnd = '10:30';

    if (last) {
      const lastEndMin = parseTimeToMinutes(last.endTime) ?? 600;
      const gap = Math.max(constraints.minTransitMinutes, 15);
      const startMin = Math.min(22 * 60, lastEndMin + gap);
      const endMin = Math.min(23 * 60 + 30, startMin + 60);
      defaultStart = `${String(Math.floor(startMin / 60)).padStart(2, '0')}:${String(
        startMin % 60
      ).padStart(2, '0')}`;
      defaultEnd = `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(
        endMin % 60
      ).padStart(2, '0')}`;
    }

    const newAct: Activity = {
      id: `d${day.dayNumber}-custom-${Date.now().toString(36)}`,
      title: 'New Custom Stop',
      category: 'sightseeing',
      neighborhood: last?.neighborhood ?? 'Central',
      startTime: defaultStart,
      endTime: defaultEnd,
      estimatedCost: 25,
      openingHoursStart: '08:00',
      openingHoursEnd: '21:00',
      notes: 'Custom stop added to itinerary.',
    };

    setEditingId(null);
    setAddingToDay(day.dayNumber);
    setDraft(newAct);
  };

  if (isLoading) {
    return (
      <div className="space-y-5">
        <div className="space-y-2">
          <div className="h-7 w-64 bg-white/30 dark:bg-white/15 rounded-xl animate-pulse" />
          <div className="h-4 w-96 max-w-full bg-white/20 dark:bg-white/10 rounded-xl animate-pulse" />
        </div>
        {[1, 2].map((d) => (
          <GlassCard key={d} className="overflow-hidden">
            <div className="px-5 py-4 border-b border-white/25 dark:border-white/15 flex justify-between">
              <div className="h-4 w-56 bg-white/30 dark:bg-white/15 rounded animate-pulse" />
              <div className="h-4 w-24 bg-white/30 dark:bg-white/15 rounded animate-pulse" />
            </div>
            <div className="p-4 space-y-3">
              {[1, 2, 3].map((row) => (
                <div
                  key={row}
                  className="p-4 rounded-xl bg-white/15 dark:bg-white/5 flex items-center gap-6"
                >
                  <div className="h-4 w-24 bg-white/25 dark:bg-white/10 rounded animate-pulse shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-52 bg-white/30 dark:bg-white/15 rounded animate-pulse" />
                    <div className="h-3 w-80 max-w-full bg-white/20 dark:bg-white/10 rounded animate-pulse" />
                  </div>
                  <div className="h-4 w-14 bg-white/25 dark:bg-white/10 rounded animate-pulse shrink-0" />
                </div>
              ))}
            </div>
          </GlassCard>
        ))}
      </div>
    );
  }

  const visibleDays =
    selectedDay === 'all'
      ? itinerary.days
      : itinerary.days.filter((d) => d.dayNumber === selectedDay);

  const query = searchQuery.trim().toLowerCase();

  return (
    <div className="space-y-5">
      {/* Plan Heading & Controls */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-950 dark:text-white tracking-tight text-balance">
            {itinerary.title}
          </h1>
          <p className="text-sm text-slate-700 dark:text-slate-300 mt-1 max-w-2xl leading-relaxed">
            {itinerary.summary}
          </p>
        </div>

        {/* Search & Revert Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canUndo && (
            <GlassButton
              variant="secondary"
              onClick={() => {
                cancelEditing();
                onUndo();
              }}
            >
              <Undo2 className="w-3.5 h-3.5" />
              Undo
            </GlassButton>
          )}

          {canReset && (
            <GlassButton
              variant="secondary"
              onClick={() => {
                cancelEditing();
                onResetPlan();
              }}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Plan
            </GlassButton>
          )}

          <div className="relative w-full sm:w-56">
            <Search className="w-4 h-4 text-slate-600 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <GlassInput
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter stops or areas..."
              className="pl-9 pr-3 py-2 text-xs"
            />
          </div>
        </div>
      </div>

      {/* Live Destination Weather Forecast */}
      <WeatherForecastWidget
        destination={constraints.destination}
        startDate={constraints.startDate}
        endDate={constraints.endDate}
      />

      {/* Day Filter Segmented Glass Bar */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => onSelectDay('all')}
          className={`px-3.5 py-2 text-xs font-medium rounded-xl border transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
            selectedDay === 'all'
              ? 'bg-gradient-to-r from-cyan-500 to-sky-600 text-white border-white/30 shadow-[0_4px_18px_rgba(6,182,212,0.34)]'
              : 'bg-white/30 dark:bg-slate-900/35 text-slate-800 dark:text-slate-200 border-white/35 dark:border-white/20 backdrop-blur-md hover:bg-white/50 dark:hover:bg-slate-900/50'
          }`}
        >
          All Days ({itinerary.days.length})
        </button>

        {itinerary.days.map((day) => {
          const dayViolations = audit.violations.filter(
            (v) => v.dayNumber === day.dayNumber
          ).length;
          const active = selectedDay === day.dayNumber;
          return (
            <button
              key={day.dayNumber}
              type="button"
              onClick={() => onSelectDay(day.dayNumber)}
              className={`px-3.5 py-2 text-xs font-medium rounded-xl border transition-all duration-200 whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                active
                  ? 'bg-gradient-to-r from-cyan-500 to-sky-600 text-white border-white/30 shadow-[0_4px_18px_rgba(6,182,212,0.34)]'
                  : 'bg-white/30 dark:bg-slate-900/35 text-slate-800 dark:text-slate-200 border-white/35 dark:border-white/20 backdrop-blur-md hover:bg-white/50 dark:hover:bg-slate-900/50'
              }`}
            >
              <span>
                Day {day.dayNumber} · {formatDateLabel(day.date)}
              </span>
              {dayViolations > 0 && (
                <AlertTriangle
                  className={`w-3.5 h-3.5 ${
                    active ? 'text-amber-200' : 'text-rose-600 dark:text-rose-400'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Days List — Each Day as a GlassCard with Nested Lighter Glass Chips */}
      <div className="space-y-5">
        {visibleDays.map((day) => {
          const sorted = sortActivitiesChronologically(day.activities);
          const filtered = query
            ? sorted.filter(
                (a) =>
                  a.title.toLowerCase().includes(query) ||
                  a.neighborhood.toLowerCase().includes(query) ||
                  a.category.toLowerCase().includes(query) ||
                  a.notes.toLowerCase().includes(query)
              )
            : sorted;

          const dayStat = audit.dailyTotals.find(
            (d) => d.dayNumber === day.dayNumber
          );
          const dayCostOver =
            constraints.enforceDailyCap &&
            (dayStat?.cost ?? 0) > constraints.dailyBudgetCap;

          return (
            <GlassCard key={day.dayNumber} className="overflow-hidden">
              {/* Day Header */}
              <div className="px-5 py-4 border-b border-white/25 dark:border-white/15 bg-white/15 dark:bg-white/[0.04] flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 font-mono tabular-nums">
                    <span className="font-semibold text-cyan-900 dark:text-cyan-300">
                      Day {day.dayNumber}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDateLabel(day.date)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{day.date}</span>
                  </div>
                  <h2 className="font-display text-base font-semibold text-slate-950 dark:text-white mt-0.5">
                    {day.theme}
                  </h2>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right font-mono tabular-nums">
                    <div
                      className={`text-sm font-semibold ${
                        dayCostOver
                          ? 'text-rose-700 dark:text-rose-300'
                          : 'text-slate-950 dark:text-white'
                      }`}
                    >
                      {formatCurrency(dayStat?.cost ?? 0, constraints.currency)}
                    </div>
                    <div className="text-[11px] text-slate-700 dark:text-slate-300">
                      {formatMinutesToDuration(dayStat?.activeMinutes ?? 0)} active
                    </div>
                  </div>

                  <GlassButton
                    variant="secondary"
                    size="sm"
                    onClick={() => handleQuickAdd(day)}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Stop
                  </GlassButton>
                </div>
              </div>

              {/* Activities Timeline */}
              {filtered.length === 0 && addingToDay !== day.dayNumber ? (
                <div className="px-5 py-8 text-center text-sm text-slate-700 dark:text-slate-300">
                  {query
                    ? `No stops match "${searchQuery}" on Day ${day.dayNumber}.`
                    : `No activities scheduled yet for Day ${day.dayNumber}.`}
                </div>
              ) : (
                <div className="p-4 space-y-2.5">
                  {filtered.map((activity, idx) => {
                    const startMin = parseTimeToMinutes(activity.startTime);
                    const endMin = parseTimeToMinutes(activity.endTime);
                    const durationMin =
                      startMin !== null && endMin !== null && endMin > startMin
                        ? endMin - startMin
                        : 0;

                    const itemViolations =
                      audit.activityViolations[activity.id] ?? [];
                    const isEditing = editingId === activity.id && draft !== null;
                    const isHighlighted = highlightedActivityId === activity.id;

                    const prev = idx > 0 ? filtered[idx - 1] : null;
                    const prevEndMin = prev ? parseTimeToMinutes(prev.endTime) : null;
                    const gapMin =
                      prev && prevEndMin !== null && startMin !== null
                        ? startMin - prevEndMin
                        : null;

                    const sameArea =
                      prev &&
                      prev.neighborhood.trim().toLowerCase() ===
                        activity.neighborhood.trim().toLowerCase();
                    const requiredGap = sameArea
                      ? Math.min(10, constraints.minTransitMinutes)
                      : constraints.minTransitMinutes;
                    const gapIssue =
                      gapMin !== null && (gapMin < 0 || gapMin < requiredGap);

                    return (
                      <React.Fragment key={activity.id}>
                        {/* Transit Gap Strip between consecutive stops */}
                        {!query && gapMin !== null && prev && (
                          <div
                            className={`px-4 py-1.5 rounded-xl text-[11px] font-mono tabular-nums flex items-center justify-between border ${
                              gapMin < 0
                                ? 'bg-rose-500/15 border-rose-400/35 text-rose-900 dark:text-rose-200'
                                : gapIssue
                                  ? 'bg-amber-500/15 border-amber-400/35 text-amber-950 dark:text-amber-200'
                                  : 'bg-white/15 dark:bg-white/[0.04] border-white/25 dark:border-white/10 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            <span>
                              {gapMin < 0
                                ? `Time overlap: ${Math.abs(gapMin)}m collision between ${prev.endTime} and ${activity.startTime}`
                                : `${gapMin}m transit buffer · ${prev.neighborhood} → ${activity.neighborhood}`}
                              {gapMin >= 0 && gapIssue
                                ? ` (below ${requiredGap}m rule)`
                                : ''}
                            </span>
                            {prev.transitNotes && (
                              <span className="hidden md:inline text-slate-600 dark:text-slate-400 font-sans truncate max-w-md">
                                {prev.transitNotes}
                              </span>
                            )}
                          </div>
                        )}

                        {/* Activity Chip or Elevated Glass Inline Editor (backdrop-blur-2xl) */}
                        {isEditing && draft ? (
                          <div className="glass-modal rounded-2xl p-4 space-y-3">
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                              <div className="md:col-span-5">
                                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                                  Activity title
                                </label>
                                <GlassInput
                                  type="text"
                                  value={draft.title}
                                  onChange={(e) =>
                                    setDraft({ ...draft, title: e.target.value })
                                  }
                                  className="py-1.5"
                                />
                              </div>

                              <div className="md:col-span-3">
                                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                                  Neighborhood
                                </label>
                                <GlassInput
                                  type="text"
                                  value={draft.neighborhood}
                                  onChange={(e) =>
                                    setDraft({
                                      ...draft,
                                      neighborhood: e.target.value,
                                    })
                                  }
                                  className="py-1.5"
                                />
                              </div>

                              <div className="md:col-span-2">
                                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                                  Category
                                </label>
                                <GlassSelect
                                  value={draft.category}
                                  onChange={(e) =>
                                    setDraft({
                                      ...draft,
                                      category: e.target.value as ActivityCategory,
                                    })
                                  }
                                  className="px-2 py-1.5"
                                >
                                  {CATEGORIES.map((c) => (
                                    <option key={c} value={c}>
                                      {capitalize(c)}
                                    </option>
                                  ))}
                                </GlassSelect>
                              </div>

                              <div className="md:col-span-2">
                                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                                  Cost ({constraints.currency})
                                </label>
                                <GlassInput
                                  type="number"
                                  min={0}
                                  value={draft.estimatedCost}
                                  onChange={(e) =>
                                    setDraft({
                                      ...draft,
                                      estimatedCost: Number(e.target.value) || 0,
                                    })
                                  }
                                  className="py-1.5 font-mono tabular-nums"
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-2 md:grid-cols-12 gap-3">
                              <div className="md:col-span-2">
                                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                                  Start time
                                </label>
                                <GlassInput
                                  type="time"
                                  value={draft.startTime}
                                  onChange={(e) =>
                                    setDraft({
                                      ...draft,
                                      startTime: e.target.value,
                                    })
                                  }
                                  className="px-2 py-1.5 text-xs font-mono tabular-nums"
                                />
                              </div>

                              <div className="md:col-span-2">
                                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                                  End time
                                </label>
                                <GlassInput
                                  type="time"
                                  value={draft.endTime}
                                  onChange={(e) =>
                                    setDraft({ ...draft, endTime: e.target.value })
                                  }
                                  className="px-2 py-1.5 text-xs font-mono tabular-nums"
                                />
                              </div>

                              <div className="md:col-span-2">
                                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                                  Venue opens
                                </label>
                                <GlassInput
                                  type="time"
                                  value={draft.openingHoursStart ?? ''}
                                  onChange={(e) =>
                                    setDraft({
                                      ...draft,
                                      openingHoursStart: e.target.value || undefined,
                                    })
                                  }
                                  className="px-2 py-1.5 text-xs font-mono tabular-nums"
                                />
                              </div>

                              <div className="md:col-span-2">
                                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                                  Venue closes
                                </label>
                                <GlassInput
                                  type="time"
                                  value={draft.openingHoursEnd ?? ''}
                                  onChange={(e) =>
                                    setDraft({
                                      ...draft,
                                      openingHoursEnd: e.target.value || undefined,
                                    })
                                  }
                                  className="px-2 py-1.5 text-xs font-mono tabular-nums"
                                />
                              </div>

                              <div className="col-span-2 md:col-span-4">
                                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                                  Notes
                                </label>
                                <GlassInput
                                  type="text"
                                  value={draft.notes}
                                  onChange={(e) =>
                                    setDraft({ ...draft, notes: e.target.value })
                                  }
                                  className="py-1.5 text-xs"
                                />
                              </div>
                            </div>

                            <div className="flex items-center justify-end gap-2 pt-1">
                              <GlassButton
                                variant="secondary"
                                size="sm"
                                onClick={cancelEditing}
                              >
                                <X className="w-3.5 h-3.5" />
                                Cancel
                              </GlassButton>
                              <GlassButton
                                variant="primary"
                                size="sm"
                                onClick={() => saveEditing(day.dayNumber)}
                              >
                                <Check className="w-3.5 h-3.5" />
                                Save Changes
                              </GlassButton>
                            </div>
                          </div>
                        ) : (
                          <GlassPanel
                            id={`activity-${activity.id}`}
                            className={`px-4 py-3.5 flex flex-col sm:flex-row sm:items-start gap-3 sm:gap-5 ${
                              isHighlighted
                                ? 'ring-2 ring-cyan-400 bg-cyan-500/15 dark:bg-cyan-400/15'
                                : itemViolations.length > 0
                                  ? 'bg-rose-500/12 border-rose-400/35 hover:bg-rose-500/18'
                                  : 'hover:bg-white/30 dark:hover:bg-white/10'
                            }`}
                          >
                            {/* Column 1: Time Slot */}
                            <div className="sm:w-32 shrink-0 font-mono tabular-nums">
                              <div className="text-sm font-medium text-slate-950 dark:text-white">
                                {activity.startTime} – {activity.endTime}
                              </div>
                              <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                                {formatMinutesToDuration(durationMin)}
                              </div>
                            </div>

                            {/* Column 2: Details (Unboxed metadata discipline) */}
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-semibold text-slate-950 dark:text-white">
                                {activity.title}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-700 dark:text-slate-300 mt-0.5">
                                <span>{capitalize(activity.category)}</span>
                                <span aria-hidden="true">·</span>
                                <span>{activity.neighborhood}</span>
                                {activity.openingHoursStart &&
                                  activity.openingHoursEnd && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono tabular-nums">
                                        Hours {activity.openingHoursStart}–
                                        {activity.openingHoursEnd}
                                      </span>
                                    </>
                                  )}
                              </div>

                              {activity.notes && (
                                <p className="text-xs text-slate-700 dark:text-slate-300 mt-1.5 leading-relaxed">
                                  {activity.notes}
                                </p>
                              )}

                              {itemViolations.length > 0 && (
                                <div className="mt-2 space-y-1">
                                  {itemViolations.map((v) => (
                                    <div
                                      key={v.id}
                                      className="flex items-start gap-1.5 text-xs text-rose-900 dark:text-rose-200"
                                    >
                                      <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-rose-600 dark:text-rose-400" />
                                      <span>{v.detail}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            {/* Column 3: Cost & Row Actions */}
                            <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-start gap-2 shrink-0">
                              <div className="text-sm font-semibold font-mono tabular-nums text-slate-950 dark:text-white">
                                {formatCurrency(
                                  activity.estimatedCost,
                                  constraints.currency
                                )}
                              </div>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => startEditing(activity)}
                                  aria-label={`Edit ${activity.title}`}
                                  className="p-1.5 text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-white/40 dark:hover:bg-white/15 rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onDeleteActivity(day.dayNumber, activity.id)
                                  }
                                  aria-label={`Delete ${activity.title}`}
                                  className="p-1.5 text-slate-700 dark:text-slate-300 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-500/15 rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </GlassPanel>
                        )}
                      </React.Fragment>
                    );
                  })}

                  {/* Elevated Glass Inline Draft Row when adding a new stop */}
                  {addingToDay === day.dayNumber && draft && (
                    <div className="glass-modal rounded-2xl p-4 space-y-3">
                      <div className="text-xs font-semibold text-cyan-800 dark:text-cyan-300">
                        New stop for Day {day.dayNumber}
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                        <div className="md:col-span-5">
                          <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                            Activity title
                          </label>
                          <GlassInput
                            type="text"
                            value={draft.title}
                            onChange={(e) =>
                              setDraft({ ...draft, title: e.target.value })
                            }
                            className="py-1.5"
                          />
                        </div>

                        <div className="md:col-span-3">
                          <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                            Neighborhood
                          </label>
                          <GlassInput
                            type="text"
                            value={draft.neighborhood}
                            onChange={(e) =>
                              setDraft({ ...draft, neighborhood: e.target.value })
                            }
                            className="py-1.5"
                          />
                        </div>

                        <div className="md:col-span-2">
                          <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                            Category
                          </label>
                          <GlassSelect
                            value={draft.category}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                category: e.target.value as ActivityCategory,
                              })
                            }
                            className="px-2 py-1.5"
                          >
                            {CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {capitalize(c)}
                              </option>
                            ))}
                          </GlassSelect>
                        </div>

                        <div className="md:col-span-2">
                          <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                            Cost ({constraints.currency})
                          </label>
                          <GlassInput
                            type="number"
                            min={0}
                            value={draft.estimatedCost}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                estimatedCost: Number(e.target.value) || 0,
                              })
                            }
                            className="py-1.5 font-mono tabular-nums"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 md:grid-cols-12 gap-3">
                        <div className="md:col-span-2">
                          <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                            Start time
                          </label>
                          <GlassInput
                            type="time"
                            value={draft.startTime}
                            onChange={(e) =>
                              setDraft({ ...draft, startTime: e.target.value })
                            }
                            className="px-2 py-1.5 text-xs font-mono tabular-nums"
                          />
                        </div>

                        <div className="md:col-span-2">
                          <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                            End time
                          </label>
                          <GlassInput
                            type="time"
                            value={draft.endTime}
                            onChange={(e) =>
                              setDraft({ ...draft, endTime: e.target.value })
                            }
                            className="px-2 py-1.5 text-xs font-mono tabular-nums"
                          />
                        </div>

                        <div className="md:col-span-2">
                          <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                            Venue opens
                          </label>
                          <GlassInput
                            type="time"
                            value={draft.openingHoursStart ?? ''}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                openingHoursStart: e.target.value || undefined,
                              })
                            }
                            className="px-2 py-1.5 text-xs font-mono tabular-nums"
                          />
                        </div>

                        <div className="md:col-span-2">
                          <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                            Venue closes
                          </label>
                          <GlassInput
                            type="time"
                            value={draft.openingHoursEnd ?? ''}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                openingHoursEnd: e.target.value || undefined,
                              })
                            }
                            className="px-2 py-1.5 text-xs font-mono tabular-nums"
                          />
                        </div>

                        <div className="col-span-2 md:col-span-4">
                          <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                            Notes
                          </label>
                          <GlassInput
                            type="text"
                            value={draft.notes}
                            onChange={(e) =>
                              setDraft({ ...draft, notes: e.target.value })
                            }
                            className="py-1.5 text-xs"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <GlassButton
                          variant="secondary"
                          size="sm"
                          onClick={cancelEditing}
                        >
                          <X className="w-3.5 h-3.5" />
                          Cancel
                        </GlassButton>
                        <GlassButton
                          variant="primary"
                          size="sm"
                          onClick={() => saveEditing(day.dayNumber)}
                        >
                          <Check className="w-3.5 h-3.5" />
                          Save Stop
                        </GlassButton>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </GlassCard>
          );
        })}
      </div>

      {/* Frosted Bottom Audit Panel — 7 Deterministic Rules Overview */}
      <GlassCard className="overflow-hidden" aria-label="Audit rules overview">
        <div className="px-5 py-3.5 border-b border-white/25 dark:border-white/15 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
              7-Rule Constraint Audit Summary
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
              {audit.passedCount} / {audit.activeRuleCount} passed
            </span>
          </div>
          <GlassButton variant="secondary" size="sm" onClick={onOpenAudit}>
            Full Audit Ledger
            <ArrowRight className="w-3.5 h-3.5" />
          </GlassButton>
        </div>

        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
          {audit.rules.map((rule) => (
            <GlassPanel
              key={rule.ruleId}
              className={`px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                rule.status === 'fail'
                  ? 'bg-rose-500/12 border-rose-400/35'
                  : rule.status === 'pass'
                    ? 'bg-emerald-500/10 border-emerald-400/25'
                    : ''
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-950 dark:text-white truncate">
                  {rule.label}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-700 dark:text-slate-300 truncate">
                  {rule.actual}
                </div>
              </div>

              {rule.status === 'pass' && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-800 dark:text-emerald-300 shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Pass
                </span>
              )}
              {rule.status === 'fail' && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-800 dark:text-rose-300 shrink-0">
                  <XCircle className="w-3.5 h-3.5" />
                  Fail ({rule.violations.length})
                </span>
              )}
              {rule.status === 'skipped' && (
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-400 shrink-0">
                  <MinusCircle className="w-3.5 h-3.5" />
                  Off
                </span>
              )}
            </GlassPanel>
          ))}
        </div>
      </GlassCard>
    </div>
  );
};
