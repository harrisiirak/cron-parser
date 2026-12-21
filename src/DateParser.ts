import { TimeZone } from './TimeZone';

const MS_PER_DAY = 86_400_000;
const MAX_TIMESTAMP_MS = 8.64e15;
const COMMON_YEAR_DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const SHORT_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const SHORT_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

// Accepted RFC 2822 obsolete zone abbreviations in minutes east of UTC (UT is intentionally excluded)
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
const TIME_OF_DAY = /(\d\d)(?::?(\d\d)(?::?(\d\d)(?:[.,](\d{1,30}))?)?)?/.source;
const ISO_ZONE = `(?:${OFFSET}?(?:\\[(${IANA_NAME})\\])?)?`;
const ISO_TIME_ONLY = `${TIME_OF_DAY}${ISO_ZONE}`;
const ISO_TIME = `(?:[Tt]${ISO_TIME_ONLY})?`;
const ISO_YMD = /([+-]\d{6}|\d{4})(?:-?(\d\d)(?:-?(\d\d))?)?/.source;
const ISO_WEEK = /(\d{4})-?W(\d\d)(?:-?(\d))?/.source;
const ISO_ORDINAL = /(\d{4})-?(\d{3})/.source;
const SQL_YMD = /(\d{4})-(\d\d)-(\d\d)/.source;
const SQL_TIME_ONLY = `${TIME_OF_DAY} ?(?:${OFFSET}|(${IANA_NAME}))?`;

const ISO_YMD_RE = new RegExp(`^${ISO_YMD}${ISO_TIME}$`);
const ISO_WEEK_RE = new RegExp(`^${ISO_WEEK}${ISO_TIME}$`);
const ISO_ORDINAL_RE = new RegExp(`^${ISO_ORDINAL}${ISO_TIME}$`);
const ISO_TIME_ONLY_RE = new RegExp(`^${ISO_TIME_ONLY}$`);
const SQL_YMD_RE = new RegExp(`^${SQL_YMD}(?: ${SQL_TIME_ONLY})?$`);
const SQL_TIME_ONLY_RE = new RegExp(`^${SQL_TIME_ONLY}$`);
const RFC_2822_RE =
  /^(?:(Mon|Tue|Wed|Thu|Fri|Sat|Sun),\s)?(\d{1,2})\s(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s(\d{2,4})\s(\d\d):(\d\d)(?::(\d\d))?\s(?:(UT|GMT|[ECMP][SD]T)|([Zz])|(?:([+-]\d\d)(\d\d)))$/;
const FIXED_RE = /^([^,]+), (\d{1,2}) (.+) (\d{4}) (\d{2}):(\d{2}):(\d{2})$/;
const HTTP_RFC_1123_RE =
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\d\d) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d\d):(\d\d):(\d\d) GMT$/;
const HTTP_RFC_850_RE =
  /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (\d\d)-(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-(\d\d) (\d\d):(\d\d):(\d\d) GMT$/;
const HTTP_ASCII_RE =
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) ( \d|\d\d) (\d\d):(\d\d):(\d\d) (\d{4})$/;

interface LocaleNames {
  days: string[];
  months: string[];
}

const ENGLISH_NAMES: LocaleNames = {
  days: SHORT_DAYS,
  months: SHORT_MONTHS,
};

interface TimeOfDay {
  hour: number;
  minute: number;
  second: number;
  millisecond: number;
}

interface CalendarDateParts {
  kind: 'calendar';
  year?: number;
  month?: number;
  day?: number;
  weekday?: number;
}

type DateParts =
  | CalendarDateParts
  | { kind: 'ordinal'; year: number; ordinal: number }
  | { kind: 'week'; weekYear: number; weekNumber: number; weekday: number };

interface ParsedParts {
  date: DateParts;
  time: TimeOfDay;
  zone: TimeZone | null;
}

export interface ParsedDate {
  timestamp: number;
  offset: number;
  zone: TimeZone;
}

/**
 * Parses date strings across ISO 8601, RFC 2822, SQL, fixed (`EEE, d MMM yyyy HH:mm:ss`), and HTTP formats.
 */
export class DateParser {
  static readonly #localeNames = new Map<string, LocaleNames>();

  static readonly #readers: readonly ((text: string) => ParsedParts | null)[] = [
    DateParser.#readIso,
    DateParser.#readRfc2822,
    DateParser.#readSql,
    DateParser.#readFixed,
    DateParser.#readHttp,
  ];

  /**
   * Parses `text` by trying supported date formats in order, falling back to `displayZone`
   * when the string specifies no zone or offset.
   *
   * @param {string} text - Raw date or time string to parse.
   * @param {TimeZone} displayZone - Fallback time zone when the string carries no zone or offset.
   * @returns {ParsedDate | null} UTC timestamp, settled offset, and zone, or `null` if unparseable.
   */
  static parse(text: string, displayZone: TimeZone): ParsedDate | null {
    for (const read of DateParser.#readers) {
      const parts = read(text);
      if (parts) {
        const resolved = DateParser.#toParsedDate(parts, displayZone);
        if (resolved) {
          return resolved;
        }
      }
    }
    return null;
  }

  /**
   * Reads an ISO 8601 calendar, week, ordinal, or time-only string.
   *
   * @param {string} text - Candidate ISO 8601 string.
   * @returns {ParsedParts | null} Extracted parts, or `null` if unmatched.
   * @private
   */
  static #readIso(text: string): ParsedParts | null {
    const ymd = ISO_YMD_RE.exec(text);
    if (ymd) {
      return DateParser.#withTimeAndZone(
        {
          kind: 'calendar',
          year: parseOptionalInt(ymd[1]),
          month: parseOptionalInt(ymd[2]),
          day: parseOptionalInt(ymd[3]),
        },
        ymd,
        4,
      );
    }
    const week = ISO_WEEK_RE.exec(text);
    if (week) {
      const weekYear = parseInt(week[1], 10);
      const weekNumber = parseInt(week[2], 10);
      const weekday = parseOptionalInt(week[3]);
      const date: DateParts =
        weekYear || weekNumber || weekday
          ? { kind: 'week', weekYear, weekNumber, weekday: weekday ?? 1 }
          : { kind: 'calendar' };
      return DateParser.#withTimeAndZone(date, week, 4);
    }
    const ordinal = ISO_ORDINAL_RE.exec(text);
    if (ordinal) {
      return DateParser.#withTimeAndZone(
        { kind: 'ordinal', year: parseInt(ordinal[1], 10), ordinal: parseInt(ordinal[2], 10) },
        ordinal,
        3,
      );
    }
    const timeOnly = ISO_TIME_ONLY_RE.exec(text);
    return timeOnly ? DateParser.#withTimeAndZone({ kind: 'calendar' }, timeOnly, 1) : null;
  }

  /**
   * Reads an SQL date-time or time-only string with an optional offset or zone identifier.
   *
   * @param {string} text - Candidate SQL string.
   * @returns {ParsedParts | null} Extracted parts, or `null` if unmatched.
   * @private
   */
  static #readSql(text: string): ParsedParts | null {
    const ymd = SQL_YMD_RE.exec(text);
    if (ymd) {
      return DateParser.#withTimeAndZone(
        {
          kind: 'calendar',
          year: parseOptionalInt(ymd[1]),
          month: parseOptionalInt(ymd[2]),
          day: parseOptionalInt(ymd[3]),
        },
        ymd,
        4,
      );
    }
    const timeOnly = SQL_TIME_ONLY_RE.exec(text);
    return timeOnly ? DateParser.#withTimeAndZone({ kind: 'calendar' }, timeOnly, 1) : null;
  }

  /**
   * Reads an RFC 2822 date-time string into calendar parts with a fixed-offset zone.
   *
   * @param {string} text - Candidate RFC 2822 string.
   * @returns {ParsedParts | null} Extracted parts, or `null` if unmatched.
   * @private
   */
  static #readRfc2822(text: string): ParsedParts | null {
    const cleaned = text
      .replace(/\([^()]*\)|[\n\t]/g, ' ')
      .replace(/(\s\s+)/g, ' ')
      .trim();
    const match = RFC_2822_RE.exec(cleaned);
    if (!match) {
      return null;
    }
    const [, weekday, day, month, year, hour, minute, second, obsolete, zulu, offsetHour, offsetMinute] = match;
    let minutes: number | undefined;
    if (obsolete) {
      minutes = OBSOLETE_OFFSETS[obsolete];
    } else if (zulu) {
      minutes = 0;
    } else {
      minutes = signedOffset(offsetHour, offsetMinute);
    }
    if (minutes === undefined) {
      return null;
    }
    return DateParser.#calendarParts({ weekday, day, month, year, hour, minute, second }, TimeZone.fixed(minutes));
  }

  /**
   * Reads the fixed date format (`EEE, d MMM yyyy HH:mm:ss`) without a zone suffix,
   * accepting English names and falling back to the host locale's short weekday and month names.
   *
   * @param {string} text - Candidate fixed-format date string.
   * @returns {ParsedParts | null} Extracted parts, or `null` if unmatched.
   * @private
   */
  static #readFixed(text: string): ParsedParts | null {
    const match = FIXED_RE.exec(text);
    if (!match) {
      return null;
    }
    const [, weekday, day, month, year, hour, minute, second] = match;
    const tokens = { weekday, day, month, year, hour, minute, second };
    const english = DateParser.#calendarParts(tokens, null);
    if (english.date.weekday && english.date.month) {
      return english;
    }
    const localized = DateParser.#calendarParts(tokens, null, DateParser.#getLocaleNames());
    return localized.date.weekday && localized.date.month ? localized : null;
  }

  /**
   * Returns cached lowercased short weekday (Mon–Sun) and month (Jan–Dec) names for the host locale.
   *
   * @returns {LocaleNames} Host locale weekday and month lookup tables.
   * @private
   */
  static #getLocaleNames(): LocaleNames {
    const locale = new Intl.DateTimeFormat().resolvedOptions().locale;
    let names = DateParser.#localeNames.get(locale);
    if (!names) {
      const weekdayFormatter = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
      const monthFormatter = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
      const days: string[] = [];
      for (let day = 1; day <= 7; day++) {
        // 2024-01-01..07 is Monday..Sunday
        days.push(weekdayFormatter.format(Date.UTC(2024, 0, day)).toLowerCase());
      }
      const months: string[] = [];
      for (let month = 0; month < 12; month++) {
        months.push(monthFormatter.format(Date.UTC(2024, month, 1)).toLowerCase());
      }
      names = { days, months };
      DateParser.#localeNames.set(locale, names);
    }
    return names;
  }

  /**
   * Reads an HTTP date string (RFC 1123, RFC 850, or asctime) in fixed UTC.
   *
   * @param {string} text - Candidate HTTP date string.
   * @returns {ParsedParts | null} Extracted parts, or `null` if unmatched.
   * @private
   */
  static #readHttp(text: string): ParsedParts | null {
    const dated = HTTP_RFC_1123_RE.exec(text) ?? HTTP_RFC_850_RE.exec(text);
    if (dated) {
      const [, weekday, day, month, year, hour, minute, second] = dated;
      return DateParser.#calendarParts(
        { weekday: weekday.slice(0, 3), day, month, year, hour, minute, second },
        TimeZone.fixed(0),
      );
    }
    const ascii = HTTP_ASCII_RE.exec(text);
    if (!ascii) {
      return null;
    }
    const [, weekday, month, day, hour, minute, second, year] = ascii;
    return DateParser.#calendarParts({ weekday, day, month, year, hour, minute, second }, TimeZone.fixed(0));
  }

  /**
   * Builds calendar `ParsedParts` from raw regex capture groups.
   *
   * @param {object} tokens - Raw capture groups for calendar date and time tokens.
   * @param {TimeZone | null} zone - Parsed zone, or `null` to fall back to the display zone.
   * @param {LocaleNames} [names] - Lowercased weekday and month name tables to match against.
   * @returns {{ date: CalendarDateParts; time: TimeOfDay; zone: TimeZone | null }} Converted calendar parts.
   * @private
   */
  static #calendarParts(
    tokens: {
      weekday?: string;
      day: string;
      month: string;
      year: string;
      hour: string;
      minute: string;
      second?: string;
    },
    zone: TimeZone | null,
    names: LocaleNames = ENGLISH_NAMES,
  ): { date: CalendarDateParts; time: TimeOfDay; zone: TimeZone | null } {
    const rawYear = parseInt(tokens.year, 10);
    const year = tokens.year.length === 2 ? (rawYear > 60 ? 1900 + rawYear : 2000 + rawYear) : rawYear;
    return {
      date: {
        kind: 'calendar',
        year,
        month: names.months.indexOf(tokens.month.toLowerCase()) + 1,
        day: parseOptionalInt(tokens.day),
        weekday: tokens.weekday ? names.days.indexOf(tokens.weekday.toLowerCase()) + 1 : undefined,
      },
      time: parseTimeOfDay(tokens.hour, tokens.minute, tokens.second),
      zone,
    };
  }

  /**
   * Attaches time-of-day and zone captures starting at `timeIndex` onto `date`.
   *
   * @param {DateParts} date - Extracted date fields.
   * @param {RegExpExecArray} match - Regex execution result containing time and zone captures.
   * @param {number} timeIndex - Capture group index of the hour token.
   * @returns {ParsedParts | null} Complete parts, or `null` if a written zone identifier is unrecognized.
   * @private
   */
  static #withTimeAndZone(date: DateParts, match: RegExpExecArray, timeIndex: number): ParsedParts | null {
    const zoneIndex = timeIndex + 4;
    let zone: TimeZone | null = null;
    if (match[zoneIndex + 3]) {
      zone = TimeZone.iana(match[zoneIndex + 3]);
      if (!zone) {
        return null;
      }
    } else if (match[zoneIndex]) {
      zone = TimeZone.fixed(0);
    } else if (match[zoneIndex + 1]) {
      const minutes = signedOffset(match[zoneIndex + 1], match[zoneIndex + 2]);
      zone = TimeZone.fixed(minutes === 0 ? 0 : minutes);
    }
    return {
      date,
      time: parseTimeOfDay(match[timeIndex], match[timeIndex + 1], match[timeIndex + 2], match[timeIndex + 3]),
      zone,
    };
  }

  /**
   * Validates `parts` and resolves them to a UTC timestamp, settled offset, and zone.
   *
   * @param {ParsedParts} parts - Intermediate date, time, and zone fields.
   * @param {TimeZone} displayZone - Fallback time zone when `parts.zone` is `null`.
   * @returns {ParsedDate | null} Resolved date, or `null` if invalid or out of Date range.
   * @private
   */
  static #toParsedDate(parts: ParsedParts, displayZone: TimeZone): ParsedDate | null {
    const { date, time, zone: written } = parts;
    const zone = written ?? displayZone;
    const now = Date.now();
    const initialOffset = zone.offset(now);

    let dayStart: number | null;
    if (date.kind === 'week') {
      dayStart = DateParser.#weekStart(date.weekYear, date.weekNumber, date.weekday);
    } else if (date.kind === 'ordinal') {
      dayStart =
        date.ordinal >= 1 && date.ordinal <= (isLeapYear(date.year) ? 366 : 365)
          ? toLocalTimestamp(date.year, 0, date.ordinal)
          : null;
    } else {
      dayStart = DateParser.#calendarStart(date, now + initialOffset * 60 * 1000);
    }

    const timeMs = ((time.hour * 60 + time.minute) * 60 + time.second) * 1000 + time.millisecond;
    if (dayStart === null || time.minute > 59 || time.second > 59 || timeMs > MS_PER_DAY) {
      return null;
    }

    const day = new Date(dayStart);
    const localMs = toLocalTimestamp(
      day.getUTCFullYear(),
      day.getUTCMonth(),
      day.getUTCDate(),
      time.hour,
      time.minute,
      time.second,
      time.millisecond,
    );
    const resolved = zone.resolveLocalTime(localMs, initialOffset);
    const { timestamp } = resolved;
    if (!(Math.abs(timestamp) <= MAX_TIMESTAMP_MS)) {
      return null;
    }
    if (date.kind === 'calendar' && date.year !== undefined && date.weekday) {
      const isoWeekday = ((new Date(timestamp + resolved.offset * 60 * 1000).getUTCDay() + 6) % 7) + 1;
      if (isoWeekday !== date.weekday) {
        return null;
      }
    }
    return { timestamp, offset: resolved.offset, zone };
  }

  /**
   * Computes local midnight in milliseconds for a calendar date, defaulting missing fields to today or day 1.
   *
   * @param {Extract<DateParts, { kind: 'calendar' }>} date - Calendar date fields.
   * @param {number} localNowMs - Current UTC timestamp shifted by the zone offset.
   * @returns {number | null} Local midnight in milliseconds, or `null` if month or day is out of range.
   * @private
   */
  static #calendarStart(date: CalendarDateParts, localNowMs: number): number | null {
    const now = new Date(localNowMs);
    const hasYear = date.year !== undefined;
    const year = date.year ?? now.getUTCFullYear();
    const month = date.month ?? (hasYear ? 1 : now.getUTCMonth() + 1);
    const day = date.day ?? (hasYear ? 1 : now.getUTCDate());
    if (
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > (month === 2 && isLeapYear(year) ? 29 : COMMON_YEAR_DAYS_IN_MONTH[month - 1])
    ) {
      return null;
    }
    return toLocalTimestamp(year, month - 1, day);
  }

  /**
   * Computes local midnight in milliseconds for an ISO week date.
   *
   * @param {number} weekYear - ISO week-numbering year.
   * @param {number} weekNumber - ISO week number (1 to 52 or 53).
   * @param {number} weekday - ISO weekday (1 for Monday through 7 for Sunday).
   * @returns {number | null} Local midnight in milliseconds, or `null` if out of range.
   * @private
   */
  static #weekStart(weekYear: number, weekNumber: number, weekday: number): number | null {
    const jan1Day = new Date(toLocalTimestamp(weekYear, 0, 1)).getUTCDay();
    const maxWeeks = jan1Day === 4 || (isLeapYear(weekYear) && jan1Day === 3) ? 53 : 52;
    if (weekNumber < 1 || weekNumber > maxWeeks || weekday < 1 || weekday > 7) {
      return null;
    }
    const jan4 = toLocalTimestamp(weekYear, 0, 4);
    const monday = jan4 - ((new Date(jan4).getUTCDay() + 6) % 7) * MS_PER_DAY;
    return monday + ((weekNumber - 1) * 7 + weekday - 1) * MS_PER_DAY;
  }
}

/**
 * Converts signed offset hour and optional minute tokens into minutes east of UTC.
 *
 * @param {string} hourText - Signed two-digit hour token.
 * @param {string | undefined} minuteText - Optional two-digit minute token.
 * @returns {number} Signed offset in minutes east of UTC (may be `-0`).
 */
function signedOffset(hourText: string, minuteText: string | undefined): number {
  const hours = parseInt(hourText, 10);
  const minutes = parseInt(minuteText ?? '', 10) || 0;
  const signedMinutes = hours < 0 || Object.is(hours, -0) ? -minutes : minutes;
  return hours * 60 + signedMinutes;
}

/**
 * Converts optional time tokens into an unvalidated `TimeOfDay`.
 *
 * @param {string} [hour] - Hour token.
 * @param {string} [minute] - Minute token.
 * @param {string} [second] - Second token.
 * @param {string} [fraction] - Fractional-second digits without leading decimal point.
 * @returns {TimeOfDay} Unvalidated numeric time-of-day fields.
 */
function parseTimeOfDay(hour?: string, minute?: string, second?: string, fraction?: string): TimeOfDay {
  return {
    hour: parseOptionalInt(hour) ?? 0,
    minute: parseOptionalInt(minute) ?? 0,
    second: parseOptionalInt(second) ?? 0,
    millisecond: fraction ? parseInt(fraction.slice(0, 3).padEnd(3, '0'), 10) : 0,
  };
}

/**
 * Parses an optional base-10 integer token.
 *
 * @param {string | undefined} text - Digit string or `undefined`.
 * @returns {number | undefined} Parsed integer, or `undefined`.
 */
function parseOptionalInt(text: string | undefined): number | undefined {
  return text ? parseInt(text, 10) : undefined;
}

/**
 * Converts local date and time fields to UTC-encoded milliseconds, preserving years 0 to 99.
 *
 * @param {number} year - Full year.
 * @param {number} month0 - Zero-based month (0 to 11).
 * @param {number} day - Day of month.
 * @param {number} [hour=0] - Hour of day.
 * @param {number} [minute=0] - Minute of hour.
 * @param {number} [second=0] - Second of minute.
 * @param {number} [millisecond=0] - Millisecond of second.
 * @returns {number} Local timestamp in milliseconds, or `NaN` if outside the Date range.
 */
function toLocalTimestamp(
  year: number,
  month0: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  millisecond = 0,
): number {
  const ms = Date.UTC(year, month0, day, hour, minute, second, millisecond);
  if (year >= 0 && year < 100) {
    return new Date(ms).setUTCFullYear(year, month0, day);
  }
  return ms;
}

/**
 * Checks whether `year` is a Gregorian leap year.
 *
 * @param {number} year - Full calendar year.
 * @returns {boolean} True when `year` is a leap year.
 */
function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}
