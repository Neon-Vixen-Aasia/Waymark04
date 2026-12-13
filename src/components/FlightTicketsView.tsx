import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ExternalLink,
  Plane,
  Radio,
  RefreshCw,
  Search,
} from 'lucide-react';
import {
  AiProvider,
  CabinClass,
  ConstraintAuditReport,
  FlightSearchResponse,
  LiveFlightSearchResponse,
  TripConstraints,
} from '../types/travel';
import { ORIGIN_AIRPORT_PRESETS } from '../data/presets';
import {
  convertCurrencyAmount,
  formatCurrency,
} from '../lib/constraints';
import { parseApiJson } from '../lib/http';
import {
  GlassButton,
  GlassCard,
  GlassInput,
  GlassPanel,
} from './glass/GlassPrimitives';

interface FlightTicketsViewProps {
  constraints: TripConstraints;
  audit: ConstraintAuditReport;
  provider: AiProvider;
  aviationstackConfigured: boolean;
  onSwitchToInr: () => void;
  onApplyFlightCost: (totalFlightCost: number) => void;
}

type FlightViewMode = 'live_schedule' | 'fare_ideas';

const CABIN_OPTIONS: Array<{ value: CabinClass; label: string }> = [
  { value: 'economy', label: 'Economy' },
  { value: 'premium_economy', label: 'Premium Economy' },
  { value: 'business', label: 'Business' },
];

function buildSkyscannerUrl(
  origin: string,
  destination: string,
  departDate: string,
  returnDate: string
): string {
  const query = encodeURIComponent(
    `${origin} to ${destination} flights ${departDate} ${returnDate}`
  );
  return `https://www.skyscanner.co.in/transport/flights/?q=${query}`;
}

function isSafeExternalUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function formatIsoTime(iso?: string): string {
  if (!iso) return '—';
  const match = /T(\d{2}:\d{2})/.exec(iso);
  if (match) return match[1];
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatStatusLabel(status: string): string {
  const clean = status.trim().toLowerCase();
  if (!clean) return 'Scheduled';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export const FlightTicketsView: React.FC<FlightTicketsViewProps> = ({
  constraints,
  audit,
  provider,
  aviationstackConfigured,
  onSwitchToInr,
  onApplyFlightCost,
}) => {
  const [mode, setMode] = useState<FlightViewMode>(
    aviationstackConfigured ? 'live_schedule' : 'fare_ideas'
  );
  const userToggledModeRef = useRef(false);
  const [origin, setOrigin] = useState('New Delhi (DEL)');
  const [cabin, setCabin] = useState<CabinClass>('economy');
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fareResults, setFareResults] = useState<FlightSearchResponse | null>(null);
  const [liveResults, setLiveResults] = useState<LiveFlightSearchResponse | null>(null);
  const [appliedFlightId, setAppliedFlightId] = useState<string | null>(null);

  // Sync default tab once /api/providers confirms Aviationstack is configured
  useEffect(() => {
    if (aviationstackConfigured && !userToggledModeRef.current) {
      setMode('live_schedule');
    }
  }, [aviationstackConfigured]);

  // Clear stale flight results and errors whenever destination, origin, dates, or currency change
  useEffect(() => {
    setLiveResults(null);
    setFareResults(null);
    setAppliedFlightId(null);
    setError(null);
  }, [
    constraints.destination,
    constraints.startDate,
    constraints.endDate,
    constraints.currency,
    origin,
  ]);

  const handleSearch = async (targetMode: FlightViewMode = mode) => {
    if (!origin.trim() || !constraints.destination.trim()) return;
    setError(null);
    setIsSearching(true);

    try {
      if (targetMode === 'live_schedule') {
        const response = await fetch('/api/flights/live', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            origin: origin.trim(),
            destination: constraints.destination.trim(),
            departDate: constraints.startDate,
            returnDate: constraints.endDate,
            currency: constraints.currency,
            cabin,
          }),
        });

        const payload = await parseApiJson<LiveFlightSearchResponse>(
          response,
          'Could not retrieve live Aviationstack flight schedules.'
        );

        if (!response.ok || !payload.flights) {
          throw new Error(
            payload.error || 'Could not retrieve live Aviationstack flight schedules.'
          );
        }

        setLiveResults(payload);
      } else {
        const response = await fetch('/api/flights/ideas', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            origin: origin.trim(),
            destination: constraints.destination.trim(),
            departDate: constraints.startDate,
            returnDate: constraints.endDate,
            travelers: constraints.travelers,
            currency: constraints.currency,
            cabin,
            provider,
          }),
        });

        const payload = await parseApiJson<FlightSearchResponse>(
          response,
          'Could not retrieve international flight fare ideas.'
        );

        if (!response.ok || !payload.flights) {
          throw new Error(
            payload.error || 'Could not retrieve international flight fare ideas.'
          );
        }

        setFareResults(payload);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unexpected error searching international flights.'
      );
    } finally {
      setIsSearching(false);
    }
  };

  const lowestTotalFlight =
    fareResults && fareResults.flights.length > 0
      ? Math.min(...fareResults.flights.map((f) => f.estimatedTotalFare))
      : null;

  const combinedEstimate =
    lowestTotalFlight !== null ? lowestTotalFlight + audit.totalSpend : null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-950 dark:text-white tracking-tight">
            International Flight Tickets & Live Schedules
          </h1>
          <p className="text-sm text-slate-700 dark:text-slate-300 mt-1 max-w-2xl leading-relaxed">
            Inspect real-time operating schedules via Aviationstack or compare round-trip fare ideas for{' '}
            <span className="font-semibold text-slate-950 dark:text-white">
              {constraints.destination}
            </span>{' '}
            ({constraints.startDate} to {constraints.endDate}) with direct booking links.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {constraints.currency !== 'INR' && (
            <GlassButton variant="secondary" onClick={onSwitchToInr}>
              Switch to INR (₹)
            </GlassButton>
          )}

          <div className="flex items-center gap-1 p-1 rounded-xl bg-white/25 dark:bg-slate-900/45 border border-white/35 dark:border-white/20 backdrop-blur-md">
            <button
              type="button"
              onClick={() => {
                userToggledModeRef.current = true;
                setMode('live_schedule');
                setError(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all duration-200 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                mode === 'live_schedule'
                  ? 'bg-gradient-to-r from-cyan-500 to-sky-600 text-white shadow-[0_2px_10px_rgba(6,182,212,0.3)]'
                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              Aviationstack Live
            </button>
            <button
              type="button"
              onClick={() => {
                userToggledModeRef.current = true;
                setMode('fare_ideas');
                setError(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all duration-200 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                mode === 'fare_ideas'
                  ? 'bg-gradient-to-r from-cyan-500 to-sky-600 text-white shadow-[0_2px_10px_rgba(6,182,212,0.3)]'
                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              Fare Ideas ({constraints.currency})
            </button>
          </div>
        </div>
      </div>

      {/* Aviationstack secret setup notice when not yet added to Secrets */}
      {mode === 'live_schedule' && !aviationstackConfigured && (
        <GlassCard className="px-4 py-3 bg-amber-500/15 border-amber-400/40 text-xs text-amber-950 dark:text-amber-100 leading-relaxed">
          To fetch live Aviationstack flight schedules, save your key in{' '}
          <span className="font-semibold">Settings &gt; Secrets</span> as{' '}
          <code className="font-mono font-semibold">AVIATIONSTACK_API_KEY</code>.
          Your key stays strictly on the server and is never exposed in browser code.
        </GlassCard>
      )}

      {/* Search Configuration Panel */}
      <GlassCard className="p-5 space-y-4">
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="origin-airport-input"
              className="text-xs font-semibold text-slate-800 dark:text-slate-100"
            >
              Departure City / Airport
            </label>
            <span className="text-xs text-slate-700 dark:text-slate-300 font-mono tabular-nums">
              {constraints.travelers}{' '}
              {constraints.travelers === 1 ? 'traveler' : 'travelers'} ·{' '}
              {constraints.currency}
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {ORIGIN_AIRPORT_PRESETS.map((hub) => {
              const active =
                origin.trim().toLowerCase() === hub.label.toLowerCase();
              return (
                <button
                  key={hub.code}
                  type="button"
                  onClick={() => setOrigin(hub.label)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-xl border transition-all duration-200 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    active
                      ? 'bg-gradient-to-r from-cyan-500 to-sky-600 text-white border-white/30 shadow-[0_4px_14px_rgba(6,182,212,0.3)]'
                      : 'bg-white/25 dark:bg-white/8 text-slate-800 dark:text-slate-200 border-white/35 dark:border-white/15 hover:bg-white/45 dark:hover:bg-white/15'
                  }`}
                >
                  {hub.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end pt-1">
          <div className="md:col-span-5">
            <label
              htmlFor="origin-airport-input"
              className="block text-xs text-slate-700 dark:text-slate-300 mb-1"
            >
              Custom departure city or 3-letter IATA code
            </label>
            <GlassInput
              id="origin-airport-input"
              type="text"
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              placeholder="e.g., Mumbai (BOM) or Kochi (COK)"
            />
          </div>

          <div className="md:col-span-4">
            <span className="block text-xs text-slate-700 dark:text-slate-300 mb-1">
              Cabin class
            </span>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-white/25 dark:bg-slate-950/40 border border-white/30 dark:border-white/15">
              {CABIN_OPTIONS.map((opt) => {
                const active = cabin === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setCabin(opt.value)}
                    className={`px-2 py-1.5 text-xs font-medium rounded-lg transition-all duration-200 whitespace-nowrap truncate cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                      active
                        ? 'bg-gradient-to-r from-cyan-500 to-sky-600 text-white shadow-[0_2px_10px_rgba(6,182,212,0.3)]'
                        : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    {opt.label === 'Premium Economy' ? 'Prem. Eco' : opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="md:col-span-3">
            <GlassButton
              variant="primary"
              onClick={() => handleSearch(mode)}
              disabled={isSearching || !origin.trim()}
              className="w-full py-2.5"
            >
              {isSearching ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  Loading...
                </>
              ) : mode === 'live_schedule' ? (
                <>
                  <Radio className="w-3.5 h-3.5" />
                  Fetch Live Flights
                </>
              ) : (
                <>
                  <Search className="w-3.5 h-3.5" />
                  Find Fare Ideas
                </>
              )}
            </GlassButton>
          </div>
        </div>
      </GlassCard>

      {/* Error State */}
      {error && (
        <GlassCard className="px-4 py-3 bg-rose-500/15 border-rose-400/40 flex items-start gap-2.5 text-xs text-rose-950 dark:text-rose-100">
          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-300 shrink-0 mt-0.5" />
          <span>{error}</span>
        </GlassCard>
      )}

      {/* Loading Skeleton */}
      {isSearching && (
        <GlassCard className="p-4 space-y-3">
          {[1, 2, 3, 4].map((row) => (
            <div
              key={row}
              className="p-4 rounded-xl bg-white/15 dark:bg-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-2 flex-1">
                <div className="h-4 w-48 bg-white/30 dark:bg-white/15 rounded animate-pulse" />
                <div className="h-3 w-72 max-w-full bg-white/20 dark:bg-white/10 rounded animate-pulse" />
                <div className="h-3 w-96 max-w-full bg-white/20 dark:bg-white/10 rounded animate-pulse" />
              </div>
              <div className="space-y-2 sm:text-right shrink-0">
                <div className="h-5 w-28 bg-white/30 dark:bg-white/15 rounded animate-pulse sm:ml-auto" />
                <div className="h-8 w-36 bg-white/20 dark:bg-white/10 rounded-xl animate-pulse sm:ml-auto" />
              </div>
            </div>
          ))}
        </GlassCard>
      )}

      {/* MODE 1: LIVE AVIATIONSTACK SCHEDULES */}
      {!isSearching && mode === 'live_schedule' && !liveResults && (
        <GlassCard className="px-6 py-10 text-center space-y-3">
          <GlassPanel className="w-12 h-12 text-cyan-700 dark:text-cyan-300 flex items-center justify-center mx-auto">
            <Radio className="w-5 h-5" strokeWidth={1.6} />
          </GlassPanel>
          <h2 className="font-display text-base font-semibold text-slate-950 dark:text-white">
            Real-Time Aviationstack Flight Feed
          </h2>
          <p className="text-xs text-slate-700 dark:text-slate-300 max-w-md mx-auto leading-relaxed">
            Query live international flight numbers, departure/arrival terminals, gates, and scheduled times for{' '}
            <span className="font-semibold text-slate-950 dark:text-white">{origin}</span> →{' '}
            <span className="font-semibold text-slate-950 dark:text-white">
              {constraints.destination}
            </span>
            .
          </p>
          <div className="pt-2">
            <GlassButton
              variant="primary"
              onClick={() => handleSearch('live_schedule')}
            >
              <Radio className="w-3.5 h-3.5" />
              Fetch Live Schedules
            </GlassButton>
          </div>
        </GlassCard>
      )}

      {!isSearching && mode === 'live_schedule' && liveResults && (
        <div className="space-y-5">
          <GlassCard className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-mono tabular-nums text-cyan-800 dark:text-cyan-300">
                Aviationstack Live Feed · {liveResults.departureIata} →{' '}
                {liveResults.arrivalIata} · {liveResults.flights.length} flights
              </div>
              <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                {liveResults.note}
              </p>
            </div>

            <a
              href={buildSkyscannerUrl(
                liveResults.departureIata,
                liveResults.arrivalIata,
                constraints.startDate,
                constraints.endDate
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-cyan-500 to-sky-600 hover:from-cyan-400 hover:to-sky-500 border border-white/30 rounded-xl shadow-[0_6px_20px_rgba(6,182,212,0.3)] hover:shadow-[0_0_24px_rgba(34,211,238,0.45)] transition-all duration-200 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              Book {liveResults.departureIata} → {liveResults.arrivalIata}
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </GlassCard>

          <GlassCard className="overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/25 dark:border-white/15 bg-white/15 dark:bg-white/[0.04] flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                Operating Flights ({liveResults.flights.length})
              </h2>
              <span className="text-xs text-slate-700 dark:text-slate-300 font-mono tabular-nums">
                Updated {new Date(liveResults.searchedAt).toLocaleTimeString()}
              </span>
            </div>

            {liveResults.flights.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-slate-700 dark:text-slate-300">
                No active flights returned right now for this airport pair. Try switching to Fare Ideas or another departure hub.
              </div>
            ) : (
              <div className="max-h-[560px] overflow-y-auto divide-y divide-white/20 dark:divide-white/10">
                {liveResults.flights.map((flight) => (
                  <div
                    key={flight.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-white/25 dark:hover:bg-white/[0.06] transition-colors duration-200"
                  >
                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 text-sm">
                        <span className="font-mono font-semibold text-cyan-800 dark:text-cyan-300">
                          {flight.flightIata}
                        </span>
                        <span aria-hidden="true" className="text-slate-400 dark:text-slate-500">
                          ·
                        </span>
                        <span className="font-semibold text-slate-950 dark:text-white">
                          {flight.airlineName}
                        </span>
                        <span aria-hidden="true" className="text-slate-400 dark:text-slate-500">
                          ·
                        </span>
                        <span
                          className={`text-xs font-medium ${
                            flight.status === 'active' || flight.status === 'landed'
                              ? 'text-emerald-800 dark:text-emerald-300'
                              : flight.status === 'cancelled'
                                ? 'text-rose-800 dark:text-rose-300'
                                : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {formatStatusLabel(flight.status)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-800 dark:text-slate-200 font-mono tabular-nums">
                        <span>
                          {flight.departureIata}{' '}
                          {formatIsoTime(flight.departureScheduled)}
                          {flight.departureTerminal
                            ? ` (T${flight.departureTerminal}` +
                              (flight.departureGate ? ` · G${flight.departureGate})` : ')')
                            : ''}
                        </span>
                        <span aria-hidden="true">→</span>
                        <span>
                          {flight.arrivalIata}{' '}
                          {formatIsoTime(flight.arrivalScheduled)}
                          {flight.arrivalTerminal
                            ? ` (T${flight.arrivalTerminal})`
                            : ''}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{flight.flightDate}</span>
                      </div>

                      <div className="text-xs text-slate-700 dark:text-slate-400">
                        {flight.departureAirport} → {flight.arrivalAirport}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isSafeExternalUrl(flight.bookingUrl) && (
                        <a
                          href={flight.bookingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-gradient-to-r from-cyan-500 to-sky-600 hover:from-cyan-400 hover:to-sky-500 border border-white/30 rounded-xl shadow-[0_4px_14px_rgba(6,182,212,0.28)] transition-all duration-200 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                        >
                          Google Flights
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      <a
                        href={buildSkyscannerUrl(
                          liveResults.departureIata,
                          liveResults.arrivalIata,
                          constraints.startDate,
                          constraints.endDate
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 bg-white/35 dark:bg-white/10 hover:bg-white/55 dark:hover:bg-white/20 border border-white/40 dark:border-white/20 rounded-xl transition-all duration-200 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                      >
                        Skyscanner
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      )}

      {/* MODE 2: FARE IDEAS (INR & GLOBAL) */}
      {!isSearching && mode === 'fare_ideas' && !fareResults && (
        <GlassCard className="px-6 py-10 text-center space-y-3">
          <GlassPanel className="w-12 h-12 text-cyan-700 dark:text-cyan-300 flex items-center justify-center mx-auto">
            <Plane className="w-5 h-5" strokeWidth={1.6} />
          </GlassPanel>
          <h2 className="font-display text-base font-semibold text-slate-950 dark:text-white">
            Ready to compare international fares
          </h2>
          <p className="text-xs text-slate-700 dark:text-slate-300 max-w-md mx-auto leading-relaxed">
            Compare indicative round-trip international fares from{' '}
            <span className="font-semibold text-slate-950 dark:text-white">{origin}</span> to{' '}
            <span className="font-semibold text-slate-950 dark:text-white">
              {constraints.destination}
            </span>{' '}
            in {constraints.currency} & Indian INR (₹), apply them to your spending chart, and book directly.
          </p>
          <div className="pt-2">
            <GlassButton
              variant="primary"
              onClick={() => handleSearch('fare_ideas')}
            >
              <Search className="w-3.5 h-3.5" />
              Find International Fare Ideas
            </GlassButton>
          </div>
        </GlassCard>
      )}

      {!isSearching && mode === 'fare_ideas' && fareResults && (
        <div className="space-y-5">
          {/* Summary + Combined Budget Fit */}
          <GlassCard className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <div className="text-xs text-cyan-800 dark:text-cyan-300 font-mono tabular-nums">
                {fareResults.origin} → {fareResults.destination} ·{' '}
                {fareResults.departDate} to {fareResults.returnDate} ·{' '}
                {fareResults.travelers}{' '}
                {fareResults.travelers === 1 ? 'traveler' : 'travelers'}
              </div>
              <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                {fareResults.summary}
              </p>
            </div>

            {combinedEstimate !== null && (
              <div className="lg:text-right shrink-0 border-t lg:border-t-0 pt-3 lg:pt-0 border-white/25 dark:border-white/15 font-mono tabular-nums">
                <div className="text-xs text-slate-700 dark:text-slate-300 font-sans">
                  Est. Ground Plan + Lowest Flight
                </div>
                <div className="text-lg font-semibold text-slate-950 dark:text-white mt-0.5">
                  {formatCurrency(combinedEstimate, fareResults.currency)}
                </div>
                {fareResults.currency !== 'INR' && (
                  <div className="text-xs text-slate-700 dark:text-slate-300">
                    ≈{' '}
                    {formatCurrency(
                      convertCurrencyAmount(
                        combinedEstimate,
                        fareResults.currency,
                        'INR'
                      ),
                      'INR'
                    )}{' '}
                    total
                  </div>
                )}
              </div>
            )}
          </GlassCard>

          {/* Ticket Ideas Scrollable Glass List */}
          <GlassCard className="overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/25 dark:border-white/15 bg-white/15 dark:bg-white/[0.04] flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                International Ticket Options ({fareResults.flights.length})
              </h2>
              <span className="text-xs text-slate-700 dark:text-slate-300">
                Indicative round-trip fares · verify live availability on booking site
              </span>
            </div>

            <div className="max-h-[560px] overflow-y-auto divide-y divide-white/20 dark:divide-white/10">
              {fareResults.flights.map((flight) => {
                const skyscannerUrl = buildSkyscannerUrl(
                  flight.departureAirport || fareResults.origin,
                  flight.arrivalAirport || fareResults.destination,
                  fareResults.departDate,
                  fareResults.returnDate
                );

                return (
                  <div
                    key={flight.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-5 hover:bg-white/25 dark:hover:bg-white/[0.06] transition-colors duration-200"
                  >
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="font-display text-base font-semibold text-slate-950 dark:text-white">
                        {flight.airline}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-700 dark:text-slate-300 font-mono tabular-nums">
                        <span className="font-medium text-cyan-900 dark:text-cyan-300">
                          {flight.route}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-sans">{flight.stops}</span>
                        <span aria-hidden="true">·</span>
                        <span>{flight.duration}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-sans">{flight.cabin}</span>
                      </div>

                      <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed pt-1">
                        {flight.highlights}
                      </p>

                      <p className="text-xs text-slate-700 dark:text-slate-400 leading-relaxed">
                        Booking tip: {flight.bookingTip}
                      </p>
                    </div>

                    <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-3 shrink-0">
                      <div className="lg:text-right font-mono tabular-nums">
                        <div className="text-lg font-semibold text-slate-950 dark:text-white">
                          {formatCurrency(
                            flight.estimatedFarePerPerson,
                            flight.currency
                          )}
                          <span className="text-xs font-normal text-slate-700 dark:text-slate-300 font-sans">
                            {' '}
                            / person
                          </span>
                        </div>
                        {flight.currency !== 'INR' && (
                          <div className="text-xs text-slate-700 dark:text-slate-300">
                            ≈ {formatCurrency(flight.estimatedFareInrPerPerson, 'INR')}{' '}
                            / person
                          </div>
                        )}
                        {fareResults.travelers > 1 && (
                          <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                            Total ({fareResults.travelers}):{' '}
                            {formatCurrency(
                              flight.estimatedTotalFare,
                              flight.currency
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onApplyFlightCost(flight.estimatedTotalFare);
                            setAppliedFlightId(flight.id);
                          }}
                          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border transition-all duration-200 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                            appliedFlightId === flight.id
                              ? 'bg-emerald-500/20 text-emerald-950 dark:text-emerald-100 border-emerald-400/45'
                              : 'bg-white/35 dark:bg-white/10 text-slate-800 dark:text-slate-100 border-white/40 dark:border-white/20 hover:bg-white/55 dark:hover:bg-white/20'
                          }`}
                        >
                          {appliedFlightId === flight.id && (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          {appliedFlightId === flight.id
                            ? 'Applied to Chart'
                            : 'Use in Chart'}
                        </button>

                        {isSafeExternalUrl(flight.bookingUrl) && (
                          <a
                            href={flight.bookingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-gradient-to-r from-cyan-500 to-sky-600 hover:from-cyan-400 hover:to-sky-500 border border-white/30 rounded-xl shadow-[0_4px_14px_rgba(6,182,212,0.28)] transition-all duration-200 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                          >
                            Google Flights
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}

                        <a
                          href={skyscannerUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 bg-white/35 dark:bg-white/10 hover:bg-white/55 dark:hover:bg-white/20 border border-white/40 dark:border-white/20 rounded-xl transition-all duration-200 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                        >
                          Skyscanner
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </GlassCard>

          {/* Grounded Live Search Sources */}
          {fareResults.sources.length > 0 && (
            <GlassCard className="p-5 space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Live Search References & Booking Sources
              </h3>
              <ul className="space-y-1.5">
                {fareResults.sources
                  .filter((src) => isSafeExternalUrl(src.uri))
                  .map((src) => (
                    <li key={src.uri} className="text-xs">
                      <a
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-cyan-800 dark:text-cyan-300 hover:underline break-all"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span>{src.title}</span>
                      </a>
                    </li>
                  ))}
              </ul>
            </GlassCard>
          )}
        </div>
      )}
    </div>
  );
};
