import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  ExternalLink,
  RefreshCw,
  Sun,
} from 'lucide-react';
import {
  WeatherDayForecast,
  WeatherForecastResponse,
  WeatherIconType,
} from '../types/travel';
import { parseApiJson } from '../lib/http';
import { GlassButton, GlassCard, GlassPanel } from './glass/GlassPrimitives';

interface WeatherForecastWidgetProps {
  destination: string;
  startDate: string;
  endDate: string;
}

const COUNTRY_TO_CITY_FALLBACK: Record<string, string> = {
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
  thailand: 'Bangkok, Thailand',
  vietnam: 'Hanoi, Vietnam',
  indonesia: 'Denpasar, Indonesia',
  malaysia: 'Kuala Lumpur, Malaysia',
  singapore: 'Singapore',
  'south korea': 'Seoul, South Korea',
  australia: 'Sydney, Australia',
  'new zealand': 'Auckland, New Zealand',
  uae: 'Dubai, United Arab Emirates',
  egypt: 'Cairo, Egypt',
  morocco: 'Marrakech, Morocco',
  'south africa': 'Cape Town, South Africa',
  'sri lanka': 'Colombo, Sri Lanka',
  nepal: 'Kathmandu, Nepal',
  maldives: 'Male, Maldives',
};

function mapWmoCodeClient(code: number): {
  condition: string;
  icon: WeatherIconType;
} {
  if (code === 0) return { condition: 'Clear Sky', icon: 'sun' };
  if (code === 1 || code === 2) return { condition: 'Partly Cloudy', icon: 'partly_cloudy' };
  if (code === 3) return { condition: 'Overcast', icon: 'cloudy' };
  if (code === 45 || code === 48) return { condition: 'Foggy', icon: 'fog' };
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return {
      condition: code >= 63 || code >= 81 ? 'Rain Showers' : 'Light Rain',
      icon: 'rain',
    };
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

function buildPackingTip(tempC: number, maxRainChance: number, hasSnow: boolean): string {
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

/**
 * Direct keyless Open-Meteo browser fallback so live weather continues working
 * smoothly even if the backend API route is unreachable or temporarily degraded.
 */
async function fetchOpenMeteoClientFallback(
  destination: string,
  signal?: AbortSignal
): Promise<WeatherForecastResponse> {
  const cleaned = destination.replace(/\([^)]*\)/g, '').trim();
  const normalized = COUNTRY_TO_CITY_FALLBACK[cleaned.toLowerCase()] || cleaned;
  const segments = normalized
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const cityName = segments[0] || normalized;
  const countryHint = segments[1]?.toLowerCase() || '';

  const geoParams = new URLSearchParams({
    name: cityName,
    count: '5',
    language: 'en',
    format: 'json',
  });

  const geoRes = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?${geoParams.toString()}`,
    { signal }
  );
  if (!geoRes.ok) {
    throw new Error('Could not resolve destination coordinates for live weather.');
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
    throw new Error(`No weather station found for "${cleaned}".`);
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
    { signal }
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

  const currentMapped = mapWmoCodeClient(data.current?.weather_code ?? 1);
  const currentTempC = Math.round(data.current?.temperature_2m ?? 15);
  const feelsLikeC = Math.round(data.current?.apparent_temperature ?? currentTempC);

  const times = data.daily?.time ?? [];
  const daily: WeatherDayForecast[] = times.slice(0, 5).map((dateStr, idx) => {
    const mapped = mapWmoCodeClient(data.daily?.weather_code?.[idx] ?? 1);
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
    destination: cleaned,
    resolvedLocation,
    currentTempC,
    feelsLikeC,
    condition: currentMapped.condition,
    icon: currentMapped.icon,
    humidityPercent: Math.round(data.current?.relative_humidity_2m ?? 50),
    windKph: Math.round(data.current?.wind_speed_10m ?? 10),
    packingTip: buildPackingTip(currentTempC, maxRain, hasSnow),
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

function toDisplayTemp(tempC: number, unit: 'C' | 'F'): string {
  const value = unit === 'F' ? Math.round((tempC * 9) / 5 + 32) : Math.round(tempC);
  return `${value}°`;
}

function isSafeExternalUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const WeatherIcon: React.FC<{ icon: WeatherIconType; className?: string }> = ({
  icon,
  className = 'w-4 h-4',
}) => {
  switch (icon) {
    case 'sun':
      return (
        <Sun
          className={`${className} text-amber-600 dark:text-amber-300`}
          strokeWidth={1.5}
        />
      );
    case 'partly_cloudy':
      return (
        <CloudSun
          className={`${className} text-amber-600 dark:text-amber-300`}
          strokeWidth={1.5}
        />
      );
    case 'cloudy':
      return (
        <Cloud
          className={`${className} text-slate-600 dark:text-slate-300`}
          strokeWidth={1.5}
        />
      );
    case 'rain':
      return (
        <CloudRain
          className={`${className} text-cyan-700 dark:text-cyan-300`}
          strokeWidth={1.5}
        />
      );
    case 'snow':
      return (
        <CloudSnow
          className={`${className} text-sky-600 dark:text-sky-200`}
          strokeWidth={1.5}
        />
      );
    case 'storm':
      return (
        <CloudLightning
          className={`${className} text-violet-700 dark:text-violet-300`}
          strokeWidth={1.5}
        />
      );
    case 'fog':
      return (
        <CloudFog
          className={`${className} text-slate-600 dark:text-slate-300`}
          strokeWidth={1.5}
        />
      );
    default:
      return (
        <CloudSun
          className={`${className} text-amber-600 dark:text-amber-300`}
          strokeWidth={1.5}
        />
      );
  }
};

export const WeatherForecastWidget: React.FC<WeatherForecastWidgetProps> = ({
  destination,
  startDate,
  endDate,
}) => {
  const [unit, setUnit] = useState<'C' | 'F'>('C');
  const [forecast, setForecast] = useState<WeatherForecastResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastDestinationRef = useRef<string>(destination.trim().toLowerCase());

  const loadWeather = useCallback(
    async (signal?: AbortSignal) => {
      const cleanDest = destination.trim();
      if (!cleanDest) return;

      const normalizedDest = cleanDest.toLowerCase();
      if (lastDestinationRef.current !== normalizedDest) {
        lastDestinationRef.current = normalizedDest;
        setForecast(null);
      }

      setIsLoading(true);
      setError(null);

      try {
        const res = await fetch('/api/weather/forecast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            destination: cleanDest,
            startDate,
            endDate,
          }),
          signal,
        });

        const payload = await parseApiJson<WeatherForecastResponse>(
          res,
          'Could not fetch live weather forecast.'
        );

        if (!res.ok || !payload.daily) {
          throw new Error(payload.error || 'Could not fetch live weather forecast.');
        }

        setForecast(payload);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;

        // Fall back to direct live Open-Meteo meteorological data so weather stays functional
        try {
          const directForecast = await fetchOpenMeteoClientFallback(cleanDest, signal);
          if (!signal?.aborted) {
            setForecast(directForecast);
            setError(null);
          }
        } catch (fallbackErr) {
          if (fallbackErr instanceof DOMException && fallbackErr.name === 'AbortError') {
            return;
          }
          setError(
            fallbackErr instanceof Error
              ? fallbackErr.message
              : err instanceof Error
                ? err.message
                : 'Unable to load destination weather.'
          );
        }
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [destination, startDate, endDate]
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void loadWeather(controller.signal);
    }, 450);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [loadWeather]);

  return (
    <GlassCard
      aria-label="Destination weather forecast"
      className="overflow-hidden"
    >
      {/* Top Bar */}
      <div className="px-5 py-3 border-b border-white/25 dark:border-white/15 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
          <span className="font-display font-semibold text-slate-950 dark:text-white">
            Destination Weather
          </span>
          <span aria-hidden="true" className="text-slate-400 dark:text-slate-500">
            ·
          </span>
          <span className="text-slate-700 dark:text-slate-200">
            {forecast?.resolvedLocation || destination}
          </span>
          {forecast && (
            <>
              <span aria-hidden="true" className="text-slate-400 dark:text-slate-500">
                ·
              </span>
              <span className="text-slate-600 dark:text-slate-400">
                {forecast.dataSource === 'google_search_grounding'
                  ? 'Google Search Grounded'
                  : 'Live Forecast'}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-0.5 p-0.5 rounded-xl bg-white/25 dark:bg-slate-950/40 border border-white/30 dark:border-white/15">
            <button
              type="button"
              onClick={() => setUnit('C')}
              className={`px-2 py-0.5 text-[11px] font-mono font-medium rounded-lg transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                unit === 'C'
                  ? 'bg-gradient-to-r from-cyan-500 to-sky-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              °C
            </button>
            <button
              type="button"
              onClick={() => setUnit('F')}
              className={`px-2 py-0.5 text-[11px] font-mono font-medium rounded-lg transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                unit === 'F'
                  ? 'bg-gradient-to-r from-cyan-500 to-sky-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              °F
            </button>
          </div>

          <GlassButton
            variant="secondary"
            size="sm"
            onClick={() => void loadWeather()}
            disabled={isLoading}
            aria-label="Refresh weather forecast"
            className="py-1 px-2.5"
          >
            <RefreshCw className={`w-3 h-3 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </GlassButton>
        </div>
      </div>

      {/* Loading Skeleton */}
      {isLoading && !forecast && (
        <div className="p-5 grid grid-cols-1 xl:grid-cols-12 gap-5 items-center">
          <div className="xl:col-span-4 flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-white/30 dark:bg-white/10 animate-pulse shrink-0" />
            <div className="space-y-2 flex-1">
              <div className="h-7 w-24 bg-white/35 dark:bg-white/15 rounded-lg animate-pulse" />
              <div className="h-3 w-44 bg-white/25 dark:bg-white/10 rounded-lg animate-pulse" />
            </div>
          </div>
          <div className="xl:col-span-8 grid grid-cols-5 gap-2.5">
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="space-y-1.5 p-2.5 rounded-xl bg-white/15 dark:bg-white/5"
              >
                <div className="h-3 w-14 bg-white/25 dark:bg-white/10 rounded animate-pulse" />
                <div className="h-4 w-10 bg-white/35 dark:bg-white/15 rounded animate-pulse" />
                <div className="h-3 w-12 bg-white/25 dark:bg-white/10 rounded animate-pulse" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Error State */}
      {!isLoading && error && (
        <div className="px-5 py-3.5 bg-rose-500/10 border-b border-rose-400/25 flex items-center justify-between gap-3 text-xs text-rose-900 dark:text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span>{error}</span>
          </div>
          <GlassButton
            variant="secondary"
            size="sm"
            onClick={() => void loadWeather()}
          >
            Retry
          </GlassButton>
        </div>
      )}

      {/* Populated Forecast */}
      {forecast && (
        <div>
          <div className="p-5 grid grid-cols-1 xl:grid-cols-12 gap-5 items-center">
            {/* Current Conditions with Large Temperature Reading & Thin-Stroke Icon */}
            <div className="xl:col-span-4 flex items-center gap-4">
              <GlassPanel className="w-14 h-14 flex items-center justify-center shrink-0">
                <WeatherIcon icon={forecast.icon} className="w-7 h-7" />
              </GlassPanel>

              <div className="min-w-0">
                <div className="flex items-baseline gap-2.5">
                  <span className="font-display text-3xl sm:text-4xl font-semibold font-mono tabular-nums text-slate-950 dark:text-white leading-none">
                    {toDisplayTemp(forecast.currentTempC, unit)}
                    {unit}
                  </span>
                  <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                    {forecast.condition}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-700 dark:text-slate-300 font-mono tabular-nums mt-1.5">
                  <span>Feels {toDisplayTemp(forecast.feelsLikeC, unit)}</span>
                  <span aria-hidden="true">·</span>
                  <span>Humidity {forecast.humidityPercent}%</span>
                  <span aria-hidden="true">·</span>
                  <span>Wind {forecast.windKph} km/h</span>
                </div>
              </div>
            </div>

            {/* 5-Day Translucent Forecast Chips */}
            <div className="xl:col-span-8 grid grid-cols-2 sm:grid-cols-5 gap-2">
              {forecast.daily.map((day) => (
                <GlassPanel
                  key={day.date}
                  className="px-3 py-2.5 flex sm:flex-col items-center sm:items-start justify-between gap-1.5 hover:bg-white/35 dark:hover:bg-white/10"
                >
                  <div className="text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                    {day.dayLabel}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <WeatherIcon icon={day.icon} className="w-4 h-4 shrink-0" />
                    <span className="text-xs font-mono tabular-nums font-semibold text-slate-950 dark:text-white">
                      {toDisplayTemp(day.tempHighC, unit)}
                      <span className="font-normal text-slate-600 dark:text-slate-400">
                        /{toDisplayTemp(day.tempLowC, unit)}
                      </span>
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-700 dark:text-slate-300 font-mono tabular-nums whitespace-nowrap">
                    Rain {day.precipChance}%
                  </div>
                </GlassPanel>
              ))}
            </div>
          </div>

          {/* Packing Tip & Grounded Sources */}
          <div className="px-5 py-2.5 bg-white/15 dark:bg-slate-950/25 border-t border-white/25 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <p className="text-slate-800 dark:text-slate-200 leading-relaxed">
              <span className="font-semibold text-slate-950 dark:text-white">
                Packing note:
              </span>{' '}
              {forecast.packingTip}
            </p>

            {forecast.sources.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 shrink-0">
                {forecast.sources
                  .filter((src) => isSafeExternalUrl(src.uri))
                  .slice(0, 2)
                  .map((src) => (
                    <a
                      key={src.uri}
                      href={src.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-cyan-800 dark:text-cyan-300 hover:underline whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded"
                    >
                      <span className="truncate max-w-[160px]">{src.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}
    </GlassCard>
  );
};
