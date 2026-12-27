/**
 * "Add to calendar" for a confirmed booking (client, 2026-12-28): a Google
 * Calendar link and an .ics file (Apple Calendar, Outlook, Samsung…), with a
 * reminder an hour before. Pure. Times are the arena's (Asia/Karachi, UTC+5,
 * no daylight saving); `startMin` / `endMin` may pass midnight (25:00 = 1 AM next day).
 */
export interface CalendarEvent {
  title: string;
  details: string;
  location: string;
  dateISO: string;
  startMin: number;
  endMin: number;
  /** Stable id (the booking id) so re-adding updates instead of duplicating. */
  uid: string;
}

const KARACHI_OFFSET_MIN = 5 * 60;

/** "20261228T130000Z" for a day-minute on an arena date. */
export function utcStamp(dateISO: string, min: number): string {
  const [y, m, d] = dateISO.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d) + (min - KARACHI_OFFSET_MIN) * 60_000);
  return t.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

export function googleCalendarUrl(e: CalendarEvent): string {
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: e.title,
    dates: `${utcStamp(e.dateISO, e.startMin)}/${utcStamp(e.dateISO, e.endMin)}`,
    details: e.details,
    location: e.location,
  });
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

/** ICS text escaping (RFC 5545). */
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/([,;])/g, "\\$1");

export function icsFile(e: CalendarEvent, now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Smashers Table Tennis Club//Booking//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${e.uid}@smashers`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${utcStamp(e.dateISO, e.startMin)}`,
    `DTEND:${utcStamp(e.dateISO, e.endMin)}`,
    `SUMMARY:${esc(e.title)}`,
    `DESCRIPTION:${esc(e.details)}`,
    `LOCATION:${esc(e.location)}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:Table tennis at Smashers in 1 hour",
    "TRIGGER:-PT1H",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
