import { TimeZone } from '../TimeZone';

const MS_PER_DAY = 86_400_000;
/** The largest instant a Date can hold, on either side of the epoch. */
const MAX_INSTANT_MS = 8.64e15;

const COMMON_YEAR_DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const SHORT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Minutes east of UTC for the zone names RFC 2822 allows. UT has no offset, so it is rejected. */
const OBSOLETE_OFFSETS: Partial<Record<string, number>> = {
  GMT: 0,
  EDT: -240,
  EST: -300,
  CDT: -300,
  CST: -360,
  MDT: -360,
  MST: -420,
  PDT: -420,
  PST: -480,
};

const IANA_NAME = /[A-Za-z_+-]{1,256}(?::?\/[A-Za-z0-9_+-]{1,256}(?:\/[A-Za-z0-9_+-]{1,256})?)?/.source;
const OFFSET = /(?:([Zz])|([+-]\d\d)(?::?(\d\d))?)/.source;
const CLOCK = /(\d\d)(?::?(\d\d)(?::?(\d\d)(?:[.,](\d{1,30}))?)?)?/.source;
const ISO_ZONE = `(?:${OFFSET}?(?:\\[(${IANA_NAME})\\])?)?`;
const ISO_CLOCK = `${CLOCK}${ISO_ZONE}`;
const ISO_TIME = `(?:[Tt]${ISO_CLOCK})?`;
const ISO_YMD = /([+-]\d{6}|\d{4})(?:-?(\d\d)(?:-?(\d\d))?)?/.source;
const ISO_WEEK = /(\d{4})-?W(\d\d)(?:-?(\d))?/.source;
const ISO_ORDINAL = /(\d{4})-?(\d{3})/.source;
const SQL_YMD = /(\d{4})-(\d\d)-(\d\d)/.source;
const SQL_CLOCK = `${CLOCK} ?(?:${OFFSET}|(${IANA_NAME}))?`;

const ISO_YMD_RE = new RegExp(`^${ISO_YMD}${ISO_TIME}$`);
const ISO_WEEK_RE = new RegExp(`^${ISO_WEEK}${ISO_TIME}$`);
const ISO_ORDINAL_RE = new RegExp(`^${ISO_ORDINAL}${ISO_TIME}$`);
const ISO_CLOCK_RE = new RegExp(`^${ISO_CLOCK}$`);
const SQL_YMD_RE = new RegExp(`^${SQL_YMD}(?: ${SQL_CLOCK})?$`);
const SQL_CLOCK_RE = new RegExp(`^${SQL_CLOCK}$`);

const RFC_2822_RE =
  /^(?:(Mon|Tue|Wed|Thu|Fri|Sat|Sun),\s)?(\d{1,2})\s(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s(\d{2,4})\s(\d\d):(\d\d)(?::(\d\d))?\s(?:(UT|GMT|[ECMP][SD]T)|([Zz])|(?:([+-]\d\d)(\d\d)))$/;
const FIXED_RE =
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d{2}):(\d{2}):(\d{2})$/i;
const HTTP_RFC_1123_RE =
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\d\d) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d\d):(\d\d):(\d\d) GMT$/;
const HTTP_RFC_850_RE =
  /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (\d\d)-(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-(\d\d) (\d\d):(\d\d):(\d\d) GMT$/;
const HTTP_ASCII_RE =
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) ( \d|\d\d) (\d\d):(\d\d):(\d\d) (\d{4})$/;

interface Clock {
  hour: number;
  minute: number;
  second: number;
  millisecond: number;
}

type DateParts =
  | { kind: 'calendar'; year?: number; month?: number; day?: number; weekday?: number }
  | { kind: 'ordinal'; year: number; ordinal: number }
  | { kind: 'week'; weekYear: number; weekNumber: number; weekday: number };

/** What one format read from a string, before the instant is worked out. */
interface Reading {
  date: DateParts;
  clock: Clock;
  /** The zone the string names or implies, or null when the display zone applies. */
  zone: TimeZone | null;
}

/** A parsed date: its instant, the offset the baseline kept with it, and the zone the string was read in. */
export interface ParsedDate {
  instant: number;
  offset: number;
  zone: TimeZone;
}

/**
 * The instant a date string stands for, with the offset and zone it was resolved in, or null when none of the
 * five formats accepts it. displayZone is the zone the caller will show the date in; it is the interpretation
 * zone when the string names no zone or offset and the format implies none.
 */
export function parseZonedDate(text: string, displayZone: TimeZone): ParsedDate | null {
  for (const read of [readIso, readRfc2822, readSql, readFixed, readHttp]) {
    const reading = read(text);
    if (reading !== null) {
      const resolved = resolve(reading, displayZone);
      if (resolved !== null) {
        return resolved;
      }
    }
  }
  return null;
}

function readIso(text: string): Reading | null {
  const ymd = ISO_YMD_RE.exec(text);
  if (ymd !== null) {
    return withClock({ kind: 'calendar', year: int(ymd[1]), month: int(ymd[2]), day: int(ymd[3]) }, ymd, 4);
  }
  const week = ISO_WEEK_RE.exec(text);
  if (week !== null) {
    const weekYear = parseInt(week[1], 10);
    const weekNumber = parseInt(week[2], 10);
    const weekday = int(week[3]);
    // A week date needs a non-zero week or weekday; otherwise the string reads as a calendar date with no fields.
    const date: DateParts =
      weekYear || weekNumber || weekday
        ? { kind: 'week', weekYear, weekNumber, weekday: weekday ?? 1 }
        : { kind: 'calendar' };
    return withClock(date, week, 4);
  }
  const ordinal = ISO_ORDINAL_RE.exec(text);
  if (ordinal !== null) {
    return withClock(
      { kind: 'ordinal', year: parseInt(ordinal[1], 10), ordinal: parseInt(ordinal[2], 10) },
      ordinal,
      3,
    );
  }
  const clock = ISO_CLOCK_RE.exec(text);
  return clock === null ? null : withClock({ kind: 'calendar' }, clock, 1);
}

function readSql(text: string): Reading | null {
  const ymd = SQL_YMD_RE.exec(text);
  if (ymd !== null) {
    return withClock({ kind: 'calendar', year: int(ymd[1]), month: int(ymd[2]), day: int(ymd[3]) }, ymd, 4);
  }
  const clock = SQL_CLOCK_RE.exec(text);
  return clock === null ? null : withClock({ kind: 'calendar' }, clock, 1);
}

function readRfc2822(text: string): Reading | null {
  const match = RFC_2822_RE.exec(preprocessRfc2822(text));
  if (match === null) {
    return null;
  }
  const [, weekday, day, month, year, hour, minute, second, obsolete, zulu, offsetHour, offsetMinute] = match;
  let minutes: number | undefined;
  if (obsolete !== undefined) {
    minutes = OBSOLETE_OFFSETS[obsolete];
  } else if (zulu !== undefined) {
    minutes = 0;
  } else {
    minutes = signedOffset(offsetHour, offsetMinute);
  }
  if (minutes === undefined) {
    return null;
  }
  return calendarReading({ weekday, day, month, year, hour, minute, second }, TimeZone.fixed(minutes));
}

function readFixed(text: string): Reading | null {
  const match = FIXED_RE.exec(text);
  if (match === null) {
    return null;
  }
  const [, weekday, day, month, year, hour, minute, second] = match;
  return calendarReading({ weekday, day, month, year, hour, minute, second }, null);
}

function readHttp(text: string): Reading | null {
  const dated = HTTP_RFC_1123_RE.exec(text) ?? HTTP_RFC_850_RE.exec(text);
  if (dated !== null) {
    const [, weekday, day, month, year, hour, minute, second] = dated;
    return calendarReading({ weekday, day, month, year, hour, minute, second }, TimeZone.fixed(0));
  }
  const ascii = HTTP_ASCII_RE.exec(text);
  if (ascii === null) {
    return null;
  }
  const [, weekday, month, day, hour, minute, second, year] = ascii;
  return calendarReading({ weekday, day, month, year, hour, minute, second }, TimeZone.fixed(0));
}

/** Collapses comments, folding and repeated whitespace, as RFC 2822 allows. */
function preprocessRfc2822(text: string): string {
  return text
    .replace(/\([^()]*\)|[\n\t]/g, ' ')
    .replace(/(\s\s+)/g, ' ')
    .trim();
}

function calendarReading(
  parts: { weekday?: string; day: string; month: string; year: string; hour: string; minute: string; second?: string },
  zone: TimeZone | null,
): Reading {
  return {
    date: {
      kind: 'calendar',
      year: fullYear(parts.year),
      month: monthOf(parts.month),
      day: int(parts.day),
      weekday: parts.weekday === undefined ? undefined : weekdayOf(parts.weekday),
    },
    clock: clockOf(parts.hour, parts.minute, parts.second),
    zone,
  };
}

/**
 * Reads the clock from the groups at `at`: hour, minute, second and fraction. The zone groups follow
 * them, so the zone starts at `at + 4`.
 */
function withClock(date: DateParts, match: RegExpExecArray, at: number): Reading | null {
  const zone = writtenZone(match, at + 4);
  if (zone === undefined) {
    return null;
  }
  return {
    date,
    clock: clockOf(match[at], match[at + 1], match[at + 2], match[at + 3]),
    zone,
  };
}

/**
 * The zone a match writes out: a name in brackets or after the clock, else an offset.
 * Undefined when the written name is not a zone Intl accepts.
 * The groups from `z` are the Z marker, then the offset's hour and minute, then the name at `z + 3`.
 */
function writtenZone(match: RegExpExecArray, z: number): TimeZone | null | undefined {
  const name = match[z + 3];
  if (name !== undefined) {
    const zone = TimeZone.iana(name);
    return zone === null ? undefined : zone;
  }
  if (match[z] !== undefined) {
    return TimeZone.fixed(0);
  }
  if (match[z + 1] !== undefined) {
    // A zero offset written with a sign is the UTC zone, so it reads as +0 whatever the sign, as the baseline did.
    const minutes = signedOffset(match[z + 1], match[z + 2]);
    return TimeZone.fixed(minutes === 0 ? 0 : minutes);
  }
  return null;
}

/** Minutes east of UTC from an offset's hours and minutes; a leading minus applies to the minutes too. */
function signedOffset(hourText: string, minuteText: string | undefined): number {
  const hours = parseInt(hourText, 10);
  const minutes = parseInt(minuteText ?? '', 10) || 0;
  const signedMinutes = hours < 0 || Object.is(hours, -0) ? -minutes : minutes;
  return hours * 60 + signedMinutes;
}

function clockOf(hour?: string, minute?: string, second?: string, fraction?: string): Clock {
  return {
    hour: int(hour) ?? 0,
    minute: int(minute) ?? 0,
    second: int(second) ?? 0,
    millisecond: fraction === undefined ? 0 : Math.floor(parseFloat(`0.${fraction}`) * 1000),
  };
}

/** Two-digit years use a cutoff of 60: 00 to 60 are 2000 to 2060, 61 to 99 are 1961 to 1999. */
function fullYear(text: string): number {
  const year = parseInt(text, 10);
  if (text.length !== 2 || year > 99) {
    return year;
  }
  return year > 60 ? 1900 + year : 2000 + year;
}

function int(text: string | undefined): number | undefined {
  return text === undefined ? undefined : parseInt(text, 10);
}

function monthOf(name: string): number {
  return SHORT_MONTHS.findIndex((month) => month.toLowerCase() === name.toLowerCase()) + 1;
}

/** ISO weekday number, Monday 1 to Sunday 7, from a short or long English day name. */
function weekdayOf(name: string): number {
  return SHORT_DAYS.findIndex((day) => day.toLowerCase() === name.slice(0, 3).toLowerCase()) + 1;
}

/** Resolves a reading to an instant, or null when a field is out of range or the weekday disagrees. */
function resolve(reading: Reading, displayZone: TimeZone): ParsedDate | null {
  const { date, clock, zone: written } = reading;
  const zone = written ?? displayZone;
  const now = Date.now();
  const guess = zone.offset(now);

  let dayStart: number | null;
  if (date.kind === 'week') {
    dayStart = weekStart(date.weekYear, date.weekNumber, date.weekday);
  } else if (date.kind === 'ordinal') {
    dayStart = ordinalStart(date.year, date.ordinal);
  } else {
    dayStart = calendarStart(date, now + guess * 60 * 1000);
  }
  if (dayStart === null || !clockIsValid(clock)) {
    return null;
  }

  // Read the date back and add the clock inside the year 0 to 99 correction, as the baseline does.
  const day = new Date(dayStart);
  const local = localMs(
    day.getUTCFullYear(),
    day.getUTCMonth(),
    day.getUTCDate(),
    clock.hour,
    clock.minute,
    clock.second,
    clock.millisecond,
  );
  const fixed = zone.fixOffset(local, guess);
  const { instant } = fixed;
  if (!(Math.abs(instant) <= MAX_INSTANT_MS)) {
    return null;
  }
  if (date.kind === 'calendar' && date.year !== undefined && date.weekday) {
    // The wall clock of the offset the parse settled on, the one the baseline stored and checked against.
    const wall = instant + fixed.offset * 60 * 1000;
    if (weekdayAt(wall) !== date.weekday) {
      return null;
    }
  }
  return { instant, offset: fixed.offset, zone };
}

/**
 * Local midnight of a calendar date. A missing year, month or day comes from the current wall clock:
 * `wallMs` is the current time shifted by the zone's offset, so its UTC fields are the zone's wall clock.
 */
function calendarStart(date: Extract<DateParts, { kind: 'calendar' }>, wallMs: number): number | null {
  const now = new Date(wallMs);
  const dated = date.year !== undefined;
  const year = date.year ?? now.getUTCFullYear();
  const month = date.month ?? (dated ? 1 : now.getUTCMonth() + 1);
  const day = date.day ?? (dated ? 1 : now.getUTCDate());
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    return null;
  }
  return localMs(year, month - 1, day);
}

function ordinalStart(year: number, ordinal: number): number | null {
  if (ordinal < 1 || ordinal > (isLeapYear(year) ? 366 : 365)) {
    return null;
  }
  return localMs(year, 0, ordinal);
}

function weekStart(weekYear: number, weekNumber: number, weekday: number): number | null {
  if (weekNumber < 1 || weekNumber > weeksInYear(weekYear) || weekday < 1 || weekday > 7) {
    return null;
  }
  const jan4 = localMs(weekYear, 0, 4);
  const monday = jan4 - ((new Date(jan4).getUTCDay() + 6) % 7) * MS_PER_DAY;
  return monday + ((weekNumber - 1) * 7 + weekday - 1) * MS_PER_DAY;
}

/** A year has 53 ISO weeks when 1 January is a Thursday, or a Wednesday in a leap year. */
function weeksInYear(year: number): number {
  const jan1 = new Date(localMs(year, 0, 1)).getUTCDay();
  return jan1 === 4 || (isLeapYear(year) && jan1 === 3) ? 53 : 52;
}

/** Wall-clock fields as local milliseconds, with Date.UTC's 1900 mapping undone for years 0 to 99. */
function localMs(year: number, month0: number, day: number, hour = 0, minute = 0, second = 0, millisecond = 0): number {
  const ms = Date.UTC(year, month0, day, hour, minute, second, millisecond);
  if (year >= 0 && year < 100) {
    return new Date(ms).setUTCFullYear(year, month0, day);
  }
  return ms;
}

function clockIsValid(clock: Clock): boolean {
  const { hour, minute, second, millisecond } = clock;
  const hourOk = (hour >= 0 && hour <= 23) || (hour === 24 && minute === 0 && second === 0 && millisecond === 0);
  return hourOk && minute >= 0 && minute <= 59 && second >= 0 && second <= 59 && millisecond >= 0 && millisecond <= 999;
}

function daysInMonth(year: number, month: number): number {
  return month === 2 && isLeapYear(year) ? 29 : COMMON_YEAR_DAYS_IN_MONTH[month - 1];
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** ISO weekday of a wall-clock instant, Monday 1 to Sunday 7. */
function weekdayAt(wallMs: number): number {
  return ((new Date(wallMs).getUTCDay() + 6) % 7) + 1;
}
