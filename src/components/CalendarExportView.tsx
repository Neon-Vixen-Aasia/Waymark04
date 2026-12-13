import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Copy,
  FileJson,
  FileSpreadsheet,
} from 'lucide-react';
import {
  CalendarExportOptions,
  Itinerary,
  TripConstraints,
} from '../types/travel';
import { COMMON_TIMEZONES } from '../data/presets';
import {
  generateCsvSchedule,
  generateIcsCalendar,
  triggerFileDownload,
} from '../lib/ics';
import { CostBreakdownChart } from './CostBreakdownChart';
import {
  GlassButton,
  GlassCard,
  GlassSelect,
} from './glass/GlassPrimitives';

interface CalendarExportViewProps {
  itinerary: Itinerary;
  constraints: TripConstraints;
  theme: 'dark' | 'light';
  exportOptions: CalendarExportOptions;
  onChangeOptions: (next: CalendarExportOptions) => void;
  onUpdateEstimates: (updates: {
    flightCostEstimate?: number;
    hotelCostEstimate?: number;
  }) => void;
  onDownloadIcs: () => void;
}

export const CalendarExportView: React.FC<CalendarExportViewProps> = ({
  itinerary,
  constraints,
  theme,
  exportOptions,
  onChangeOptions,
  onUpdateEstimates,
  onDownloadIcs,
}) => {
  const [copied, setCopied] = useState(false);

  const icsContent = useMemo(
    () => generateIcsCalendar(itinerary, exportOptions),
    [itinerary, exportOptions]
  );

  const totalEvents = itinerary.days.reduce(
    (sum, d) => sum + d.activities.length,
    0
  );

  const slug = itinerary.destination
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(icsContent);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored if clipboard blocked in sandbox
    }
  };

  const handleDownloadCsv = () => {
    const csv = generateCsvSchedule(itinerary);
    triggerFileDownload(
      csv,
      `${slug || 'travel'}-itinerary.csv`,
      'text/csv;charset=utf-8'
    );
  };

  const handleDownloadJson = () => {
    triggerFileDownload(
      JSON.stringify(itinerary, null, 2),
      `${slug || 'travel'}-itinerary.json`,
      'application/json;charset=utf-8'
    );
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-950 dark:text-white tracking-tight">
          Calendar Export (.ics)
        </h1>
        <p className="text-sm text-slate-700 dark:text-slate-300 mt-1 max-w-2xl leading-relaxed">
          Export all {totalEvents} scheduled stops as a standards-compliant RFC 5545 iCalendar file ready for Apple Calendar, Google Calendar, or Microsoft Outlook.
        </p>
      </div>

      <CostBreakdownChart
        itinerary={itinerary}
        constraints={constraints}
        theme={theme}
        onUpdateEstimates={onUpdateEstimates}
        variant="export"
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Export Settings & Glowing Glass Export Button Group */}
        <GlassCard className="xl:col-span-5 p-5 space-y-5">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
              Calendar Settings
            </h2>
            <p className="text-xs text-slate-700 dark:text-slate-300 mt-0.5">
              Customize timezone and metadata written into each VEVENT block.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label
                htmlFor="ics-timezone"
                className="block text-xs font-medium text-slate-800 dark:text-slate-200 mb-1"
              >
                Event timezone (TZID)
              </label>
              <GlassSelect
                id="ics-timezone"
                value={exportOptions.timezone}
                onChange={(e) =>
                  onChangeOptions({ ...exportOptions, timezone: e.target.value })
                }
                className="font-mono"
              >
                {!COMMON_TIMEZONES.includes(
                  exportOptions.timezone as (typeof COMMON_TIMEZONES)[number]
                ) && (
                  <option value={exportOptions.timezone}>
                    {exportOptions.timezone}
                  </option>
                )}
                {COMMON_TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </GlassSelect>
            </div>

            <div className="space-y-2.5 pt-1">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-xs text-slate-800 dark:text-slate-200">
                  Include estimated cost in description
                </span>
                <input
                  type="checkbox"
                  checked={exportOptions.includeCosts}
                  onChange={(e) =>
                    onChangeOptions({
                      ...exportOptions,
                      includeCosts: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded border-white/30 accent-cyan-500 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                />
              </label>

              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-xs text-slate-800 dark:text-slate-200">
                  Include venue notes and transit tips
                </span>
                <input
                  type="checkbox"
                  checked={exportOptions.includeNotes}
                  onChange={(e) =>
                    onChangeOptions({
                      ...exportOptions,
                      includeNotes: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded border-white/30 accent-cyan-500 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                />
              </label>

              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-xs text-slate-800 dark:text-slate-200">
                  Add calendar alert reminder (VALARM)
                </span>
                <input
                  type="checkbox"
                  checked={exportOptions.includeAlarm}
                  onChange={(e) =>
                    onChangeOptions({
                      ...exportOptions,
                      includeAlarm: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded border-white/30 accent-cyan-500 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                />
              </label>

              {exportOptions.includeAlarm && (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <label
                    htmlFor="alarm-minutes"
                    className="text-xs text-slate-700 dark:text-slate-300"
                  >
                    Reminder lead time
                  </label>
                  <GlassSelect
                    id="alarm-minutes"
                    value={exportOptions.alarmMinutesBefore}
                    onChange={(e) =>
                      onChangeOptions({
                        ...exportOptions,
                        alarmMinutesBefore: Number(e.target.value),
                      })
                    }
                    className="w-auto px-2.5 py-1.5 font-mono"
                  >
                    <option value={10}>10 min before</option>
                    <option value={15}>15 min before</option>
                    <option value={30}>30 min before</option>
                    <option value={60}>60 min before</option>
                  </GlassSelect>
                </div>
              )}
            </div>
          </div>

          {/* Glass Export Button Group (.ics, CSV, JSON) with Hover Glow */}
          <div className="border-t border-white/25 dark:border-white/15 pt-4 space-y-2.5">
            <GlassButton
              variant="primary"
              onClick={onDownloadIcs}
              className="w-full py-2.5 text-sm"
            >
              <Calendar className="w-4 h-4" />
              Download .ics Calendar
            </GlassButton>

            <div className="grid grid-cols-2 gap-2.5">
              <GlassButton
                variant="secondary"
                onClick={handleDownloadCsv}
                className="w-full py-2.5"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-700 dark:text-cyan-300" />
                Download CSV
              </GlassButton>
              <GlassButton
                variant="secondary"
                onClick={handleDownloadJson}
                className="w-full py-2.5"
              >
                <FileJson className="w-3.5 h-3.5 text-cyan-700 dark:text-cyan-300" />
                Download JSON
              </GlassButton>
            </div>
          </div>
        </GlassCard>

        {/* Right: Heavily Frosted Dark-Glass RFC 5545 Preview */}
        <section className="xl:col-span-7 relative rounded-2xl bg-slate-950/75 dark:bg-slate-950/70 backdrop-blur-2xl border border-white/20 shadow-[0_8px_32px_rgba(0,0,0,0.28)] overflow-hidden">
          <div className="pointer-events-none absolute top-0 inset-x-4 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent" />
          <div className="px-4 py-3 border-b border-white/15 flex items-center justify-between gap-3">
            <div className="text-xs font-mono text-slate-200 truncate">
              {slug || 'travel'}-itinerary.ics · {totalEvents} VEVENT blocks
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-100 bg-white/10 hover:bg-white/20 border border-white/20 rounded-xl transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy .ics
                </>
              )}
            </button>
          </div>
          <pre className="p-4 text-[11px] leading-relaxed font-mono text-slate-100 overflow-x-auto max-h-[540px] overflow-y-auto">
            {icsContent}
          </pre>
        </section>
      </div>
    </div>
  );
};
