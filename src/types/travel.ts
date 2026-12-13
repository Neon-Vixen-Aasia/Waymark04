export type ActivityCategory =
  | 'sightseeing'
  | 'dining'
  | 'museum'
  | 'nature'
  | 'transit'
  | 'culture'
  | 'shopping'
  | 'rest';

export type PaceLevel = 'relaxed' | 'balanced' | 'packed';

export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'JPY' | 'CAD' | 'GBP';

export type AiProvider = 'auto' | 'huggingface' | 'gemini';

export interface TripConstraints {
  destination: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  budget: number; // Total trip budget in selected currency
  currency: CurrencyCode;
  travelers: number;
  dayStartTime: string; // HH:MM (24h)
  dayEndTime: string; // HH:MM (24h)
  minTransitMinutes: number;
  pace: PaceLevel;
  enforceDailyCap: boolean;
  dailyBudgetCap: number;
  interests: string[];
  mustInclude: string;
  timezone: string;
  flightCostEstimate: number; // Estimated total round-trip flights for party in active currency
  hotelCostEstimate: number; // Estimated total lodging for stay in active currency
}

export interface Activity {
  id: string;
  title: string;
  category: ActivityCategory;
  neighborhood: string;
  startTime: string; // HH:MM (24h)
  endTime: string; // HH:MM (24h)
  estimatedCost: number; // Total cost for the party in trip currency
  openingHoursStart?: string; // HH:MM optional placeholder opening time
  openingHoursEnd?: string; // HH:MM optional placeholder closing time
  transitNotes?: string;
  notes: string;
}

export interface DayPlan {
  dayNumber: number;
  date: string; // YYYY-MM-DD
  theme: string;
  activities: Activity[];
}

export interface Itinerary {
  id: string;
  title: string;
  destination: string;
  summary: string;
  currency: CurrencyCode;
  generatedAt: string;
  source: 'preset' | 'llm';
  days: DayPlan[];
}

export type ConstraintRuleId =
  | 'total_budget'
  | 'daily_budget_cap'
  | 'time_window'
  | 'no_overlaps'
  | 'transit_buffers'
  | 'opening_hours'
  | 'daily_pace';

export interface ConstraintViolation {
  id: string;
  ruleId: ConstraintRuleId;
  severity: 'error' | 'warning';
  dayNumber?: number;
  activityId?: string;
  secondaryActivityId?: string;
  summary: string;
  detail: string;
}

export interface ConstraintRuleResult {
  ruleId: ConstraintRuleId;
  label: string;
  target: string;
  actual: string;
  status: 'pass' | 'fail' | 'skipped';
  violations: ConstraintViolation[];
}

export interface ConstraintAuditReport {
  rules: ConstraintRuleResult[];
  violations: ConstraintViolation[];
  passedCount: number;
  activeRuleCount: number;
  allPassed: boolean;
  totalSpend: number;
  budgetRemaining: number;
  dailyTotals: Array<{
    dayNumber: number;
    date: string;
    cost: number;
    activeMinutes: number;
    activityCount: number;
  }>;
  activityViolations: Record<string, ConstraintViolation[]>;
}

export interface PlaceholderVenue {
  name: string;
  category: ActivityCategory;
  neighborhood: string;
  typicalCostPerPerson: number; // in USD baseline
  typicalDurationMin: number;
  openingHoursStart: string;
  openingHoursEnd: string;
  notes: string;
}

export interface DestinationPreset {
  id: string;
  name: string;
  country: string;
  timezone: string;
  defaultCurrency: CurrencyCode;
  recommendedDailyBudget: number;
  summary: string;
  placeholderVenues: PlaceholderVenue[];
}

export interface CalendarExportOptions {
  timezone: string;
  includeCosts: boolean;
  includeNotes: boolean;
  includeAlarm: boolean;
  alarmMinutesBefore: number;
}

export type CabinClass = 'economy' | 'premium_economy' | 'business';

export interface FlightIdea {
  id: string;
  airline: string;
  route: string;
  departureAirport: string;
  arrivalAirport: string;
  stops: string;
  duration: string;
  cabin: string;
  estimatedFarePerPerson: number;
  estimatedTotalFare: number;
  estimatedFareInrPerPerson: number;
  currency: CurrencyCode;
  bookingTip: string;
  highlights: string;
  bookingUrl: string;
  bookingProvider: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface FlightSearchResponse {
  origin: string;
  destination: string;
  departDate: string;
  returnDate: string;
  currency: CurrencyCode;
  travelers: number;
  summary: string;
  flights: FlightIdea[];
  sources: GroundingSource[];
  searchedAt: string;
}

export interface LiveFlightRecord {
  id: string;
  flightIata: string;
  airlineName: string;
  status: string;
  flightDate: string;
  departureAirport: string;
  departureIata: string;
  departureTerminal?: string;
  departureGate?: string;
  departureScheduled?: string;
  arrivalAirport: string;
  arrivalIata: string;
  arrivalTerminal?: string;
  arrivalGate?: string;
  arrivalScheduled?: string;
  bookingUrl: string;
}

export interface LiveFlightSearchResponse {
  originInput: string;
  destinationInput: string;
  departureIata: string;
  arrivalIata: string;
  matchType: 'direct' | 'destination_arrivals' | 'origin_departures';
  note: string;
  flights: LiveFlightRecord[];
  searchedAt: string;
}

export type WeatherIconType =
  | 'sun'
  | 'partly_cloudy'
  | 'cloudy'
  | 'rain'
  | 'snow'
  | 'storm'
  | 'fog';

export interface WeatherDayForecast {
  date: string;
  dayLabel: string;
  condition: string;
  icon: WeatherIconType;
  tempHighC: number;
  tempLowC: number;
  precipChance: number;
}

export interface WeatherForecastResponse {
  destination: string;
  resolvedLocation: string;
  currentTempC: number;
  feelsLikeC: number;
  condition: string;
  icon: WeatherIconType;
  humidityPercent: number;
  windKph: number;
  packingTip: string;
  daily: WeatherDayForecast[];
  sources: GroundingSource[];
  dataSource: 'google_search_grounding' | 'open_meteo_live';
  fetchedAt: string;
}
