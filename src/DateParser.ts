import { TimeZone } from './TimeZone';

const MS_PER_DAY = 86_400_000;
const MAX_TIMESTAMP_MS = 8.64e15;
const COMMON_YEAR_DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const SHORT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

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
const FIXED_RE =
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d{2}):(\d{2}):(\d{2})$/i;
const HTTP_RFC_1123_RE =
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\d\d) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d\d):(\d\d):(\d\d) GMT$/;
const HTTP_RFC_850_RE =
  /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (\d\d)-(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-(\d\d) (\d\d):(\d\d):(\d\d) GMT$/;
const HTTP_ASCII_RE =
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) ( \d|\d\d) (\d\d):(\d\d):(\d\d) (\d{4})$/;

interface TimeOfDay {
  hour: number;
  minute: number;
  second: number;
  millisecond: number;
}

type DateParts =
  | { kind: 'calendar'; year?: number; month?: number; day?: number; weekday?: number }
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
      if (parts !== null) {
        const resolved = DateParser.#toParsedDate(parts, displayZone);
        if (resolved !== null) {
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
    if (ymd !== null) {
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
    if (week !== null) {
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
    if (ordinal !== null) {
      return DateParser.#withTimeAndZone(
        { kind: 'ordinal', year: parseInt(ordinal[1], 10), ordinal: parseInt(ordinal[2], 10) },
        ordinal,
        3,
      );
    }
    const timeOnly = ISO_TIME_ONLY_RE.exec(text);
    return timeOnly === null ? null : DateParser.#withTimeAndZone({ kind: 'calendar' }, timeOnly, 1);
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
    if (ymd !== null) {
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
    return timeOnly === null ? null : DateParser.#withTimeAndZone({ kind: 'calendar' }, timeOnly, 1);
  }

  /**
   * Reads an RFC 2822 date-time string into calendar parts with a fixed-offset zone.
   *
   * @param {string} text - Candidate RFC 2822 string.
   * @returns {ParsedParts | null} Extracted parts, or `null` if unmatched.
   * @private
   */
  static #readRfc2822(text: string): ParsedParts | null {
    const match = RFC_2822_RE.exec(cleanRfc2822(text));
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
    return DateParser.#calendarParts({ weekday, day, month, year, hour, minute, second }, TimeZone.fixed(minutes));
  }

  /**
   * Reads the fixed date format (`EEE, d MMM yyyy HH:mm:ss`) without a zone suffix.
   *
   * @param {string} text - Candidate fixed-format date string.
   * @returns {ParsedParts | null} Extracted parts, or `null` if unmatched.
   * @private
   */
  static #readFixed(text: string): ParsedParts | null {
    const match = FIXED_RE.exec(text);
    if (match === null) {
      return null;
    }
    const [, weekday, day, month, year, hour, minute, second] = match;
    return DateParser.#calendarParts({ weekday, day, month, year, hour, minute, second }, null);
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
    if (dated !== null) {
      const [, weekday, day, month, year, hour, minute, second] = dated;
      return DateParser.#calendarParts({ weekday, day, month, year, hour, minute, second }, TimeZone.fixed(0));
    }
    const ascii = HTTP_ASCII_RE.exec(text);
    if (ascii === null) {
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
   * @returns {ParsedParts} Converted numeric date and time fields paired with `zone`.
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
  ): ParsedParts {
    return {
      date: {
        kind: 'calendar',
        year: expandYear(tokens.year),
        month: monthNumber(tokens.month),
        day: parseOptionalInt(tokens.day),
        weekday: tokens.weekday === undefined ? undefined : weekdayNumber(tokens.weekday),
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
    const zone = DateParser.#writtenZone(match, timeIndex + 4);
    if (zone === undefined) {
      return null;
    }
    return {
      date,
      time: parseTimeOfDay(match[timeIndex], match[timeIndex + 1], match[timeIndex + 2], match[timeIndex + 3]),
      zone,
    };
  }

  /**
   * Extracts a time zone or offset starting at capture group `zoneIndex`.
   *
   * @param {RegExpExecArray} match - Regex execution result containing zone captures.
   * @param {number} zoneIndex - Capture group index of the `Z` marker.
   * @returns {TimeZone | null | undefined} Parsed zone, `null` if omitted, or `undefined` if unrecognized.
   * @private
   */
  static #writtenZone(match: RegExpExecArray, zoneIndex: number): TimeZone | null | undefined {
    const name = match[zoneIndex + 3];
    if (name !== undefined) {
      const zone = TimeZone.iana(name);
      return zone === null ? undefined : zone;
    }
    if (match[zoneIndex] !== undefined) {
      return TimeZone.fixed(0);
    }
    if (match[zoneIndex + 1] !== undefined) {
      const minutes = signedOffset(match[zoneIndex + 1], match[zoneIndex + 2]);
      return TimeZone.fixed(minutes === 0 ? 0 : minutes);
    }
    return null;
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
      dayStart = DateParser.#ordinalStart(date.year, date.ordinal);
    } else {
      dayStart = DateParser.#calendarStart(date, now + initialOffset * 60 * 1000);
    }
    if (dayStart === null || !isValidTimeOfDay(time)) {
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
      const shiftedMs = timestamp + resolved.offset * 60 * 1000;
      if (isoWeekdayAt(shiftedMs) !== date.weekday) {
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
  static #calendarStart(date: Extract<DateParts, { kind: 'calendar' }>, localNowMs: number): number | null {
    const now = new Date(localNowMs);
    const hasYear = date.year !== undefined;
    const year = date.year ?? now.getUTCFullYear();
    const month = date.month ?? (hasYear ? 1 : now.getUTCMonth() + 1);
    const day = date.day ?? (hasYear ? 1 : now.getUTCDate());
    if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
      return null;
    }
    return toLocalTimestamp(year, month - 1, day);
  }

  /**
   * Computes local midnight in milliseconds for an ISO ordinal date.
   *
   * @param {number} year - Full calendar year.
   * @param {number} ordinal - One-based day of year.
   * @returns {number | null} Local midnight in milliseconds, or `null` if out of range.
   * @private
   */
  static #ordinalStart(year: number, ordinal: number): number | null {
    if (ordinal < 1 || ordinal > (isLeapYear(year) ? 366 : 365)) {
      return null;
    }
    return toLocalTimestamp(year, 0, ordinal);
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
    if (weekNumber < 1 || weekNumber > weeksInYear(weekYear) || weekday < 1 || weekday > 7) {
      return null;
    }
    const jan4 = toLocalTimestamp(weekYear, 0, 4);
    const monday = jan4 - ((new Date(jan4).getUTCDay() + 6) % 7) * MS_PER_DAY;
    return monday + ((weekNumber - 1) * 7 + weekday - 1) * MS_PER_DAY;
  }
}

/**
 * Strips parenthesized RFC 2822 comments and normalizes whitespace.
 *
 * @param {string} text - Raw RFC 2822 candidate string.
 * @returns {string} Cleaned string.
 */
function cleanRfc2822(text: string): string {
  return text
    .replace(/\([^()]*\)|[\n\t]/g, ' ')
    .replace(/(\s\s+)/g, ' ')
    .trim();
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
    millisecond: fraction === undefined ? 0 : Math.floor(parseFloat(`0.${fraction}`) * 1000),
  };
}

/**
 * Expands a two-digit year using cutoff 60 (`00`–`60` -> 2000–2060, `61`–`99` -> 1961–1999).
 *
 * @param {string} text - Two-, three-, or four-digit year token.
 * @returns {number} Full year number.
 */
function expandYear(text: string): number {
  const year = parseInt(text, 10);
  if (text.length !== 2 || year > 99) {
    return year;
  }
  return year > 60 ? 1900 + year : 2000 + year;
}

/**
 * Parses an optional base-10 integer token.
 *
 * @param {string | undefined} text - Digit string or `undefined`.
 * @returns {number | undefined} Parsed integer, or `undefined`.
 */
function parseOptionalInt(text: string | undefined): number | undefined {
  return text === undefined ? undefined : parseInt(text, 10);
}

/**
 * Resolves a three-letter English month name (case-insensitive) to a 1-based month number.
 *
 * @param {string} name - Short English month name.
 * @returns {number} One-based month number (1 to 12), or 0 if unmatched.
 */
function monthNumber(name: string): number {
  return SHORT_MONTHS.findIndex((month) => month.toLowerCase() === name.toLowerCase()) + 1;
}

/**
 * Resolves an English weekday name (case-insensitive) to an ISO weekday number (Monday 1 to Sunday 7).
 *
 * @param {string} name - Short or long English weekday name.
 * @returns {number} ISO weekday number (1 to 7), or 0 if unmatched.
 */
function weekdayNumber(name: string): number {
  return SHORT_DAYS.findIndex((day) => day.toLowerCase() === name.slice(0, 3).toLowerCase()) + 1;
}

/**
 * Returns the number of ISO weeks in `year` (52 or 53).
 *
 * @param {number} year - Calendar year.
 * @returns {number} 52 or 53.
 */
function weeksInYear(year: number): number {
  const jan1 = new Date(toLocalTimestamp(year, 0, 1)).getUTCDay();
  return jan1 === 4 || (isLeapYear(year) && jan1 === 3) ? 53 : 52;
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
 * Checks whether `time` is within valid time-of-day bounds (`00:00:00.000` to `24:00:00.000`).
 *
 * @param {TimeOfDay} time - Time-of-day fields to validate.
 * @returns {boolean} True when all fields are in range.
 */
function isValidTimeOfDay(time: TimeOfDay): boolean {
  const { hour, minute, second, millisecond } = time;
  const hourOk = (hour >= 0 && hour <= 23) || (hour === 24 && minute === 0 && second === 0 && millisecond === 0);
  return hourOk && minute >= 0 && minute <= 59 && second >= 0 && second <= 59 && millisecond >= 0 && millisecond <= 999;
}

/**
 * Returns the number of calendar days in one-based `month` of `year`.
 *
 * @param {number} year - Full calendar year.
 * @param {number} month - One-based month (1 to 12).
 * @returns {number} Day count (28, 29, 30, or 31).
 */
function daysInMonth(year: number, month: number): number {
  return month === 2 && isLeapYear(year) ? 29 : COMMON_YEAR_DAYS_IN_MONTH[month - 1];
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

/**
 * Computes the ISO weekday (Monday 1 to Sunday 7) for a local timestamp encoded as UTC milliseconds.
 *
 * @param {number} localMs - Local timestamp in milliseconds.
 * @returns {number} ISO weekday number (1 to 7), or `NaN` if outside the Date range.
 */
function isoWeekdayAt(localMs: number): number {
  return ((new Date(localMs).getUTCDay() + 6) % 7) + 1;
}
