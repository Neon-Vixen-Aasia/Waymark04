import React from 'react';
import { Moon, RefreshCw, Sun } from 'lucide-react';
import {
  AiProvider,
  CurrencyCode,
  DestinationPreset,
  PaceLevel,
  TripConstraints,
} from '../types/travel';
import {
  CURRENCY_SYMBOLS,
  DESTINATION_PRESETS,
  INTEREST_OPTIONS,
} from '../data/presets';
import { calculateDayCount } from '../lib/constraints';
import {
  GlassButton,
  GlassInput,
  GlassSelect,
} from './glass/GlassPrimitives';

interface ConstraintsSidebarProps {
  constraints: TripConstraints;
  provider: AiProvider;
  hfConfigured: boolean;
  hfModel: string;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onChangeProvider: (provider: AiProvider) => void;
  onChange: (next: TripConstraints) => void;
  onSelectPreset: (preset: DestinationPreset) => void;
  onGenerate: () => void;
  isGenerating: boolean;
}

const CURRENCIES: CurrencyCode[] = ['INR', 'USD', 'EUR', 'CAD', 'GBP', 'JPY'];

const PACE_OPTIONS: Array<{ value: PaceLevel; label: string; cap: string }> = [
  { value: 'relaxed', label: 'Relaxed', cap: '≤ 6h/d' },
  { value: 'balanced', label: 'Balanced', cap: '≤ 8.5h/d' },
  { value: 'packed', label: 'Packed', cap: '≤ 11h/d' },
];

export const ConstraintsSidebar: React.FC<ConstraintsSidebarProps> = ({
  constraints,
  provider,
  hfConfigured,
  hfModel,
  theme,
  onToggleTheme,
  onChangeProvider,
  onChange,
  onSelectPreset,
  onGenerate,
  isGenerating,
}) => {
  const dayCount = calculateDayCount(constraints.startDate, constraints.endDate);
  const symbol = CURRENCY_SYMBOLS[constraints.currency];

  const updateField = <K extends keyof TripConstraints>(
    key: K,
    value: TripConstraints[K]
  ) => {
    onChange({ ...constraints, [key]: value });
  };

  const toggleInterest = (interest: string) => {
    const exists = constraints.interests.includes(interest);
    const next = exists
      ? constraints.interests.filter((item) => item !== interest)
      : [...constraints.interests, interest];
    updateField('interests', next);
  };

  return (
    <aside className="glass-surface rounded-2xl w-full lg:w-[356px] shrink-0 flex flex-col overflow-hidden self-start lg:sticky lg:top-[76px] lg:max-h-[calc(100vh-96px)]">
      {/* Header + Light/Dark Glass Mode Switch */}
      <div className="p-5 border-b border-white/25 dark:border-white/15 flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white tracking-tight">
            Trip Constraints
          </h2>
          <p className="text-xs text-slate-700 dark:text-slate-300 mt-1 leading-relaxed">
            Define hard budget and schedule bounds. Changes re-verify the active itinerary immediately.
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} glass theme`}
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-xl bg-white/35 dark:bg-white/10 hover:bg-white/55 dark:hover:bg-white/20 border border-white/40 dark:border-white/20 text-slate-800 dark:text-slate-100 transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          {theme === 'dark' ? (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-300" strokeWidth={1.75} />
              <span>Light</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 text-indigo-700" strokeWidth={1.75} />
              <span>Dark</span>
            </>
          )}
        </button>
      </div>

      <div className="p-5 space-y-6 overflow-y-auto flex-1">
        {/* Destination & Presets */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <label
              htmlFor="destination-input"
              className="text-xs font-semibold text-slate-800 dark:text-slate-100"
            >
              Destination
            </label>
            <span className="text-xs text-slate-600 dark:text-slate-400">
              Offline placeholder pools
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {DESTINATION_PRESETS.map((preset) => {
              const active =
                constraints.destination.trim().toLowerCase() ===
                preset.name.toLowerCase();
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectPreset(preset)}
                  className={`px-3 py-2 text-xs font-medium rounded-xl border text-left transition-all duration-200 whitespace-nowrap truncate cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    active
                      ? 'bg-gradient-to-r from-cyan-500 to-sky-600 text-white border-white/30 shadow-[0_4px_16px_rgba(6,182,212,0.32)]'
                      : 'bg-white/25 dark:bg-white/8 text-slate-800 dark:text-slate-200 border-white/35 dark:border-white/15 hover:bg-white/45 dark:hover:bg-white/15'
                  }`}
                >
                  {preset.name.split(',')[0]}
                </button>
              );
            })}
          </div>

          <GlassInput
            id="destination-input"
            type="text"
            value={constraints.destination}
            onChange={(e) => updateField('destination', e.target.value)}
            placeholder="e.g., Kyoto, Japan or Vienna, Austria"
          />
        </section>

        <div className="border-t border-white/25 dark:border-white/10" />

        {/* Dates */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              Dates
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
              {dayCount} {dayCount === 1 ? 'day' : 'days'} (max 10)
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="start-date"
                className="block text-xs text-slate-700 dark:text-slate-300 mb-1"
              >
                Start date
              </label>
              <GlassInput
                id="start-date"
                type="date"
                value={constraints.startDate}
                onChange={(e) => {
                  const nextStart = e.target.value;
                  const nextEnd =
                    nextStart > constraints.endDate ? nextStart : constraints.endDate;
                  onChange({ ...constraints, startDate: nextStart, endDate: nextEnd });
                }}
                className="px-2.5 py-2 text-xs font-mono tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="end-date"
                className="block text-xs text-slate-700 dark:text-slate-300 mb-1"
              >
                End date
              </label>
              <GlassInput
                id="end-date"
                type="date"
                min={constraints.startDate}
                value={constraints.endDate}
                onChange={(e) => updateField('endDate', e.target.value)}
                className="px-2.5 py-2 text-xs font-mono tabular-nums"
              />
            </div>
          </div>
        </section>

        <div className="border-t border-white/25 dark:border-white/10" />

        {/* Budget Rules (including INR ₹) */}
        <section className="space-y-3">
          <span className="block text-xs font-semibold text-slate-800 dark:text-slate-100">
            Budget Constraints
          </span>

          <div className="grid grid-cols-12 gap-2">
            <div className="col-span-6">
              <label
                htmlFor="total-budget"
                className="block text-xs text-slate-700 dark:text-slate-300 mb-1"
              >
                Total ceiling ({symbol})
              </label>
              <div className="relative">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono font-semibold text-cyan-700 dark:text-cyan-300"
                >
                  {symbol}
                </span>
                <GlassInput
                  id="total-budget"
                  type="number"
                  min={50}
                  step={
                    constraints.currency === 'INR' || constraints.currency === 'JPY'
                      ? 1000
                      : 25
                  }
                  value={constraints.budget}
                  onChange={(e) =>
                    updateField('budget', Math.max(0, Number(e.target.value) || 0))
                  }
                  className="pl-7 pr-2.5 py-2 text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="col-span-3">
              <label
                htmlFor="currency-select"
                className="block text-xs text-slate-700 dark:text-slate-300 mb-1"
              >
                Currency
              </label>
              <GlassSelect
                id="currency-select"
                value={constraints.currency}
                onChange={(e) =>
                  updateField('currency', e.target.value as CurrencyCode)
                }
                className="px-2 py-2 font-mono"
              >
                {CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </GlassSelect>
            </div>

            <div className="col-span-3">
              <label
                htmlFor="travelers-input"
                className="block text-xs text-slate-700 dark:text-slate-300 mb-1"
              >
                People
              </label>
              <GlassInput
                id="travelers-input"
                type="number"
                min={1}
                max={12}
                value={constraints.travelers}
                onChange={(e) =>
                  updateField(
                    'travelers',
                    Math.max(1, Math.min(12, Number(e.target.value) || 1))
                  )
                }
                className="px-2.5 py-2 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="pt-1 space-y-2.5">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-xs text-slate-800 dark:text-slate-200">
                Enforce per-day spend cap
              </span>
              <input
                type="checkbox"
                checked={constraints.enforceDailyCap}
                onChange={(e) => updateField('enforceDailyCap', e.target.checked)}
                className="h-4 w-4 rounded border-white/30 accent-cyan-500 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              />
            </label>

            {constraints.enforceDailyCap && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="daily-cap"
                  className="text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap"
                >
                  Max / day ({symbol})
                </label>
                <div className="relative flex-1">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-mono font-semibold text-cyan-700 dark:text-cyan-300"
                  >
                    {symbol}
                  </span>
                  <GlassInput
                    id="daily-cap"
                    type="number"
                    min={25}
                    step={
                      constraints.currency === 'INR' || constraints.currency === 'JPY'
                        ? 500
                        : 10
                    }
                    value={constraints.dailyBudgetCap}
                    onChange={(e) =>
                      updateField(
                        'dailyBudgetCap',
                        Math.max(0, Number(e.target.value) || 0)
                      )
                    }
                    className="pl-7 pr-2.5 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>
              </div>
            )}
          </div>
        </section>

        <div className="border-t border-white/25 dark:border-white/10" />

        {/* Schedule & Time Window Rules */}
        <section className="space-y-3.5">
          <span className="block text-xs font-semibold text-slate-800 dark:text-slate-100">
            Time & Pacing Rules
          </span>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="day-start-time"
                className="block text-xs text-slate-700 dark:text-slate-300 mb-1"
              >
                Earliest start
              </label>
              <GlassInput
                id="day-start-time"
                type="time"
                value={constraints.dayStartTime}
                onChange={(e) => updateField('dayStartTime', e.target.value)}
                className="px-2.5 py-2 text-xs font-mono tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="day-end-time"
                className="block text-xs text-slate-700 dark:text-slate-300 mb-1"
              >
                Latest end
              </label>
              <GlassInput
                id="day-end-time"
                type="time"
                value={constraints.dayEndTime}
                onChange={(e) => updateField('dayEndTime', e.target.value)}
                className="px-2.5 py-2 text-xs font-mono tabular-nums"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label
                htmlFor="transit-buffer"
                className="text-xs text-slate-700 dark:text-slate-300"
              >
                Minimum transit buffer
              </label>
              <span className="text-xs font-mono tabular-nums text-cyan-800 dark:text-cyan-300 font-semibold">
                {constraints.minTransitMinutes} min
              </span>
            </div>
            <input
              id="transit-buffer"
              type="range"
              min={0}
              max={60}
              step={5}
              value={constraints.minTransitMinutes}
              onChange={(e) =>
                updateField('minTransitMinutes', Number(e.target.value))
              }
              className="glass-range w-full cursor-pointer"
            />
          </div>

          <div>
            <span className="block text-xs text-slate-700 dark:text-slate-300 mb-1.5">
              Daily pace limit
            </span>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-white/25 dark:bg-slate-950/35 border border-white/30 dark:border-white/15">
              {PACE_OPTIONS.map((opt) => {
                const active = constraints.pace === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => updateField('pace', opt.value)}
                    className={`px-2 py-1.5 rounded-lg text-xs font-medium transition-all duration-200 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                      active
                        ? 'bg-gradient-to-r from-cyan-500 to-sky-600 text-white shadow-[0_2px_12px_rgba(6,182,212,0.3)]'
                        : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1.5 font-mono tabular-nums">
              {PACE_OPTIONS.find((p) => p.value === constraints.pace)?.cap} active scheduled time
            </p>
          </div>
        </section>

        <div className="border-t border-white/25 dark:border-white/10" />

        {/* Preferences */}
        <section className="space-y-3">
          <span className="block text-xs font-semibold text-slate-800 dark:text-slate-100">
            Focus Areas
          </span>
          <div className="flex flex-wrap gap-1.5">
            {INTEREST_OPTIONS.map((interest) => {
              const selected = constraints.interests.includes(interest);
              return (
                <button
                  key={interest}
                  type="button"
                  onClick={() => toggleInterest(interest)}
                  className={`px-3 py-1.5 text-xs rounded-xl border transition-all duration-200 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    selected
                      ? 'bg-cyan-500/20 dark:bg-cyan-400/20 text-cyan-950 dark:text-cyan-100 border-cyan-500/50 dark:border-cyan-400/50 font-medium shadow-[0_0_12px_rgba(34,211,238,0.18)]'
                      : 'bg-white/25 dark:bg-white/8 text-slate-700 dark:text-slate-300 border-white/35 dark:border-white/15 hover:bg-white/45 dark:hover:bg-white/15'
                  }`}
                >
                  {interest}
                </button>
              );
            })}
          </div>

          <div>
            <label
              htmlFor="must-include"
              className="block text-xs text-slate-700 dark:text-slate-300 mb-1"
            >
              Must-include notes (optional)
            </label>
            <textarea
              id="must-include"
              rows={2}
              value={constraints.mustInclude}
              onChange={(e) => updateField('mustInclude', e.target.value)}
              placeholder="e.g., Afternoon museum visit, vegetarian dinner"
              className="glass-input w-full px-3 py-2 text-xs text-slate-900 dark:text-slate-50 placeholder:text-slate-500 dark:placeholder:text-slate-400 rounded-xl resize-none"
            />
          </div>
        </section>
      </div>

      {/* Sticky Footer Action + Model Source Selector */}
      <div className="p-4 border-t border-white/25 dark:border-white/15 bg-white/20 dark:bg-slate-950/30 space-y-3">
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200">
              AI Model Source
            </span>
            <span className="text-[11px] text-slate-600 dark:text-slate-400 truncate max-w-[170px]">
              {provider === 'huggingface' || (provider === 'auto' && hfConfigured)
                ? hfModel.split('/').pop()
                : 'Gemini Free Tier'}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-white/25 dark:bg-slate-950/40 border border-white/30 dark:border-white/15">
            {(
              [
                { value: 'auto', label: 'Auto' },
                { value: 'huggingface', label: 'Hugging Face' },
                { value: 'gemini', label: 'Gemini Free' },
              ] as const
            ).map((opt) => {
              const active = provider === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeProvider(opt.value)}
                  className={`px-1.5 py-1 rounded-lg text-[11px] font-medium transition-all duration-200 whitespace-nowrap truncate cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    active
                      ? 'bg-white/75 dark:bg-white/20 text-slate-950 dark:text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          {provider === 'huggingface' && !hfConfigured && (
            <p className="text-[11px] text-amber-900 dark:text-amber-300 mt-1.5 leading-snug">
              Add a free <code className="font-mono">HF_TOKEN</code> in Settings &gt; Secrets to call open-source Hugging Face models.
            </p>
          )}
        </div>

        <GlassButton
          variant="primary"
          onClick={onGenerate}
          disabled={isGenerating || !constraints.destination.trim()}
          className="w-full py-2.5 text-sm"
        >
          <RefreshCw className={`w-4 h-4 ${isGenerating ? 'animate-spin' : ''}`} />
          {isGenerating ? 'Building & Verifying...' : 'Generate Itinerary'}
        </GlassButton>
      </div>
    </aside>
  );
};
