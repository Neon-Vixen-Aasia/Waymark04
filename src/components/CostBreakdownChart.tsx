import React, { useId, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Itinerary, TripConstraints } from '../types/travel';
import { convertCurrencyAmount, formatCurrency } from '../lib/constraints';
import { CURRENCY_SYMBOLS } from '../data/presets';
import { GlassCard } from './glass/GlassPrimitives';

interface CostBreakdownChartProps {
  itinerary: Itinerary;
  constraints: TripConstraints;
  theme: 'dark' | 'light';
  onUpdateEstimates?: (updates: {
    flightCostEstimate?: number;
    hotelCostEstimate?: number;
  }) => void;
  variant?: 'summary' | 'export';
}

interface BreakdownSlice {
  key: 'flights' | 'hotels' | 'food' | 'activities';
  name: string;
  value: number;
  color: string;
  gradientStart: string;
  gradientEnd: string;
  sourceLabel: string;
}

const SLICE_PALETTE = {
  flights: {
    color: '#06B6D4',
    gradientStart: '#22D3EE',
    gradientEnd: '#0284C7',
  },
  hotels: {
    color: '#14B8A6',
    gradientStart: '#2DD4BF',
    gradientEnd: '#0D9488',
  },
  food: {
    color: '#F59E0B',
    gradientStart: '#FBBF24',
    gradientEnd: '#EA580C',
  },
  activities: {
    color: '#A855F7',
    gradientStart: '#C084FC',
    gradientEnd: '#7C3AED',
  },
} as const;

interface CustomGlassTooltipProps {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    payload?: BreakdownSlice;
  }>;
  currency: TripConstraints['currency'];
}

const GlassChartTooltip: React.FC<CustomGlassTooltipProps> = ({
  active,
  payload,
  currency,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0];
  const label = item.name || item.payload?.name || 'Category';
  const val = Number(item.value) || 0;

  return (
    <div className="glass-modal rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-slate-50 shadow-lg">
      <div className="font-medium text-slate-700 dark:text-slate-300">
        {label}
      </div>
      <div className="font-mono tabular-nums font-semibold text-sm text-slate-950 dark:text-white mt-0.5">
        {formatCurrency(val, currency)}
      </div>
    </div>
  );
};

export const CostBreakdownChart: React.FC<CostBreakdownChartProps> = ({
  itinerary,
  constraints,
  theme,
  onUpdateEstimates,
}) => {
  const [chartType, setChartType] = useState<'donut' | 'bar'>('donut');
  const chartUid = useId().replace(/:/g, '');

  const { slices, grandTotal } = useMemo(() => {
    let foodTotal = 0;
    let activitiesTotal = 0;

    for (const day of itinerary.days) {
      for (const act of day.activities) {
        const cost = Math.max(0, Number(act.estimatedCost) || 0);
        if (act.category === 'dining') {
          foodTotal += cost;
        } else {
          activitiesTotal += cost;
        }
      }
    }

    const flightsTotal = Math.max(0, Number(constraints.flightCostEstimate) || 0);
    const hotelsTotal = Math.max(0, Number(constraints.hotelCostEstimate) || 0);

    const items: BreakdownSlice[] = [
      {
        key: 'flights',
        name: 'Flights',
        value: flightsTotal,
        ...SLICE_PALETTE.flights,
        sourceLabel: 'Est. round-trip',
      },
      {
        key: 'hotels',
        name: 'Hotels',
        value: hotelsTotal,
        ...SLICE_PALETTE.hotels,
        sourceLabel: 'Est. stay',
      },
      {
        key: 'food',
        name: 'Food',
        value: foodTotal,
        ...SLICE_PALETTE.food,
        sourceLabel: 'From itinerary',
      },
      {
        key: 'activities',
        name: 'Activities',
        value: activitiesTotal,
        ...SLICE_PALETTE.activities,
        sourceLabel: 'From itinerary',
      },
    ];

    const sum = items.reduce((acc, item) => acc + item.value, 0);
    return { slices: items, grandTotal: sum };
  }, [
    itinerary,
    constraints.flightCostEstimate,
    constraints.hotelCostEstimate,
  ]);

  const symbol = CURRENCY_SYMBOLS[constraints.currency];
  const stepSize =
    constraints.currency === 'INR' || constraints.currency === 'JPY' ? 1000 : 50;

  const isDark = theme === 'dark';
  const axisTickColor = isDark ? '#CBD5E1' : '#334155';
  const yAxisTickColor = isDark ? '#F8FAFC' : '#0F172A';
  const axisLineColor = isDark
    ? 'rgba(255,255,255,0.2)'
    : 'rgba(15,23,42,0.16)';
  const pieStrokeColor = isDark
    ? 'rgba(15,23,42,0.65)'
    : 'rgba(255,255,255,0.75)';

  return (
    <GlassCard className="p-5" aria-label="Trip cost breakdown">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
            Total Trip Spending Distribution
          </h2>
          <p className="text-xs text-slate-700 dark:text-slate-300 mt-0.5 font-mono tabular-nums">
            All-in estimate: {formatCurrency(grandTotal, constraints.currency)}
            {constraints.currency !== 'INR' && (
              <>
                {' '}
                · ≈{' '}
                {formatCurrency(
                  convertCurrencyAmount(grandTotal, constraints.currency, 'INR'),
                  'INR'
                )}
              </>
            )}{' '}
            ({constraints.travelers}{' '}
            {constraints.travelers === 1 ? 'traveler' : 'travelers'})
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-white/25 dark:bg-slate-950/40 border border-white/30 dark:border-white/15 shrink-0">
          <button
            type="button"
            onClick={() => setChartType('donut')}
            className={`px-3 py-1 text-xs font-medium rounded-lg transition-all duration-200 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              chartType === 'donut'
                ? 'bg-gradient-to-r from-cyan-500 to-sky-600 text-white shadow-[0_2px_10px_rgba(6,182,212,0.3)]'
                : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
            }`}
          >
            Donut
          </button>
          <button
            type="button"
            onClick={() => setChartType('bar')}
            className={`px-3 py-1 text-xs font-medium rounded-lg transition-all duration-200 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              chartType === 'bar'
                ? 'bg-gradient-to-r from-cyan-500 to-sky-600 text-white shadow-[0_2px_10px_rgba(6,182,212,0.3)]'
                : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
            }`}
          >
            Bar
          </button>
        </div>
      </div>

      {/* Chart + Structured Legend Grid */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
        {/* Transparent Recharts Visualization with Soft Gradient Fills */}
        <div className="md:col-span-5 h-52 w-full min-w-0">
          {grandTotal === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-600 dark:text-slate-400 border border-dashed border-white/35 dark:border-white/20 rounded-xl">
              Add costs or flight/hotel estimates to visualize spending.
            </div>
          ) : chartType === 'donut' ? (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart style={{ background: 'transparent' }}>
                <defs>
                  {slices.map((s) => (
                    <linearGradient
                      key={s.key}
                      id={`grad-${chartUid}-${s.key}`}
                      x1="0"
                      y1="0"
                      x2="1"
                      y2="1"
                    >
                      <stop offset="0%" stopColor={s.gradientStart} stopOpacity={0.92} />
                      <stop offset="100%" stopColor={s.gradientEnd} stopOpacity={0.82} />
                    </linearGradient>
                  ))}
                </defs>
                <Pie
                  data={slices.filter((s) => s.value > 0)}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={78}
                  paddingAngle={3}
                  stroke={pieStrokeColor}
                  strokeWidth={2}
                  isAnimationActive={false}
                >
                  {slices
                    .filter((s) => s.value > 0)
                    .map((entry) => (
                      <Cell
                        key={entry.key}
                        fill={`url(#grad-${chartUid}-${entry.key})`}
                      />
                    ))}
                </Pie>
                <Tooltip
                  content={<GlassChartTooltip currency={constraints.currency} />}
                />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={slices}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
                style={{ background: 'transparent' }}
              >
                <defs>
                  {slices.map((s) => (
                    <linearGradient
                      key={s.key}
                      id={`bar-grad-${chartUid}-${s.key}`}
                      x1="0"
                      y1="0"
                      x2="1"
                      y2="0"
                    >
                      <stop offset="0%" stopColor={s.gradientEnd} stopOpacity={0.85} />
                      <stop offset="100%" stopColor={s.gradientStart} stopOpacity={0.95} />
                    </linearGradient>
                  ))}
                </defs>
                <XAxis
                  type="number"
                  tickFormatter={(v) =>
                    formatCurrency(Number(v), constraints.currency)
                  }
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  axisLine={{ stroke: axisLineColor }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={72}
                  tick={{ fontSize: 12, fill: yAxisTickColor }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{
                    fill: isDark
                      ? 'rgba(255,255,255,0.06)'
                      : 'rgba(15,23,42,0.05)',
                  }}
                  content={<GlassChartTooltip currency={constraints.currency} />}
                />
                <Bar
                  dataKey="value"
                  radius={[0, 8, 8, 0]}
                  barSize={22}
                  isAnimationActive={false}
                >
                  {slices.map((entry) => (
                    <Cell
                      key={entry.key}
                      fill={`url(#bar-grad-${chartUid}-${entry.key})`}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Tabular Breakdown + Editable Flight/Hotel Inputs */}
        <div className="md:col-span-7 divide-y divide-white/25 dark:divide-white/10">
          {slices.map((slice) => {
            const pct =
              grandTotal > 0 ? Math.round((slice.value / grandTotal) * 100) : 0;
            const isEditable =
              Boolean(onUpdateEstimates) &&
              (slice.key === 'flights' || slice.key === 'hotels');

            return (
              <div
                key={slice.key}
                className="py-2.5 flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    aria-hidden="true"
                    className="w-3 h-3 rounded-md shrink-0 shadow-xs"
                    style={{
                      background: `linear-gradient(135deg, ${slice.gradientStart}, ${slice.gradientEnd})`,
                    }}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-950 dark:text-white">
                      {slice.name}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                      {slice.sourceLabel}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                  {isEditable ? (
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-cyan-800 dark:text-cyan-300">
                        {symbol}
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={stepSize}
                        aria-label={`${slice.name} total estimate`}
                        value={slice.value}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          if (slice.key === 'flights') {
                            onUpdateEstimates?.({ flightCostEstimate: val });
                          } else if (slice.key === 'hotels') {
                            onUpdateEstimates?.({ hotelCostEstimate: val });
                          }
                        }}
                        className="glass-input w-24 px-2.5 py-1 text-right text-xs font-medium text-slate-950 dark:text-white rounded-xl"
                      />
                    </div>
                  ) : (
                    <span className="text-xs font-semibold text-slate-950 dark:text-white">
                      {formatCurrency(slice.value, constraints.currency)}
                    </span>
                  )}

                  <span className="w-10 text-right text-xs text-slate-700 dark:text-slate-300">
                    {pct}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </GlassCard>
  );
};
