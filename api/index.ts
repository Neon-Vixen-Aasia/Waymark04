import 'dotenv/config';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  Activity,
  ActivityCategory,
  AiProvider,
  CabinClass,
  ConstraintAuditReport,
  ConstraintRuleResult,
  ConstraintViolation,
  CurrencyCode,
  FlightIdea,
  FlightSearchResponse,
  GroundingSource,
  Itinerary,
  LiveFlightRecord,
  LiveFlightSearchResponse,
  PaceLevel,
  PlaceholderVenue,
  TripConstraints,
  WeatherDayForecast,
  WeatherForecastResponse,
  WeatherIconType,
} from '../src/types/travel';

// Self-contained deterministic helpers (mirrors src/lib/constraints.ts & src/data/presets.ts)
// kept inside api/index.ts so Vercel serverless Node ESM requires zero relative runtime imports.

const PACE_LIMITS_MINUTES: Record<PaceLevel, number> = {
  relaxed: 360,
  balanced: 510,
  packed: 660,
};

const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  USD: '$',
  EUR: '€',
  CAD: 'CA$',
  GBP: '£',
  JPY: '¥',
  INR: '₹',
};

const CURRENCY_RATES_FROM_USD: Record<CurrencyCode, number> = {
  USD: 1,
  EUR: 0.92,
  CAD: 1.38,
  GBP: 0.79,
  JPY: 154,
  INR: 84,
};

function parseTimeToMinutes(timeStr?: string): number | null {
  if (!timeStr) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function formatMinutesToDuration(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

function convertCurrencyAmount(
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

function formatCurrency(amount: number, currency: CurrencyCode): string {
  const symbol = CURRENCY_SYMBOLS[currency] ?? '$';
  const rounded = Math.round(amount);
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return `${symbol}${rounded.toLocaleString(locale)}`;
}

function calculateDayCount(startDate: string, endDate: string): number {
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 3;
  const diffDays = Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  return Math.max(1, Math.min(10, diffDays));
}

function getDateRangeList(startDate: string, endDate: string): string[] {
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

function sortActivitiesChronologically(activities: Activity[]): Activity[] {
  return [...activities].sort((a, b) => {
    const aStart = parseTimeToMinutes(a.startTime) ?? 0;
    const bStart = parseTimeToMinutes(b.startTime) ?? 0;
    if (aStart !== bStart) return aStart - bStart;
    const aEnd = parseTimeToMinutes(a.endTime) ?? 0;
    const bEnd = parseTimeToMinutes(b.endTime) ?? 0;
    return aEnd - bEnd;
  });
}

function evaluateItinerary(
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

const VALID_CATEGORIES = new Set<ActivityCategory>([
  'sightseeing',
  'dining',
  'museum',
  'nature',
  'transit',
  'culture',
  'shopping',
  'rest',
]);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add GEMINI_API_KEY in your deployment environment variables (or Settings > Secrets) to enable AI itineraries and fare lookups.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const ITINERARY_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: 'Concise itinerary title (4-8 words).' },
    summary: {
      type: Type.STRING,
      description: 'Two-sentence overview explaining how the plan fits the budget and schedule.',
    },
    days: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          dayNumber: { type: Type.INTEGER },
          date: { type: Type.STRING, description: 'YYYY-MM-DD' },
          theme: { type: Type.STRING, description: 'Short descriptive theme for the day.' },
          activities: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                category: {
                  type: Type.STRING,
                  description:
                    'One of: sightseeing, dining, museum, nature, transit, culture, shopping, rest',
                },
                neighborhood: { type: Type.STRING },
                startTime: { type: Type.STRING, description: '24h HH:MM format, e.g. 09:00' },
                endTime: { type: Type.STRING, description: '24h HH:MM format, e.g. 10:45' },
                estimatedCost: {
                  type: Type.NUMBER,
                  description: 'Total integer cost for ALL travelers combined in the trip currency.',
                },
                openingHoursStart: {
                  type: Type.STRING,
                  description: 'Placeholder opening time HH:MM (24h).',
                },
                openingHoursEnd: {
                  type: Type.STRING,
                  description: 'Placeholder closing time HH:MM (24h).',
                },
                transitNotes: {
                  type: Type.STRING,
                  description: 'Brief transit estimate to the next stop.',
                },
                notes: {
                  type: Type.STRING,
                  description: 'One practical sentence about the stop.',
                },
              },
              required: [
                'title',
                'category',
                'neighborhood',
                'startTime',
                'endTime',
                'estimatedCost',
                'openingHoursStart',
                'openingHoursEnd',
                'notes',
              ],
            },
          },
        },
        required: ['dayNumber', 'date', 'theme', 'activities'],
      },
    },
  },
  required: ['title', 'summary', 'days'],
};

const FLIGHT_IDEAS_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: {
      type: Type.STRING,
      description: 'Two concise sentences summarizing typical fares, hubs, and booking advice.',
    },
    flights: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          airline: { type: Type.STRING },
          route: { type: Type.STRING },
          departureAirport: { type: Type.STRING },
          arrivalAirport: { type: Type.STRING },
          stops: { type: Type.STRING },
          duration: { type: Type.STRING },
          cabin: { type: Type.STRING },
          estimatedFarePerPerson: { type: Type.INTEGER },
          estimatedFareInrPerPerson: { type: Type.INTEGER },
          bookingTip: { type: Type.STRING },
          highlights: { type: Type.STRING },
          bookingProvider: { type: Type.STRING },
        },
        required: [
          'airline',
          'route',
          'departureAirport',
          'arrivalAirport',
          'stops',
          'duration',
          'cabin',
          'estimatedFarePerPerson',
          'estimatedFareInrPerPerson',
          'bookingTip',
          'highlights',
        ],
      },
    },
  },
  required: ['summary', 'flights'],
};

interface RawItineraryPayload {
  title?: string;
  summary?: string;
  days?: Array<{
    dayNumber?: number;
    date?: string;
    theme?: string;
    activities?: Array<{
      title?: string;
      category?: string;
      neighborhood?: string;
      startTime?: string;
      endTime?: string;
      estimatedCost?: number;
      openingHoursStart?: string;
      openingHoursEnd?: string;
      transitNotes?: string;
      notes?: string;
    }>;
  }>;
}

function normalizeTime(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return fallback;
  const hh = Math.min(23, Math.max(0, Number(match[1])));
  const mm = Math.min(59, Math.max(0, Number(match[2])));
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function normalizeItinerary(
  raw: RawItineraryPayload,
  constraints: TripConstraints,
  expectedDates: string[]
): Itinerary {
  const rawDays = Array.isArray(raw.days) ? raw.days : [];
  const days = expectedDates.map((dateStr, idx) => {
    const src = rawDays[idx];
    const activities: Activity[] = (src?.activities ?? []).map((item, actIdx) => {
      const cat = String(item.category ?? 'sightseeing').toLowerCase() as ActivityCategory;
      return {
        id: `d${idx + 1}-a${actIdx + 1}-${Date.now().toString(36).slice(-4)}`,
        title: (item.title ?? 'Scheduled Activity').trim(),
        category: VALID_CATEGORIES.has(cat) ? cat : 'sightseeing',
        neighborhood: (item.neighborhood ?? 'Central').trim(),
        startTime: normalizeTime(item.startTime, constraints.dayStartTime),
        endTime: normalizeTime(item.endTime, constraints.dayEndTime),
        estimatedCost: Math.max(0, Math.round(Number(item.estimatedCost) || 0)),
        openingHoursStart: item.openingHoursStart
          ? normalizeTime(item.openingHoursStart, '08:00')
          : undefined,
        openingHoursEnd: item.openingHoursEnd
          ? normalizeTime(item.openingHoursEnd, '21:00')
          : undefined,
        transitNotes: item.transitNotes?.trim() || undefined,
        notes: (item.notes ?? '').trim(),
      };
    });

    return {
      dayNumber: idx + 1,
      date: dateStr,
      theme: (src?.theme ?? `Day ${idx + 1} Exploration`).trim(),
      activities: sortActivitiesChronologically(activities),
    };
  });

  return {
    id: `plan-${Date.now().toString(36)}`,
    title: (raw.title ?? `${constraints.destination} Itinerary`).trim(),
    destination: constraints.destination,
    summary: (raw.summary ?? 'Constraint-checked multi-day itinerary.').trim(),
    currency: constraints.currency,
    generatedAt: new Date().toISOString(),
    source: 'llm',
    days,
  };
}

function buildGenerationPrompt(
  constraints: TripConstraints,
  dates: string[],
  placeholderVenues?: PlaceholderVenue[]
): string {
  const paceMinutes = PACE_LIMITS_MINUTES[constraints.pace];
  const paceHours = (paceMinutes / 60).toFixed(1);
  const venueBlock =
    placeholderVenues && placeholderVenues.length > 0
      ? `CURATED PUBLIC PLACEHOLDER VENUES (prefer and adapt these; you may add realistic public landmark/dining placeholders for ${constraints.destination} if needed):\n${JSON.stringify(placeholderVenues, null, 2)}`
      : `Use realistic, well-known public landmarks, parks, museums, markets, and neighborhood dining placeholders for ${constraints.destination}. Do NOT pretend to query live pricing or live availability.`;

  return `Create a ${dates.length}-day travel itinerary for ${constraints.destination}.

DATES (produce exactly ${dates.length} days matching these exact YYYY-MM-DD strings):
${dates.map((d, i) => `- Day ${i + 1}: ${d}`).join('\n')}

HARD CONSTRAINTS (ALL MUST BE SATISFIED MATHEMATICALLY):
1. Total Budget Ceiling: The sum of estimatedCost across ALL activities on ALL days MUST be <= ${constraints.budget} ${constraints.currency} (total for ${constraints.travelers} traveler${constraints.travelers > 1 ? 's' : ''} combined). Aim for 75% to 95% of the budget so there is clean headroom.
2. ${
    constraints.enforceDailyCap
      ? `Daily Spend Cap: Each individual day's total estimatedCost MUST be <= ${constraints.dailyBudgetCap} ${constraints.currency}.`
      : 'Daily Spend Cap: Balance spending reasonably across days.'
  }
3. Active Day Window: Every activity startTime >= ${constraints.dayStartTime} and endTime <= ${constraints.dayEndTime}. Use strict 24-hour HH:MM format.
4. Zero Time Overlaps: Activities within each day must be strictly chronological with prev.endTime <= next.startTime.
5. Transit Buffer Gaps: Leave at least ${constraints.minTransitMinutes} minutes between consecutive activities in different neighborhoods (and at least 15 minutes within the same neighborhood).
6. Venue Opening Hours: Every activity's [startTime, endTime] MUST fall strictly inside its [openingHoursStart, openingHoursEnd].
7. Daily Pace Ceiling: Total active scheduled duration per day (sum of endTime - startTime for all activities that day) MUST be <= ${paceMinutes} minutes (${paceHours} hours) for "${constraints.pace}" pace. Plan 3 to 5 well-paced activities per day.

PREFERENCES:
- Interests: ${constraints.interests.length > 0 ? constraints.interests.join(', ') : 'General highlights'}
- Must include: ${constraints.mustInclude.trim() || 'None specified'}

${venueBlock}

Double-check your arithmetic on every day's sum of estimatedCost, total sum of estimatedCost, every gap between consecutive activities, and total scheduled minutes per day before returning JSON.`;
}

function buildRepairPrompt(
  itinerary: Itinerary,
  constraints: TripConstraints,
  violations: ConstraintViolation[]
): string {
  const paceMinutes = PACE_LIMITS_MINUTES[constraints.pace];
  return `You are repairing an existing travel itinerary so that it satisfies EVERY constraint with minimal disruption to the traveler's existing plan.

CURRENT ITINERARY JSON:
${JSON.stringify(itinerary, null, 2)}

CONSTRAINTS TO SATISFY:
- Destination: ${constraints.destination}
- Dates: ${itinerary.days.map((d) => `Day ${d.dayNumber}=${d.date}`).join(', ')}
- Total Budget Ceiling: <= ${constraints.budget} ${constraints.currency} (sum of ALL estimatedCost)
- Daily Spend Cap: ${constraints.enforceDailyCap ? `<= ${constraints.dailyBudgetCap} ${constraints.currency} per day` : 'Disabled'}
- Active Day Window: ${constraints.dayStartTime} to ${constraints.dayEndTime}
- Min Transit Buffer: >= ${constraints.minTransitMinutes} minutes between different neighborhoods (and >= 10 minutes in the same neighborhood)
- Opening Hours: Every activity [startTime, endTime] must fit inside [openingHoursStart, openingHoursEnd]
- Daily Pace Limit: <= ${paceMinutes} active minutes per day (${constraints.pace})

EXACT VIOLATIONS TO FIX:
${violations.map((v, i) => `${i + 1}. [${v.ruleId}] ${v.summary} — ${v.detail}`).join('\n')}

Make targeted, realistic adjustments (shifting start/end times, swapping an expensive meal for a neighborhood market/cafe, trimming durations, or shortening a day) so ALL violations are resolved and no new violations are introduced. Return the complete repaired itinerary JSON.`;
}

const HF_DEFAULT_MODELS = [
  process.env.HF_MODEL || 'Qwen/Qwen2.5-72B-Instruct',
  'meta-llama/Llama-3.1-8B-Instruct',
];

function resolveActiveProvider(requested?: AiProvider): 'huggingface' | 'gemini' {
  if (requested === 'huggingface') return 'huggingface';
  if (requested === 'gemini') return 'gemini';
  if (process.env.HF_TOKEN && process.env.HF_TOKEN.trim().length > 0) {
    return 'huggingface';
  }
  return 'gemini';
}

async function callHuggingFaceJson<T>(
  systemInstruction: string,
  userPrompt: string
): Promise<T> {
  const token = process.env.HF_TOKEN?.trim();
  if (!token) {
    throw new Error(
      'HF_TOKEN is not configured. Add a free Hugging Face access token as HF_TOKEN in environment variables / Secrets to use open-source Hugging Face models.'
    );
  }

  let lastError = 'Hugging Face inference request failed.';
  const modelsToTry = Array.from(new Set(HF_DEFAULT_MODELS));

  for (const model of modelsToTry) {
    const response = await fetch(
      'https://router.huggingface.co/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: systemInstruction },
            { role: 'user', content: userPrompt },
          ],
          max_tokens: 3200,
          temperature: 0.3,
        }),
      }
    );

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      lastError = `Hugging Face (${model}) returned ${response.status}: ${errBody.slice(0, 180)}`;
      if (response.status === 401 || response.status === 403) {
        throw new Error(
          'Hugging Face token was rejected. Check your HF_TOKEN in environment variables / Secrets.'
        );
      }
      continue;
    }

    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = json.choices?.[0]?.message?.content?.trim() ?? '';
    if (!content) {
      lastError = `Hugging Face (${model}) returned an empty response.`;
      continue;
    }

    return extractJsonObject(content) as unknown as T;
  }

  throw new Error(lastError);
}

function isRetryableQuotaOrBusyError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('NOT_FOUND') ||
    msg.includes('404')
  );
}

async function callItineraryLlm(
  prompt: string,
  provider?: AiProvider
): Promise<RawItineraryPayload> {
  const active = resolveActiveProvider(provider);

  if (active === 'huggingface') {
    const hfSystem =
      'You are a precision travel operations planner. Return ONLY a valid JSON object inside a ```json code block matching { "title": string, "summary": string, "days": [{ "dayNumber": number, "date": "YYYY-MM-DD", "theme": string, "activities": [{ "title": string, "category": "sightseeing"|"dining"|"museum"|"nature"|"transit"|"culture"|"shopping"|"rest", "neighborhood": string, "startTime": "HH:MM", "endTime": "HH:MM", "estimatedCost": number, "openingHoursStart": "HH:MM", "openingHoursEnd": "HH:MM", "transitNotes": string, "notes": string }] }] }. Strictly satisfy every numeric budget, time-window, transit-gap, opening-hours, and pace constraint.';
    return callHuggingFaceJson<RawItineraryPayload>(hfSystem, prompt);
  }

  const ai = getGeminiClient();
  const systemInstruction =
    'You are a precision travel operations planner. You build offline-safe itineraries from general public knowledge and provided placeholder venue data without live web calls. You strictly satisfy all numeric budget, time-window, transit-gap, opening-hours, and pace constraints.';

  const geminiAttempts: Array<{ model: string; useThinking: boolean }> = [
    { model: 'gemini-4-hydrogen', useThinking: true },
    { model: 'gemini-3.5-flash-lite', useThinking: false },
  ];

  let lastErr: unknown;
  for (const attempt of geminiAttempts) {
    try {
      const response = await ai.models.generateContent({
        model: attempt.model,
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: ITINERARY_RESPONSE_SCHEMA,
          ...(attempt.useThinking
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM } }
            : {}),
        },
      });

      const text = (response.text ?? '').trim();
      if (!text) {
        throw new Error('The language model returned an empty response.');
      }
      return JSON.parse(text) as RawItineraryPayload;
    } catch (err) {
      lastErr = err;
      if (!isRetryableQuotaOrBusyError(err)) {
        throw err;
      }
    }
  }

  throw lastErr;
}

function formatLlmError(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  if (
    rawMessage.includes('GEMINI_API_KEY is not configured') ||
    rawMessage.includes('HF_TOKEN is not configured')
  ) {
    return { status: 500, message: rawMessage };
  }
  if (
    rawMessage.includes('Hugging Face token was rejected') ||
    rawMessage.includes('403') ||
    rawMessage.includes('PERMISSION_DENIED') ||
    rawMessage.includes('API_KEY_INVALID')
  ) {
    return {
      status: 403,
      message: rawMessage.includes('Hugging Face')
        ? rawMessage
        : 'API key permission error. Check your GEMINI_API_KEY in environment variables / Secrets.',
    };
  }
  if (rawMessage.includes('429') || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'API rate limit reached. Wait a moment and try again, or switch providers.',
    };
  }
  return {
    status: 502,
    message: `Request failed: ${rawMessage}`,
  };
}

function buildGoogleFlightsUrl(
  origin: string,
  destination: string,
  departDate: string,
  returnDate: string,
  cabin: CabinClass,
  currency: CurrencyCode
): string {
  const cabinLabel =
    cabin === 'business'
      ? 'business class'
      : cabin === 'premium_economy'
        ? 'premium economy'
        : 'economy';
  const query = `Flights from ${origin} to ${destination} on ${departDate} returning ${returnDate} ${cabinLabel}`;
  const params = new URLSearchParams({
    q: query,
    curr: currency,
  });
  return `https://www.google.com/travel/flights?${params.toString()}`;
}

function extractJsonObject(text: string): Record<string, unknown> {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const candidate = (fenced ? fenced[1] : text).trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('Could not parse structured JSON results from live search.');
  }
  return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
}

interface RawFlightSearchPayload {
  summary?: string;
  flights?: Array<{
    airline?: string;
    route?: string;
    departureAirport?: string;
    arrivalAirport?: string;
    stops?: string;
    duration?: string;
    cabin?: string;
    estimatedFarePerPerson?: number;
    estimatedFareInrPerPerson?: number;
    bookingTip?: string;
    highlights?: string;
    bookingProvider?: string;
  }>;
}

async function searchLiveFlightIdeas(params: {
  origin: string;
  destination: string;
  departDate: string;
  returnDate: string;
  travelers: number;
  currency: CurrencyCode;
  cabin: CabinClass;
  provider?: AiProvider;
}): Promise<FlightSearchResponse> {
  const cabinLabel =
    params.cabin === 'business'
      ? 'Business'
      : params.cabin === 'premium_economy'
        ? 'Premium Economy'
        : 'Economy';

  const prompt = `Provide international flight route and indicative round-trip airfare options:
- Origin: ${params.origin}
- Destination: ${params.destination} (use the nearest major international airport, e.g., KIX/ITM for Kyoto)
- Outbound Date: ${params.departDate}
- Return Date: ${params.returnDate}
- Travelers: ${params.travelers}
- Cabin: ${cabinLabel}
- Display Currency: ${params.currency} (and also provide approximate fare in Indian Rupees INR)

Find 4 realistic, currently operating international airline options (spanning best value, fastest/fewest stops, and full-service carriers) that actually fly this corridor.

Respond with ONLY a valid JSON object inside a \`\`\`json code block matching this exact shape:
{
  "summary": "Two concise sentences summarizing typical live fares, best connecting hubs, and booking advice for this corridor.",
  "flights": [
    {
      "airline": "Carrier name (e.g., ANA / Air India / Singapore Airlines)",
      "route": "e.g., DEL -> KIX (via SIN)",
      "departureAirport": "IATA code e.g. DEL",
      "arrivalAirport": "IATA code e.g. KIX",
      "stops": "Nonstop or 1 stop (Hub)",
      "duration": "e.g., 11h 45m",
      "cabin": "${cabinLabel}",
      "estimatedFarePerPerson": 62000,
      "estimatedFareInrPerPerson": 62000,
      "bookingTip": "Short practical tip (baggage, transit visa, or best fare window).",
      "highlights": "Why this ticket option is attractive (e.g. lowest fare, shortest layover, overnight schedule).",
      "bookingProvider": "Airline website or Google Flights"
    }
  ]
}

Ensure estimatedFarePerPerson is a clean integer in ${params.currency} and estimatedFareInrPerPerson is a clean integer in INR.`;

  const activeProvider = resolveActiveProvider(params.provider);
  let parsed: RawFlightSearchPayload = {};
  const sources: GroundingSource[] = [];

  if (activeProvider === 'huggingface') {
    parsed = await callHuggingFaceJson<RawFlightSearchPayload>(
      'You are an international flight routing assistant. Return realistic, currently operating airline corridors and market fare estimates in the requested currency and INR as valid JSON inside a ```json block.',
      prompt
    );
  } else {
    const ai = getGeminiClient();
    let groundedSucceeded = false;

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are an international flight routing assistant grounded in live Google Search results. Return accurate, currently operating airline corridors and realistic market fares in the requested currency and INR.',
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (rawText) {
        parsed = extractJsonObject(rawText) as RawFlightSearchPayload;
        const rawChunks =
          response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
        const seenUris = new Set<string>();
        for (const chunk of rawChunks) {
          const uri = chunk.web?.uri;
          const title = chunk.web?.title;
          if (uri && !seenUris.has(uri)) {
            seenUris.add(uri);
            sources.push({
              title: title || uri,
              uri,
            });
          }
        }
        groundedSucceeded = true;
      }
    } catch (err) {
      if (!isRetryableQuotaOrBusyError(err)) {
        throw err;
      }
    }

    if (!groundedSucceeded) {
      const liteResponse = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: prompt,
        config: {
          systemInstruction:
            'You are an international flight routing assistant. Return 4 realistic, currently operating international airline options with accurate hub connections and typical market round-trip fares in the requested currency and Indian Rupees (INR).',
          responseMimeType: 'application/json',
          responseSchema: FLIGHT_IDEAS_RESPONSE_SCHEMA,
        },
      });

      const liteText = (liteResponse.text ?? '').trim();
      if (!liteText) {
        throw new Error('Flight fare lookup returned an empty response.');
      }
      parsed = JSON.parse(liteText) as RawFlightSearchPayload;
    }
  }

  const defaultBookingUrl = buildGoogleFlightsUrl(
    params.origin,
    params.destination,
    params.departDate,
    params.returnDate,
    params.cabin,
    params.currency
  );

  const flights: FlightIdea[] = (parsed.flights ?? []).slice(0, 5).map((item, idx) => {
    const perPerson = Math.max(0, Math.round(Number(item.estimatedFarePerPerson) || 0));
    const perPersonInr =
      Number(item.estimatedFareInrPerPerson) > 0
        ? Math.round(Number(item.estimatedFareInrPerPerson))
        : convertCurrencyAmount(perPerson, params.currency, 'INR');
    const airlineName = (item.airline ?? 'International Carrier').trim();
    const flightBookingUrl = buildGoogleFlightsUrl(
      item.departureAirport || params.origin,
      item.arrivalAirport || params.destination,
      params.departDate,
      params.returnDate,
      params.cabin,
      params.currency
    );

    return {
      id: `flt-${idx + 1}-${Date.now().toString(36)}`,
      airline: airlineName,
      route: (item.route ?? `${params.origin} → ${params.destination}`).trim(),
      departureAirport: (item.departureAirport ?? '').trim(),
      arrivalAirport: (item.arrivalAirport ?? '').trim(),
      stops: (item.stops ?? '1 stop').trim(),
      duration: (item.duration ?? '—').trim(),
      cabin: (item.cabin ?? cabinLabel).trim(),
      estimatedFarePerPerson: perPerson,
      estimatedTotalFare: perPerson * Math.max(1, params.travelers),
      estimatedFareInrPerPerson: perPersonInr,
      currency: params.currency,
      bookingTip: (item.bookingTip ?? 'Compare airline direct vs aggregators before booking.').trim(),
      highlights: (item.highlights ?? 'Balanced international corridor option.').trim(),
      bookingUrl: flightBookingUrl || defaultBookingUrl,
      bookingProvider: (item.bookingProvider ?? 'Google Flights').trim(),
    };
  });

  return {
    origin: params.origin,
    destination: params.destination,
    departDate: params.departDate,
    returnDate: params.returnDate,
    currency: params.currency,
    travelers: params.travelers,
    summary:
      (parsed.summary ?? '').trim() ||
      `Live international flight options from ${params.origin} to ${params.destination}.`,
    flights,
    sources: sources.slice(0, 8),
    searchedAt: new Date().toISOString(),
  };
}

const LOCATION_TO_IATA: Record<string, string> = {
  // Japan
  kyoto: 'KIX',
  osaka: 'KIX',
  nara: 'KIX',
  kobe: 'KIX',
  tokyo: 'HND',
  yokohama: 'HND',
  hakone: 'HND',
  sapporo: 'CTS',
  hokkaido: 'CTS',
  fukuoka: 'FUK',
  okinawa: 'OKA',
  nagoya: 'NGO',
  hiroshima: 'HIJ',
  japan: 'HND',

  // India & South Asia
  delhi: 'DEL',
  'new delhi': 'DEL',
  agra: 'DEL',
  mumbai: 'BOM',
  bombay: 'BOM',
  bengaluru: 'BLR',
  bangalore: 'BLR',
  mysore: 'BLR',
  chennai: 'MAA',
  madras: 'MAA',
  hyderabad: 'HYD',
  kolkata: 'CCU',
  calcutta: 'CCU',
  kochi: 'COK',
  cochin: 'COK',
  kerala: 'COK',
  munnar: 'COK',
  trivandrum: 'TRV',
  thiruvananthapuram: 'TRV',
  ahmedabad: 'AMD',
  pune: 'PNQ',
  goa: 'GOI',
  jaipur: 'JAI',
  udaipur: 'UDR',
  jodhpur: 'JDH',
  rajasthan: 'JAI',
  varanasi: 'VNS',
  lucknow: 'LKO',
  amritsar: 'ATQ',
  chandigarh: 'IXC',
  shimla: 'IXC',
  manali: 'IXC',
  srinagar: 'SXR',
  kashmir: 'SXR',
  leh: 'IXL',
  ladakh: 'IXL',
  guwahati: 'GAU',
  darjeeling: 'IXB',
  gangtok: 'IXB',
  coimbatore: 'CJB',
  madurai: 'IXM',
  mangalore: 'IXE',
  visakhapatnam: 'VTZ',
  indore: 'IDR',
  bhopal: 'BHO',
  patna: 'PAT',
  india: 'DEL',
  colombo: 'CMB',
  'sri lanka': 'CMB',
  kathmandu: 'KTM',
  nepal: 'KTM',
  male: 'MLE',
  maldives: 'MLE',
  paro: 'PBH',
  bhutan: 'PBH',
  dhaka: 'DAC',
  bangladesh: 'DAC',

  // Europe
  lisbon: 'LIS',
  sintra: 'LIS',
  porto: 'OPO',
  algarve: 'FAO',
  faro: 'FAO',
  madeira: 'FNC',
  portugal: 'LIS',
  reykjavik: 'KEF',
  iceland: 'KEF',
  london: 'LHR',
  manchester: 'MAN',
  edinburgh: 'EDI',
  glasgow: 'GLA',
  birmingham: 'BHX',
  scotland: 'EDI',
  england: 'LHR',
  uk: 'LHR',
  'united kingdom': 'LHR',
  britain: 'LHR',
  dublin: 'DUB',
  ireland: 'DUB',
  paris: 'CDG',
  nice: 'NCE',
  cannes: 'NCE',
  lyon: 'LYS',
  marseille: 'MRS',
  bordeaux: 'BOD',
  provence: 'MRS',
  france: 'CDG',
  rome: 'FCO',
  milan: 'MXP',
  venice: 'VCE',
  florence: 'FLR',
  tuscany: 'FLR',
  naples: 'NAP',
  amalfi: 'NAP',
  sorrento: 'NAP',
  sicily: 'CTA',
  palermo: 'PMO',
  bologna: 'BLQ',
  italy: 'FCO',
  barcelona: 'BCN',
  madrid: 'MAD',
  seville: 'SVQ',
  malaga: 'AGP',
  granada: 'AGP',
  valencia: 'VLC',
  ibiza: 'IBZ',
  mallorca: 'PMI',
  tenerife: 'TFS',
  spain: 'MAD',
  zurich: 'ZRH',
  geneva: 'GVA',
  basel: 'BSL',
  interlaken: 'ZRH',
  lucerne: 'ZRH',
  zermatt: 'ZRH',
  bern: 'ZRH',
  switzerland: 'ZRH',
  amsterdam: 'AMS',
  rotterdam: 'AMS',
  netherlands: 'AMS',
  holland: 'AMS',
  brussels: 'BRU',
  bruges: 'BRU',
  belgium: 'BRU',
  frankfurt: 'FRA',
  munich: 'MUC',
  berlin: 'BER',
  hamburg: 'HAM',
  dusseldorf: 'DUS',
  cologne: 'CGN',
  germany: 'FRA',
  vienna: 'VIE',
  salzburg: 'SZG',
  innsbruck: 'INN',
  austria: 'VIE',
  prague: 'PRG',
  czechia: 'PRG',
  'czech republic': 'PRG',
  budapest: 'BUD',
  hungary: 'BUD',
  warsaw: 'WAW',
  krakow: 'KRK',
  poland: 'WAW',
  athens: 'ATH',
  santorini: 'JTR',
  mykonos: 'JMK',
  crete: 'HER',
  thessaloniki: 'SKG',
  greece: 'ATH',
  istanbul: 'IST',
  cappadocia: 'ASR',
  antalya: 'AYT',
  izmir: 'ADB',
  ankara: 'ESB',
  turkey: 'IST',
  turkiye: 'IST',
  oslo: 'OSL',
  bergen: 'BGO',
  tromso: 'TOS',
  norway: 'OSL',
  stockholm: 'ARN',
  gothenburg: 'GOT',
  sweden: 'ARN',
  copenhagen: 'CPH',
  denmark: 'CPH',
  helsinki: 'HEL',
  rovaniemi: 'RVN',
  lapland: 'RVN',
  finland: 'HEL',
  dubrovnik: 'DBV',
  split: 'SPU',
  zagreb: 'ZAG',
  croatia: 'ZAG',
  tbilisi: 'TBS',
  georgia: 'TBS',
  baku: 'GYD',
  azerbaijan: 'GYD',

  // Americas
  montreal: 'YUL',
  quebec: 'YQB',
  toronto: 'YYZ',
  vancouver: 'YVR',
  calgary: 'YYC',
  banff: 'YYC',
  ottawa: 'YOW',
  canada: 'YYZ',
  'new york': 'JFK',
  nyc: 'JFK',
  manhattan: 'JFK',
  'los angeles': 'LAX',
  'san francisco': 'SFO',
  chicago: 'ORD',
  miami: 'MIA',
  boston: 'BOS',
  seattle: 'SEA',
  'las vegas': 'LAS',
  washington: 'IAD',
  orlando: 'MCO',
  atlanta: 'ATL',
  dallas: 'DFW',
  houston: 'IAH',
  denver: 'DEN',
  austin: 'AUS',
  honolulu: 'HNL',
  hawaii: 'HNL',
  usa: 'JFK',
  'united states': 'JFK',
  america: 'JFK',
  'mexico city': 'MEX',
  cancun: 'CUN',
  tulum: 'CUN',
  guadalajara: 'GDL',
  mexico: 'MEX',
  'sao paulo': 'GRU',
  'rio de janeiro': 'GIG',
  rio: 'GIG',
  brazil: 'GRU',
  'buenos aires': 'EZE',
  argentina: 'EZE',
  lima: 'LIM',
  cusco: 'CUZ',
  'machu picchu': 'CUZ',
  peru: 'LIM',
  bogota: 'BOG',
  medellin: 'MDE',
  colombia: 'BOG',
  santiago: 'SCL',
  chile: 'SCL',
  'san jose': 'SJO',
  'costa rica': 'SJO',

  // Middle East & Africa
  dubai: 'DXB',
  'abu dhabi': 'AUH',
  sharjah: 'SHJ',
  uae: 'DXB',
  'united arab emirates': 'DXB',
  doha: 'DOH',
  qatar: 'DOH',
  riyadh: 'RUH',
  jeddah: 'JED',
  dammam: 'DMM',
  'saudi arabia': 'RUH',
  muscat: 'MCT',
  oman: 'MCT',
  bahrain: 'BAH',
  kuwait: 'KWI',
  amman: 'AMM',
  petra: 'AMM',
  jordan: 'AMM',
  cairo: 'CAI',
  luxor: 'LXR',
  'sharm el sheikh': 'SSH',
  egypt: 'CAI',
  marrakech: 'RAK',
  casablanca: 'CMN',
  fez: 'FEZ',
  morocco: 'CMN',
  'cape town': 'CPT',
  johannesburg: 'JNB',
  'south africa': 'JNB',
  nairobi: 'NBO',
  kenya: 'NBO',
  zanzibar: 'ZNZ',
  tanzania: 'DAR',
  mauritius: 'MRU',
  seychelles: 'SEZ',

  // Southeast Asia, East Asia & Oceania
  singapore: 'SIN',
  bangkok: 'BKK',
  phuket: 'HKT',
  'chiang mai': 'CNX',
  krabi: 'KBV',
  pattaya: 'BKK',
  thailand: 'BKK',
  bali: 'DPS',
  denpasar: 'DPS',
  ubud: 'DPS',
  jakarta: 'CGK',
  indonesia: 'CGK',
  'kuala lumpur': 'KUL',
  penang: 'PEN',
  langkawi: 'LGK',
  malaysia: 'KUL',
  hanoi: 'HAN',
  'ho chi minh': 'SGN',
  saigon: 'SGN',
  'da nang': 'DAD',
  'phu quoc': 'PQC',
  vietnam: 'SGN',
  'siem reap': 'SAI',
  'phnom penh': 'PNH',
  cambodia: 'PNH',
  manila: 'MNL',
  cebu: 'CEB',
  boracay: 'MPH',
  philippines: 'MNL',
  seoul: 'ICN',
  busan: 'PUS',
  jeju: 'CJU',
  'south korea': 'ICN',
  korea: 'ICN',
  'hong kong': 'HKG',
  macau: 'MFM',
  taipei: 'TPE',
  taiwan: 'TPE',
  beijing: 'PEK',
  shanghai: 'PVG',
  guangzhou: 'CAN',
  shenzhen: 'SZX',
  chengdu: 'TFU',
  china: 'PVG',
  almaty: 'ALA',
  kazakhstan: 'ALA',
  tashkent: 'TAS',
  uzbekistan: 'TAS',
  sydney: 'SYD',
  melbourne: 'MEL',
  brisbane: 'BNE',
  perth: 'PER',
  adelaide: 'ADL',
  'gold coast': 'OOL',
  cairns: 'CNS',
  australia: 'SYD',
  auckland: 'AKL',
  queenstown: 'ZQN',
  wellington: 'WLG',
  christchurch: 'CHC',
  'new zealand': 'AKL',
  fiji: 'NAN',
};

const COUNTRY_TO_WEATHER_CITY: Record<string, string> = {
  japan: 'Tokyo, Japan',
  india: 'New Delhi, India',
  france: 'Paris, France',
  italy: 'Rome, Italy',
  spain: 'Madrid, Spain',
  portugal: 'Lisbon, Portugal',
  switzerland: 'Zurich, Switzerland',
  germany: 'Berlin, Germany',
  austria: 'Vienna, Austria',
  netherlands: 'Amsterdam, Netherlands',
  greece: 'Athens, Greece',
  turkey: 'Istanbul, Turkey',
  iceland: 'Reykjavik, Iceland',
  norway: 'Oslo, Norway',
  sweden: 'Stockholm, Sweden',
  denmark: 'Copenhagen, Denmark',
  finland: 'Helsinki, Finland',
  ireland: 'Dublin, Ireland',
  uk: 'London, United Kingdom',
  'united kingdom': 'London, United Kingdom',
  usa: 'New York, United States',
  'united states': 'New York, United States',
  canada: 'Toronto, Canada',
  mexico: 'Mexico City, Mexico',
  brazil: 'Rio de Janeiro, Brazil',
  argentina: 'Buenos Aires, Argentina',
  peru: 'Lima, Peru',
  thailand: 'Bangkok, Thailand',
  vietnam: 'Hanoi, Vietnam',
  indonesia: 'Denpasar, Indonesia',
  malaysia: 'Kuala Lumpur, Malaysia',
  singapore: 'Singapore',
  'south korea': 'Seoul, South Korea',
  korea: 'Seoul, South Korea',
  australia: 'Sydney, Australia',
  'new zealand': 'Auckland, New Zealand',
  uae: 'Dubai, United Arab Emirates',
  qatar: 'Doha, Qatar',
  egypt: 'Cairo, Egypt',
  morocco: 'Marrakech, Morocco',
  'south africa': 'Cape Town, South Africa',
  'sri lanka': 'Colombo, Sri Lanka',
  nepal: 'Kathmandu, Nepal',
  maldives: 'Male, Maldives',
};

function sanitizeLocationInput(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9\s,()\-]/g, '').trim().slice(0, 80);
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function lookupLocalIata(clean: string): string | null {
  const lower = clean.toLowerCase();
  const segments = lower
    .split(',')
    .map((s) => s.replace(/\([^)]*\)/g, '').trim())
    .filter(Boolean);

  for (const seg of segments) {
    if (LOCATION_TO_IATA[seg]) return LOCATION_TO_IATA[seg];
  }

  const sortedKeys = Object.keys(LOCATION_TO_IATA).sort((a, b) => b.length - a.length);
  for (const seg of segments) {
    for (const key of sortedKeys) {
      const rx = new RegExp(`\\b${escapeRegExp(key)}\\b`, 'i');
      if (rx.test(seg)) {
        return LOCATION_TO_IATA[key];
      }
    }
  }

  return null;
}

async function resolveAirportIata(
  input: string,
  apiKey: string
): Promise<string | null> {
  const clean = sanitizeLocationInput(input);
  if (!clean) return null;

  const parenMatch = /\(([A-Za-z]{3})\)/.exec(clean);
  if (parenMatch) return parenMatch[1].toUpperCase();
  if (/^[A-Za-z]{3}$/.test(clean)) return clean.toUpperCase();

  const localHit = lookupLocalIata(clean);
  if (localHit) return localHit;

  const cityPart = clean.split(',')[0].trim();
  try {
    const query = new URLSearchParams({
      access_key: apiKey,
      search: cityPart,
      limit: '1',
    });
    const res = await fetch(
      `http://api.aviationstack.com/v1/airports?${query.toString()}`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: Array<{ iata_code?: string }>;
      error?: unknown;
    };
    if (json.error) return null;
    const found = json.data?.[0]?.iata_code?.trim().toUpperCase();
    return found && /^[A-Z]{3}$/.test(found) ? found : null;
  } catch {
    return null;
  }
}

interface AviationstackFlightRaw {
  flight_date?: string;
  flight_status?: string;
  departure?: {
    airport?: string;
    iata?: string;
    terminal?: string | null;
    gate?: string | null;
    scheduled?: string;
  };
  arrival?: {
    airport?: string;
    iata?: string;
    terminal?: string | null;
    gate?: string | null;
    scheduled?: string;
  };
  airline?: { name?: string; iata?: string };
  flight?: { iata?: string; number?: string };
}

async function queryAviationstackFlights(
  apiKey: string,
  filters: { dep_iata?: string; arr_iata?: string }
): Promise<AviationstackFlightRaw[]> {
  const params = new URLSearchParams({
    access_key: apiKey,
    limit: '12',
  });
  if (filters.dep_iata && /^[A-Z]{3}$/.test(filters.dep_iata)) {
    params.set('dep_iata', filters.dep_iata);
  }
  if (filters.arr_iata && /^[A-Z]{3}$/.test(filters.arr_iata)) {
    params.set('arr_iata', filters.arr_iata);
  }

  const response = await fetch(
    `http://api.aviationstack.com/v1/flights?${params.toString()}`,
    { signal: AbortSignal.timeout(10000) }
  );

  const rawText = await response.text();
  let payload: {
    data?: AviationstackFlightRaw[];
    error?: { code?: string | number; message?: string };
  } = {};

  try {
    payload = JSON.parse(rawText) as typeof payload;
  } catch {
    throw new Error(
      `Aviationstack returned a non-JSON response (HTTP ${response.status}). Please try again shortly.`
    );
  }

  if (!response.ok || payload.error) {
    const code = payload.error?.code ? String(payload.error.code) : String(response.status);
    const msg = payload.error?.message || 'Aviationstack request failed.';
    if (code === '104' || code === 'usage_limit_reached' || response.status === 429) {
      throw new Error(
        'Aviationstack free-tier request limit reached. Switch to Fare Ideas or wait before retrying.'
      );
    }
    throw new Error(`Aviationstack API error (${code}): ${msg}`);
  }

  return Array.isArray(payload.data) ? payload.data : [];
}

function getAviationstackKey(): string {
  return (
    process.env.AVIATIONSTACK_API_KEY?.trim() ||
    process.env.AVIATION_STACK_API_KEY?.trim() ||
    ''
  );
}

async function fetchLiveAviationstackSchedules(params: {
  origin: string;
  destination: string;
  departDate: string;
  returnDate: string;
  currency: CurrencyCode;
  cabin: CabinClass;
}): Promise<LiveFlightSearchResponse> {
  const apiKey = getAviationstackKey();
  if (!apiKey) {
    throw new Error(
      'AVIATIONSTACK_API_KEY is not configured. Add AVIATIONSTACK_API_KEY in your deployment environment variables (or Settings > Secrets).'
    );
  }

  const depIata = await resolveAirportIata(params.origin, apiKey);
  const arrIata = await resolveAirportIata(params.destination, apiKey);

  if (!depIata || !arrIata) {
    throw new Error(
      `Could not resolve 3-letter airport IATA codes for "${params.origin}" → "${params.destination}". Try adding the nearest airport code in parentheses, e.g., Tokyo (HND) or Paris (CDG).`
    );
  }

  let matchType: LiveFlightSearchResponse['matchType'] = 'direct';
  let note = `Showing live direct flights operating between ${depIata} and ${arrIata}.`;
  let rawFlights = await queryAviationstackFlights(apiKey, {
    dep_iata: depIata,
    arr_iata: arrIata,
  });

  if (rawFlights.length === 0) {
    rawFlights = await queryAviationstackFlights(apiKey, { arr_iata: arrIata });
    if (rawFlights.length > 0) {
      matchType = 'destination_arrivals';
      note = `No live nonstop flights operating directly between ${depIata} and ${arrIata} right now. Showing live operating flights arriving into ${arrIata} (use the booking buttons for 1-stop ${depIata} → ${arrIata} connections).`;
    } else {
      rawFlights = await queryAviationstackFlights(apiKey, { dep_iata: depIata });
      matchType = 'origin_departures';
      note = `No live flights returned for ${arrIata} right now. Showing live departures from ${depIata}.`;
    }
  }

  const flights: LiveFlightRecord[] = rawFlights.slice(0, 10).map((f, idx) => {
    const depCode = f.departure?.iata || depIata;
    const arrCode = f.arrival?.iata || arrIata;
    const flightIata =
      f.flight?.iata ||
      `${f.airline?.iata || ''}${f.flight?.number || ''}`.trim() ||
      `FLT${idx + 1}`;

    return {
      id: `av-${flightIata}-${idx}`,
      flightIata,
      airlineName: f.airline?.name?.trim() || 'Operating Carrier',
      status: f.flight_status?.trim() || 'scheduled',
      flightDate: f.flight_date || params.departDate,
      departureAirport: f.departure?.airport?.trim() || depCode,
      departureIata: depCode,
      departureTerminal: f.departure?.terminal || undefined,
      departureGate: f.departure?.gate || undefined,
      departureScheduled: f.departure?.scheduled || undefined,
      arrivalAirport: f.arrival?.airport?.trim() || arrCode,
      arrivalIata: arrCode,
      arrivalTerminal: f.arrival?.terminal || undefined,
      arrivalGate: f.arrival?.gate || undefined,
      arrivalScheduled: f.arrival?.scheduled || undefined,
      bookingUrl: buildGoogleFlightsUrl(
        depIata,
        arrIata,
        params.departDate,
        params.returnDate,
        params.cabin,
        params.currency
      ),
    };
  });

  return {
    originInput: params.origin,
    destinationInput: params.destination,
    departureIata: depIata,
    arrivalIata: arrIata,
    matchType,
    note,
    flights,
    searchedAt: new Date().toISOString(),
  };
}

const VALID_WEATHER_ICONS = new Set<WeatherIconType>([
  'sun',
  'partly_cloudy',
  'cloudy',
  'rain',
  'snow',
  'storm',
  'fog',
]);

function mapWmoWeatherCode(code: number): {
  condition: string;
  icon: WeatherIconType;
} {
  if (code === 0) return { condition: 'Clear Sky', icon: 'sun' };
  if (code === 1 || code === 2) return { condition: 'Partly Cloudy', icon: 'partly_cloudy' };
  if (code === 3) return { condition: 'Overcast', icon: 'cloudy' };
  if (code === 45 || code === 48) return { condition: 'Foggy', icon: 'fog' };
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return { condition: code >= 63 || code >= 81 ? 'Rain Showers' : 'Light Rain', icon: 'rain' };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return { condition: 'Snow', icon: 'snow' };
  }
  if (code >= 95) return { condition: 'Thunderstorm', icon: 'storm' };
  return { condition: 'Partly Cloudy', icon: 'partly_cloudy' };
}

function formatDayShort(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function derivePackingTip(
  tempC: number,
  maxRainChance: number,
  hasSnow: boolean
): string {
  const parts: string[] = [];
  if (hasSnow || tempC <= 4) {
    parts.push('Pack a warm insulated coat, gloves, and thermal layers');
  } else if (tempC <= 13) {
    parts.push('Bring a medium jacket and breathable layering pieces');
  } else if (tempC <= 23) {
    parts.push('Light layers and comfortable walking shoes are ideal');
  } else {
    parts.push('Pack breathable warm-weather clothing, sunglasses, and sunscreen');
  }
  if (maxRainChance >= 40) {
    parts.push('plus a compact umbrella or rain shell for likely showers');
  }
  return `${parts.join(', ')}.`;
}

interface RawWeatherPayload {
  resolvedLocation?: string;
  currentTempC?: number;
  feelsLikeC?: number;
  condition?: string;
  icon?: string;
  humidityPercent?: number;
  windKph?: number;
  packingTip?: string;
  daily?: Array<{
    date?: string;
    dayLabel?: string;
    condition?: string;
    icon?: string;
    tempHighC?: number;
    tempLowC?: number;
    precipChance?: number;
  }>;
}

async function fetchOpenMeteoLiveWeather(
  destination: string
): Promise<WeatherForecastResponse> {
  const cleanDest = sanitizeLocationInput(destination).replace(/\([^)]*\)/g, '').trim();
  const lowerDest = cleanDest.toLowerCase();
  const normalizedTarget = COUNTRY_TO_WEATHER_CITY[lowerDest] || cleanDest;
  const parts = normalizedTarget.split(',').map((p) => p.trim()).filter(Boolean);
  const cityOnly = parts[0] || normalizedTarget;
  const countryHint = parts[1]?.toLowerCase() || '';

  const geoParams = new URLSearchParams({
    name: cityOnly,
    count: '5',
    language: 'en',
    format: 'json',
  });

  const geoRes = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?${geoParams.toString()}`,
    { signal: AbortSignal.timeout(8000) }
  );

  if (!geoRes.ok) {
    throw new Error('Could not resolve destination coordinates for weather.');
  }

  const geoJson = (await geoRes.json()) as {
    results?: Array<{
      name: string;
      country?: string;
      latitude: number;
      longitude: number;
    }>;
  };

  const results = geoJson.results ?? [];
  const match =
    (countryHint
      ? results.find((r) => r.country?.toLowerCase().includes(countryHint))
      : undefined) || results[0];

  if (!match) {
    throw new Error(`Could not find weather station data for "${cleanDest}".`);
  }

  const weatherParams = new URLSearchParams({
    latitude: String(match.latitude),
    longitude: String(match.longitude),
    current:
      'temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m',
    daily:
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    timezone: 'auto',
    forecast_days: '5',
  });

  const weatherRes = await fetch(
    `https://api.open-meteo.com/v1/forecast?${weatherParams.toString()}`,
    { signal: AbortSignal.timeout(8000) }
  );

  if (!weatherRes.ok) {
    throw new Error('Live weather service is temporarily unavailable.');
  }

  const data = (await weatherRes.json()) as {
    current?: {
      temperature_2m?: number;
      relative_humidity_2m?: number;
      apparent_temperature?: number;
      weather_code?: number;
      wind_speed_10m?: number;
    };
    daily?: {
      time?: string[];
      weather_code?: number[];
      temperature_2m_max?: number[];
      temperature_2m_min?: number[];
      precipitation_probability_max?: number[];
    };
  };

  const currentCode = data.current?.weather_code ?? 1;
  const currentMapped = mapWmoWeatherCode(currentCode);
  const currentTempC = Math.round(data.current?.temperature_2m ?? 15);
  const feelsLikeC = Math.round(data.current?.apparent_temperature ?? currentTempC);

  const times = data.daily?.time ?? [];
  const daily: WeatherDayForecast[] = times.slice(0, 5).map((dateStr, idx) => {
    const mapped = mapWmoWeatherCode(data.daily?.weather_code?.[idx] ?? 1);
    return {
      date: dateStr,
      dayLabel: formatDayShort(dateStr),
      condition: mapped.condition,
      icon: mapped.icon,
      tempHighC: Math.round(data.daily?.temperature_2m_max?.[idx] ?? currentTempC + 3),
      tempLowC: Math.round(data.daily?.temperature_2m_min?.[idx] ?? currentTempC - 4),
      precipChance: Math.round(data.daily?.precipitation_probability_max?.[idx] ?? 0),
    };
  });

  const maxRain = daily.reduce((m, d) => Math.max(m, d.precipChance), 0);
  const hasSnow = daily.some((d) => d.icon === 'snow') || currentMapped.icon === 'snow';
  const resolvedLocation = match.country ? `${match.name}, ${match.country}` : match.name;

  return {
    destination: cleanDest,
    resolvedLocation,
    currentTempC,
    feelsLikeC,
    condition: currentMapped.condition,
    icon: currentMapped.icon,
    humidityPercent: Math.round(data.current?.relative_humidity_2m ?? 50),
    windKph: Math.round(data.current?.wind_speed_10m ?? 10),
    packingTip: derivePackingTip(currentTempC, maxRain, hasSnow),
    daily,
    sources: [
      {
        title: `Open-Meteo Live Forecast (${resolvedLocation})`,
        uri: 'https://open-meteo.com/',
      },
    ],
    dataSource: 'open_meteo_live',
    fetchedAt: new Date().toISOString(),
  };
}

async function fetchDestinationWeather(params: {
  destination: string;
  startDate?: string;
  endDate?: string;
}): Promise<WeatherForecastResponse> {
  const cleanDest = sanitizeLocationInput(params.destination);
  if (!cleanDest) {
    throw new Error('Destination city is required for weather lookup.');
  }

  if (process.env.GEMINI_API_KEY?.trim()) {
    try {
      const ai = getGeminiClient();
      const prompt = `Use Google Search to fetch the real-time current weather and 5-day weather forecast for ${cleanDest}.
${params.startDate ? `The traveler's planned trip dates are ${params.startDate} to ${params.endDate || params.startDate}.` : ''}

Return ONLY a valid JSON object inside a \`\`\`json code block with this exact shape:
{
  "resolvedLocation": "City, Country",
  "currentTempC": 12,
  "feelsLikeC": 10,
  "condition": "Partly Cloudy",
  "icon": "partly_cloudy",
  "humidityPercent": 58,
  "windKph": 14,
  "packingTip": "One practical sentence of clothing/umbrella advice for this forecast.",
  "daily": [
    {
      "date": "YYYY-MM-DD",
      "dayLabel": "Fri, Dec 11",
      "condition": "Partly Cloudy",
      "icon": "partly_cloudy",
      "tempHighC": 14,
      "tempLowC": 6,
      "precipChance": 20
    }
  ]
}
Allowed icon values: sun, partly_cloudy, cloudy, rain, snow, storm, fog. Include 5 daily entries in Celsius.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are a weather assistant grounded in live Google Search results. Return accurate current weather and 5-day forecast values in Celsius as valid JSON inside a ```json block.',
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (rawText) {
        const parsed = extractJsonObject(rawText) as RawWeatherPayload;
        const rawChunks =
          response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
        const seenUris = new Set<string>();
        const sources: GroundingSource[] = [];
        for (const chunk of rawChunks) {
          const uri = chunk.web?.uri;
          const title = chunk.web?.title;
          if (uri && !seenUris.has(uri)) {
            seenUris.add(uri);
            sources.push({ title: title || uri, uri });
          }
        }

        const normalizeIcon = (val?: string): WeatherIconType => {
          const clean = String(val ?? 'partly_cloudy').toLowerCase() as WeatherIconType;
          return VALID_WEATHER_ICONS.has(clean) ? clean : 'partly_cloudy';
        };

        const daily: WeatherDayForecast[] = (parsed.daily ?? [])
          .slice(0, 5)
          .map((d, idx) => ({
            date: d.date || `Day ${idx + 1}`,
            dayLabel: d.dayLabel || (d.date ? formatDayShort(d.date) : `Day ${idx + 1}`),
            condition: (d.condition || 'Partly Cloudy').trim(),
            icon: normalizeIcon(d.icon),
            tempHighC: Math.round(Number(d.tempHighC) || 15),
            tempLowC: Math.round(Number(d.tempLowC) || 8),
            precipChance: Math.max(0, Math.min(100, Math.round(Number(d.precipChance) || 0))),
          }));

        if (daily.length > 0) {
          return {
            destination: cleanDest,
            resolvedLocation: (parsed.resolvedLocation || cleanDest).trim(),
            currentTempC: Math.round(Number(parsed.currentTempC) || daily[0].tempHighC),
            feelsLikeC: Math.round(
              Number(parsed.feelsLikeC) || Number(parsed.currentTempC) || daily[0].tempHighC
            ),
            condition: (parsed.condition || daily[0].condition).trim(),
            icon: normalizeIcon(parsed.icon),
            humidityPercent: Math.max(
              0,
              Math.min(100, Math.round(Number(parsed.humidityPercent) || 50))
            ),
            windKph: Math.max(0, Math.round(Number(parsed.windKph) || 10)),
            packingTip:
              (parsed.packingTip || '').trim() ||
              derivePackingTip(
                Math.round(Number(parsed.currentTempC) || 15),
                Math.max(...daily.map((d) => d.precipChance)),
                daily.some((d) => d.icon === 'snow')
              ),
            daily,
            sources: sources.slice(0, 5),
            dataSource: 'google_search_grounding',
            fetchedAt: new Date().toISOString(),
          };
        }
      }
    } catch {
      // Fall through cleanly to live Open-Meteo meteorological forecast
    }
  }

  return fetchOpenMeteoLiveWeather(cleanDest);
}

export function createApiApp(): Express {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/providers', (_req, res) => {
    res.json({
      huggingfaceConfigured: Boolean(process.env.HF_TOKEN?.trim()),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      aviationstackConfigured: Boolean(getAviationstackKey()),
      hfModel: HF_DEFAULT_MODELS[0],
    });
  });

  app.post('/api/itinerary/generate', async (req, res) => {
    try {
      const { constraints, placeholderVenues, provider } = req.body as {
        constraints?: TripConstraints;
        placeholderVenues?: PlaceholderVenue[];
        provider?: AiProvider;
      };

      if (!constraints || !constraints.destination || !constraints.startDate || !constraints.endDate) {
        res.status(400).json({ error: 'Missing required destination or date range.' });
        return;
      }

      const expectedDates = getDateRangeList(constraints.startDate, constraints.endDate);
      const prompt = buildGenerationPrompt(constraints, expectedDates, placeholderVenues);
      const draftRaw = await callItineraryLlm(prompt, provider);
      let itinerary = normalizeItinerary(draftRaw, constraints, expectedDates);
      let audit = evaluateItinerary(itinerary, constraints);

      if (!audit.allPassed) {
        const repairPrompt = buildRepairPrompt(itinerary, constraints, audit.violations);
        const repairedRaw = await callItineraryLlm(repairPrompt, provider);
        const repairedItinerary = normalizeItinerary(repairedRaw, constraints, expectedDates);
        const repairedAudit = evaluateItinerary(repairedItinerary, constraints);
        if (repairedAudit.violations.length <= audit.violations.length) {
          itinerary = repairedItinerary;
          audit = repairedAudit;
        }
      }

      res.json({ itinerary, audit, providerUsed: resolveActiveProvider(provider) });
    } catch (err) {
      const formatted = formatLlmError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/itinerary/repair', async (req, res) => {
    try {
      const { itinerary: currentItinerary, constraints, provider } = req.body as {
        itinerary?: Itinerary;
        constraints?: TripConstraints;
        provider?: AiProvider;
      };

      if (!currentItinerary || !constraints) {
        res.status(400).json({ error: 'Missing itinerary or constraints payload.' });
        return;
      }

      const currentAudit = evaluateItinerary(currentItinerary, constraints);
      if (currentAudit.allPassed) {
        res.json({ itinerary: currentItinerary, audit: currentAudit });
        return;
      }

      const expectedDates = currentItinerary.days.map((d) => d.date);
      const repairPrompt = buildRepairPrompt(currentItinerary, constraints, currentAudit.violations);
      const repairedRaw = await callItineraryLlm(repairPrompt, provider);
      const repairedItinerary = normalizeItinerary(repairedRaw, constraints, expectedDates);
      const repairedAudit = evaluateItinerary(repairedItinerary, constraints);

      res.json({
        itinerary: repairedItinerary,
        audit: repairedAudit,
        providerUsed: resolveActiveProvider(provider),
      });
    } catch (err) {
      const formatted = formatLlmError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/flights/ideas', async (req, res) => {
    try {
      const {
        origin,
        destination,
        departDate,
        returnDate,
        travelers,
        currency,
        cabin,
        provider,
      } = req.body as {
        origin?: string;
        destination?: string;
        departDate?: string;
        returnDate?: string;
        travelers?: number;
        currency?: CurrencyCode;
        cabin?: CabinClass;
        provider?: AiProvider;
      };

      if (!origin || !destination || !departDate || !returnDate) {
        res
          .status(400)
          .json({ error: 'Origin, destination, and travel dates are required.' });
        return;
      }

      const result = await searchLiveFlightIdeas({
        origin: origin.trim(),
        destination: destination.trim(),
        departDate,
        returnDate,
        travelers: Math.max(1, Math.min(12, Number(travelers) || 1)),
        currency: currency ?? 'INR',
        cabin: cabin ?? 'economy',
        provider,
      });

      res.json(result);
    } catch (err) {
      const formatted = formatLlmError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/flights/live', async (req, res) => {
    try {
      const { origin, destination, departDate, returnDate, currency, cabin } =
        req.body as {
          origin?: string;
          destination?: string;
          departDate?: string;
          returnDate?: string;
          currency?: CurrencyCode;
          cabin?: CabinClass;
        };

      if (!origin || !destination || !departDate || !returnDate) {
        res
          .status(400)
          .json({ error: 'Origin, destination, and travel dates are required.' });
        return;
      }

      const liveResult = await fetchLiveAviationstackSchedules({
        origin: sanitizeLocationInput(origin),
        destination: sanitizeLocationInput(destination),
        departDate,
        returnDate,
        currency: currency ?? 'INR',
        cabin: cabin ?? 'economy',
      });

      res.json(liveResult);
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : String(err);
      const status = rawMessage.includes('AVIATIONSTACK_API_KEY is not configured')
        ? 500
        : rawMessage.includes('Could not resolve')
          ? 400
          : rawMessage.includes('request limit reached')
            ? 429
            : 502;
      res.status(status).json({ error: rawMessage });
    }
  });

  app.post('/api/weather/forecast', async (req, res) => {
    try {
      const { destination, startDate, endDate } = req.body as {
        destination?: string;
        startDate?: string;
        endDate?: string;
      };

      if (!destination || !destination.trim()) {
        res.status(400).json({ error: 'Destination city is required.' });
        return;
      }

      const forecast = await fetchDestinationWeather({
        destination,
        startDate,
        endDate,
      });

      res.json(forecast);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to fetch weather forecast.';
      res.status(502).json({ error: message });
    }
  });

  // Always return JSON for unhandled Express errors (e.g. malformed request body)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message =
      err instanceof Error ? err.message : 'Unexpected server error.';
    res.status(500).json({ error: message });
  });

  return app;
}

const app = createApiApp();

export default app;
