import { CalendarExportOptions, Itinerary } from '../types/travel';
import { formatCurrency, sortActivitiesChronologically } from './constraints';

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

// RFC 5545 line folding at 75 octets
function foldIcsLine(line: string): string {
  if (line.length <= 73) return line;
  const chunks: string[] = [];
  let remaining = line;
  chunks.push(remaining.slice(0, 73));
  remaining = remaining.slice(73);
  while (remaining.length > 0) {
    chunks.push(' ' + remaining.slice(0, 72));
    remaining = remaining.slice(72);
  }
  return chunks.join('\r\n');
}

function formatIcsDateTime(dateStr: string, timeStr: string): string {
  const cleanDate = dateStr.replace(/-/g, '');
  const [hh = '09', mm = '00'] = timeStr.split(':');
  return `${cleanDate}T${hh.padStart(2, '0')}${mm.padStart(2, '0')}00`;
}

function formatUtcStamp(date: Date): string {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mi = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}${mm}${dd}T${hh}${mi}${ss}Z`;
}

export function generateIcsCalendar(
  itinerary: Itinerary,
  options: CalendarExportOptions
): string {
  const nowStamp = formatUtcStamp(new Date());
  const isUtc = options.timezone === 'UTC';
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Waymark//Travel Plan Builder//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(itinerary.title)}`,
    `X-WR-TIMEZONE:${escapeIcsText(options.timezone)}`,
  ];

  for (const day of itinerary.days) {
    const sorted = sortActivitiesChronologically(day.activities);
    for (const activity of sorted) {
      const dtStart = formatIcsDateTime(day.date, activity.startTime);
      const dtEnd = formatIcsDateTime(day.date, activity.endTime);

      const descParts: string[] = [];
      if (options.includeNotes && activity.notes) {
        descParts.push(activity.notes);
      }
      if (options.includeCosts) {
        descParts.push(
          `Estimated Cost: ${formatCurrency(activity.estimatedCost, itinerary.currency)}`
        );
      }
      if (activity.openingHoursStart && activity.openingHoursEnd) {
        descParts.push(
          `Placeholder Venue Hours: ${activity.openingHoursStart}–${activity.openingHoursEnd}`
        );
      }
      if (activity.transitNotes) {
        descParts.push(`Transit: ${activity.transitNotes}`);
      }
      descParts.push(`Day ${day.dayNumber}: ${day.theme}`);

      lines.push('BEGIN:VEVENT');
      lines.push(`UID:${activity.id}-${day.date}@waymark.local`);
      lines.push(`DTSTAMP:${nowStamp}`);
      if (isUtc) {
        lines.push(`DTSTART:${dtStart}Z`);
        lines.push(`DTEND:${dtEnd}Z`);
      } else {
        lines.push(`DTSTART;TZID=${options.timezone}:${dtStart}`);
        lines.push(`DTEND;TZID=${options.timezone}:${dtEnd}`);
      }
      lines.push(`SUMMARY:${escapeIcsText(activity.title)}`);
      lines.push(
        `LOCATION:${escapeIcsText(`${activity.neighborhood}, ${itinerary.destination}`)}`
      );
      lines.push(`CATEGORIES:${escapeIcsText(activity.category.toUpperCase())}`);
      if (descParts.length > 0) {
        lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`);
      }
      if (options.includeAlarm && options.alarmMinutesBefore > 0) {
        lines.push('BEGIN:VALARM');
        lines.push('ACTION:DISPLAY');
        lines.push(`TRIGGER:-PT${options.alarmMinutesBefore}M`);
        lines.push(`DESCRIPTION:${escapeIcsText(`Upcoming: ${activity.title}`)}`);
        lines.push('END:VALARM');
      }
      lines.push('END:VEVENT');
    }
  }

  lines.push('END:VCALENDAR');
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}

export function generateCsvSchedule(itinerary: Itinerary): string {
  const headers = [
    'Day',
    'Date',
    'Start Time',
    'End Time',
    'Activity',
    'Category',
    'Neighborhood',
    `Cost (${itinerary.currency})`,
    'Opening Hours',
    'Notes',
  ];

  const escapeCsv = (val: string | number) => {
    const s = String(val);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const rows: string[] = [headers.map(escapeCsv).join(',')];

  for (const day of itinerary.days) {
    for (const act of sortActivitiesChronologically(day.activities)) {
      rows.push(
        [
          day.dayNumber,
          day.date,
          act.startTime,
          act.endTime,
          act.title,
          act.category,
          act.neighborhood,
          act.estimatedCost,
          act.openingHoursStart && act.openingHoursEnd
            ? `${act.openingHoursStart}-${act.openingHoursEnd}`
            : '',
          act.notes,
        ]
          .map(escapeCsv)
          .join(',')
      );
    }
  }

  return rows.join('\n');
}

export function triggerFileDownload(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
