import {
  Activity,
  ConstraintAuditReport,
  ConstraintRuleResult,
  ConstraintViolation,
  CurrencyCode,
  Itinerary,
  TripConstraints,
} from '../types/travel';
import {
  CURRENCY_RATES_FROM_USD,
  CURRENCY_SYMBOLS,
  PACE_LIMITS_MINUTES,
} from '../data/presets';

export function parseTimeToMinutes(timeStr?: string): number | null {
  if (!timeStr) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function formatMinutesToDuration(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function convertCurrencyAmount(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode
): number {
  if (from === to) return Math.round(amount);
  const fromRate = CURRENCY_RATES_FROM_USD[from] ?? 1;
  const toRate = CURRENCY_RATES_FROM_USD[to] ?? 1;
  const inUsd = amount / fromRate;
  const converted = inUsd * toRate;
  if (to === 'INR' || to === 'JPY') {
    return Math.round(converted / 50) * 50;
  }
  return Math.round(converted);
}

export function formatCurrency(amount: number, currency: CurrencyCode): string {
  const symbol = CURRENCY_SYMBOLS[currency] ?? '$';
  const rounded = Math.round(amount);
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return `${symbol}${rounded.toLocaleString(locale)}`;
}

export function calculateDayCount(startDate: string, endDate: string): number {
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 3;
  const diffDays = Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  return Math.max(1, Math.min(10, diffDays));
}

export function getDateRangeList(startDate: string, endDate: string): string[] {
  const count = calculateDayCount(startDate, endDate);
  const base = new Date(`${startDate}T00:00:00`);
  if (Number.isNaN(base.getTime())) {
    return ['2026-12-14', '2026-12-15', '2026-12-16'];
  }
  const dates: string[] = [];
  for (let i = 0; i < count; i++) {
    const next = new Date(base);
    next.setDate(base.getDate() + i);
    const yyyy = next.getFullYear();
    const mm = String(next.getMonth() + 1).padStart(2, '0');
    const dd = String(next.getDate()).padStart(2, '0');
    dates.push(`${yyyy}-${mm}-${dd}`);
  }
  return dates;
}

export function sortActivitiesChronologically(activities: Activity[]): Activity[] {
  return [...activities].sort((a, b) => {
    const aStart = parseTimeToMinutes(a.startTime) ?? 0;
    const bStart = parseTimeToMinutes(b.startTime) ?? 0;
    if (aStart !== bStart) return aStart - bStart;
    const aEnd = parseTimeToMinutes(a.endTime) ?? 0;
    const bEnd = parseTimeToMinutes(b.endTime) ?? 0;
    return aEnd - bEnd;
  });
}

export function evaluateItinerary(
  itinerary: Itinerary,
  constraints: TripConstraints
): ConstraintAuditReport {
  const currency = constraints.currency;
  const dayStartMin = parseTimeToMinutes(constraints.dayStartTime) ?? 510;
  const dayEndMin = parseTimeToMinutes(constraints.dayEndTime) ?? 1260;
  const paceCapMin = PACE_LIMITS_MINUTES[constraints.pace];

  const allViolations: ConstraintViolation[] = [];
  const activityViolations: Record<string, ConstraintViolation[]> = {};

  const recordViolation = (v: ConstraintViolation) => {
    allViolations.push(v);
    if (v.activityId) {
      activityViolations[v.activityId] = [...(activityViolations[v.activityId] ?? []), v];
    }
    if (v.secondaryActivityId) {
      activityViolations[v.secondaryActivityId] = [
        ...(activityViolations[v.secondaryActivityId] ?? []),
        v,
      ];
    }
  };

  let totalSpend = 0;
  const dailyTotals: ConstraintAuditReport['dailyTotals'] = [];

  const budgetViolations: ConstraintViolation[] = [];
  const dailyCapViolations: ConstraintViolation[] = [];
  const windowViolations: ConstraintViolation[] = [];
  const overlapViolations: ConstraintViolation[] = [];
  const bufferViolations: ConstraintViolation[] = [];
  const openingViolations: ConstraintViolation[] = [];
  const paceViolations: ConstraintViolation[] = [];

  let minObservedGap: number | null = null;
  let maxObservedDayMinutes = 0;
  let maxObservedDayCost = 0;
  let totalOpeningChecked = 0;

  for (const day of itinerary.days) {
    const sorted = sortActivitiesChronologically(day.activities);
    let dayCost = 0;
    let dayActiveMinutes = 0;

    for (let i = 0; i < sorted.length; i++) {
      const act = sorted[i];
      dayCost += Math.max(0, Number(act.estimatedCost) || 0);

      const startMin = parseTimeToMinutes(act.startTime);
      const endMin = parseTimeToMinutes(act.endTime);

      if (startMin === null || endMin === null || endMin <= startMin) {
        const v: ConstraintViolation = {
          id: `win-invalid-${day.dayNumber}-${act.id}`,
          ruleId: 'time_window',
          severity: 'error',
          dayNumber: day.dayNumber,
          activityId: act.id,
          summary: `Invalid duration on Day ${day.dayNumber}: ${act.title}`,
          detail: `Start (${act.startTime}) must precede end (${act.endTime}).`,
        };
        windowViolations.push(v);
        recordViolation(v);
      } else {
        dayActiveMinutes += endMin - startMin;

        // Rule 3: Active day time window
        if (startMin < dayStartMin || endMin > dayEndMin) {
          const v: ConstraintViolation = {
            id: `win-bounds-${day.dayNumber}-${act.id}`,
            ruleId: 'time_window',
            severity: 'error',
            dayNumber: day.dayNumber,
            activityId: act.id,
            summary: `Outside daily hours on Day ${day.dayNumber}: ${act.title}`,
            detail: `Scheduled ${act.startTime}–${act.endTime}, outside allowed window ${constraints.dayStartTime}–${constraints.dayEndTime}.`,
          };
          windowViolations.push(v);
          recordViolation(v);
        }

        // Rule 6: Placeholder opening hours check
        const openStart = parseTimeToMinutes(act.openingHoursStart);
        const openEnd = parseTimeToMinutes(act.openingHoursEnd);
        if (openStart !== null && openEnd !== null) {
          totalOpeningChecked += 1;
          if (startMin < openStart || endMin > openEnd) {
            const v: ConstraintViolation = {
              id: `open-${day.dayNumber}-${act.id}`,
              ruleId: 'opening_hours',
              severity: 'error',
              dayNumber: day.dayNumber,
              activityId: act.id,
              summary: `Outside venue hours on Day ${day.dayNumber}: ${act.title}`,
              detail: `Scheduled ${act.startTime}–${act.endTime}, while placeholder venue hours are ${act.openingHoursStart}–${act.openingHoursEnd}.`,
            };
            openingViolations.push(v);
            recordViolation(v);
          }
        }
      }

      // Pairwise checks against previous activity
      if (i > 0) {
        const prev = sorted[i - 1];
        const prevEnd = parseTimeToMinutes(prev.endTime);
        if (prevEnd !== null && startMin !== null) {
          const gap = startMin - prevEnd;
          if (minObservedGap === null || gap < minObservedGap) {
            minObservedGap = gap;
          }

          if (gap < 0) {
            const overlapMins = Math.abs(gap);
            const v: ConstraintViolation = {
              id: `overlap-${day.dayNumber}-${prev.id}-${act.id}`,
              ruleId: 'no_overlaps',
              severity: 'error',
              dayNumber: day.dayNumber,
              activityId: act.id,
              secondaryActivityId: prev.id,
              summary: `${overlapMins} min overlap on Day ${day.dayNumber}`,
              detail: `"${prev.title}" ends at ${prev.endTime}, colliding with "${act.title}" starting at ${act.startTime}.`,
            };
            overlapViolations.push(v);
            recordViolation(v);
          } else if (constraints.minTransitMinutes > 0 && gap < constraints.minTransitMinutes) {
            const sameArea =
              prev.neighborhood.trim().toLowerCase() === act.neighborhood.trim().toLowerCase();
            // Require full buffer between neighborhoods, or at least half buffer within same neighborhood
            const requiredGap = sameArea
              ? Math.min(10, constraints.minTransitMinutes)
              : constraints.minTransitMinutes;
            if (gap < requiredGap) {
              const v: ConstraintViolation = {
                id: `buffer-${day.dayNumber}-${prev.id}-${act.id}`,
                ruleId: 'transit_buffers',
                severity: 'warning',
                dayNumber: day.dayNumber,
                activityId: act.id,
                secondaryActivityId: prev.id,
                summary: `Short transit gap (${gap}m) on Day ${day.dayNumber}`,
                detail: `Only ${gap} min between "${prev.title}" (${prev.neighborhood}, ends ${prev.endTime}) and "${act.title}" (${act.neighborhood}, starts ${act.startTime}). Required: ${requiredGap} min.`,
              };
              bufferViolations.push(v);
              recordViolation(v);
            }
          }
        }
      }
    }

    totalSpend += dayCost;
    if (dayCost > maxObservedDayCost) maxObservedDayCost = dayCost;
    if (dayActiveMinutes > maxObservedDayMinutes) maxObservedDayMinutes = dayActiveMinutes;

    dailyTotals.push({
      dayNumber: day.dayNumber,
      date: day.date,
      cost: dayCost,
      activeMinutes: dayActiveMinutes,
      activityCount: sorted.length,
    });

    // Rule 2: Daily budget cap
    if (constraints.enforceDailyCap && dayCost > constraints.dailyBudgetCap) {
      const over = dayCost - constraints.dailyBudgetCap;
      const v: ConstraintViolation = {
        id: `daily-cap-${day.dayNumber}`,
        ruleId: 'daily_budget_cap',
        severity: 'error',
        dayNumber: day.dayNumber,
        summary: `Day ${day.dayNumber} exceeds daily cap by ${formatCurrency(over, currency)}`,
        detail: `Day ${day.dayNumber} totals ${formatCurrency(dayCost, currency)} vs daily limit ${formatCurrency(constraints.dailyBudgetCap, currency)}.`,
      };
      dailyCapViolations.push(v);
      recordViolation(v);
    }

    // Rule 7: Daily pace ceiling
    if (dayActiveMinutes > paceCapMin) {
      const overMin = dayActiveMinutes - paceCapMin;
      const v: ConstraintViolation = {
        id: `pace-${day.dayNumber}`,
        ruleId: 'daily_pace',
        severity: 'warning',
        dayNumber: day.dayNumber,
        summary: `Day ${day.dayNumber} exceeds ${constraints.pace} pace by ${formatMinutesToDuration(overMin)}`,
        detail: `Scheduled ${formatMinutesToDuration(dayActiveMinutes)} of active time on Day ${day.dayNumber}, above the ${formatMinutesToDuration(paceCapMin)} ceiling for a ${constraints.pace} pace.`,
      };
      paceViolations.push(v);
      recordViolation(v);
    }
  }

  // Rule 1: Total budget ceiling
  const budgetRemaining = constraints.budget - totalSpend;
  if (totalSpend > constraints.budget) {
    const overage = totalSpend - constraints.budget;
    const v: ConstraintViolation = {
      id: 'total-budget-exceeded',
      ruleId: 'total_budget',
      severity: 'error',
      summary: `Total spend exceeds budget by ${formatCurrency(overage, currency)}`,
      detail: `Itinerary totals ${formatCurrency(totalSpend, currency)} across ${itinerary.days.length} days, exceeding your ${formatCurrency(constraints.budget, currency)} cap.`,
    };
    budgetViolations.push(v);
    recordViolation(v);
  }

  const rules: ConstraintRuleResult[] = [
    {
      ruleId: 'total_budget',
      label: 'Total Budget Ceiling',
      target: `≤ ${formatCurrency(constraints.budget, currency)}`,
      actual: formatCurrency(totalSpend, currency),
      status: budgetViolations.length === 0 ? 'pass' : 'fail',
      violations: budgetViolations,
    },
    {
      ruleId: 'daily_budget_cap',
      label: 'Daily Spend Cap',
      target: constraints.enforceDailyCap
        ? `≤ ${formatCurrency(constraints.dailyBudgetCap, currency)} / day`
        : 'Disabled',
      actual: constraints.enforceDailyCap
        ? `Peak ${formatCurrency(maxObservedDayCost, currency)} / day`
        : 'Not enforced',
      status: !constraints.enforceDailyCap
        ? 'skipped'
        : dailyCapViolations.length === 0
          ? 'pass'
          : 'fail',
      violations: dailyCapViolations,
    },
    {
      ruleId: 'time_window',
      label: 'Active Day Window',
      target: `${constraints.dayStartTime} – ${constraints.dayEndTime}`,
      actual:
        windowViolations.length === 0
          ? 'All events inside bounds'
          : `${windowViolations.length} out-of-window`,
      status: windowViolations.length === 0 ? 'pass' : 'fail',
      violations: windowViolations,
    },
    {
      ruleId: 'no_overlaps',
      label: 'Zero Time Overlaps',
      target: '0 collisions',
      actual:
        overlapViolations.length === 0
          ? '0 collisions'
          : `${overlapViolations.length} collision${overlapViolations.length > 1 ? 's' : ''}`,
      status: overlapViolations.length === 0 ? 'pass' : 'fail',
      violations: overlapViolations,
    },
    {
      ruleId: 'transit_buffers',
      label: 'Transit Buffer Gaps',
      target: `≥ ${constraints.minTransitMinutes}m cross-area`,
      actual:
        minObservedGap === null
          ? 'N/A'
          : minObservedGap < 0
            ? `${minObservedGap}m overlap`
            : `Min gap ${minObservedGap}m`,
      status: bufferViolations.length === 0 ? 'pass' : 'fail',
      violations: bufferViolations,
    },
    {
      ruleId: 'opening_hours',
      label: 'Venue Opening Hours',
      target: 'Within placeholder hours',
      actual:
        totalOpeningChecked === 0
          ? 'No hours specified'
          : openingViolations.length === 0
            ? `${totalOpeningChecked} / ${totalOpeningChecked} valid`
            : `${openingViolations.length} outside hours`,
      status: openingViolations.length === 0 ? 'pass' : 'fail',
      violations: openingViolations,
    },
    {
      ruleId: 'daily_pace',
      label: 'Daily Pace Limit',
      target: `≤ ${formatMinutesToDuration(paceCapMin)} (${constraints.pace})`,
      actual: `Peak ${formatMinutesToDuration(maxObservedDayMinutes)}`,
      status: paceViolations.length === 0 ? 'pass' : 'fail',
      violations: paceViolations,
    },
  ];

  const activeRules = rules.filter((r) => r.status !== 'skipped');
  const passedCount = activeRules.filter((r) => r.status === 'pass').length;

  return {
    rules,
    violations: allViolations,
    passedCount,
    activeRuleCount: activeRules.length,
    allPassed: passedCount === activeRules.length,
    totalSpend,
    budgetRemaining,
    dailyTotals,
    activityViolations,
  };
}
