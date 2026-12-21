import { TimeZone } from './TimeZone';

/** Milliseconds in one 24-hour day. */
const MS_PER_DAY = 86_400_000;

/** Largest timestamp in milliseconds since 1970-01-01T00:00:00Z supported by Date, on either side of zero. */
const MAX_TIMESTAMP_MS = 8.64e15;

/** Days in each calendar month of a common (non-leap) year, indexed 0 for January through 11 for December. */
const COMMON_YEAR_DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Short English weekday names ordered Monday (index 0) through Sunday (index 6). */
const SHORT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Short English month names ordered January (index 0) through December (index 11). */
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Minutes east of UTC for accepted RFC 2822 obsolete zone abbreviations. `UT` is not accepted. */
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

/** Pattern source for a time zone identifier with up to three slash-separated segments (first segment has no digits; passed to `TimeZone.iana`). */
const IANA_NAME = /[A-Za-z_+-]{1,256}(?::?\/[A-Za-z0-9_+-]{1,256}(?:\/[A-Za-z0-9_+-]{1,256})?)?/.source;

/** Pattern source for a UTC offset (`Z`, `z`, `±HH`, `±HHMM`, or `±HH:MM`) producing three capture groups. */
const OFFSET = /(?:([Zz])|([+-]\d\d)(?::?(\d\d))?)/.source;

/** Pattern source for a time of day (`HH`, optional `MM`, `SS`, and fractional digits) producing four capture groups. */
const TIME_OF_DAY = /(\d\d)(?::?(\d\d)(?::?(\d\d)(?:[.,](\d{1,30}))?)?)?/.source;

/** Pattern source for an optional ISO offset and/or bracketed zone identifier producing four capture groups. */
const ISO_ZONE = `(?:${OFFSET}?(?:\\[(${IANA_NAME})\\])?)?`;

/** Pattern source for an ISO time of day followed by an optional ISO zone. */
const ISO_TIME_ONLY = `${TIME_OF_DAY}${ISO_ZONE}`;

/** Pattern source for an optional `T`/`t`-prefixed ISO time and zone section. */
const ISO_TIME = `(?:[Tt]${ISO_TIME_ONLY})?`;

/** Pattern source for an ISO calendar date (`YYYY` or `±YYYYYY`, optional month and day). */
const ISO_YMD = /([+-]\d{6}|\d{4})(?:-?(\d\d)(?:-?(\d\d))?)?/.source;

/** Pattern source for an ISO week date (`YYYY-Www` with optional weekday). */
const ISO_WEEK = /(\d{4})-?W(\d\d)(?:-?(\d))?/.source;

/** Pattern source for an ISO ordinal date (`YYYY-DDD`). */
const ISO_ORDINAL = /(\d{4})-?(\d{3})/.source;

/** Pattern source for an SQL calendar date (`YYYY-MM-DD`). */
const SQL_YMD = /(\d{4})-(\d\d)-(\d\d)/.source;

/** Pattern source for an SQL time of day followed by an optional offset or trailing zone identifier. */
const SQL_TIME_ONLY = `${TIME_OF_DAY} ?(?:${OFFSET}|(${IANA_NAME}))?`;

/** Anchored ISO 8601 calendar date and optional time pattern. */
const ISO_YMD_RE = new RegExp(`^${ISO_YMD}${ISO_TIME}$`);

/** Anchored ISO 8601 week date and optional time pattern. */
const ISO_WEEK_RE = new RegExp(`^${ISO_WEEK}${ISO_TIME}$`);

/** Anchored ISO 8601 ordinal date and optional time pattern. */
const ISO_ORDINAL_RE = new RegExp(`^${ISO_ORDINAL}${ISO_TIME}$`);

/** Anchored ISO 8601 time-only pattern. */
const ISO_TIME_ONLY_RE = new RegExp(`^${ISO_TIME_ONLY}$`);

/** Anchored SQL date and optional time pattern. */
const SQL_YMD_RE = new RegExp(`^${SQL_YMD}(?: ${SQL_TIME_ONLY})?$`);

/** Anchored SQL time-only pattern. */
const SQL_TIME_ONLY_RE = new RegExp(`^${SQL_TIME_ONLY}$`);

/** Anchored RFC 2822 date-time pattern accepting two-, three-, or four-digit years (applied after comment and whitespace cleanup). */
const RFC_2822_RE =
  /^(?:(Mon|Tue|Wed|Thu|Fri|Sat|Sun),\s)?(\d{1,2})\s(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s(\d{2,4})\s(\d\d):(\d\d)(?::(\d\d))?\s(?:(UT|GMT|[ECMP][SD]T)|([Zz])|(?:([+-]\d\d)(\d\d)))$/;

/** Anchored case-insensitive fixed-format date-time pattern, for example `Sun, 10 Mar 2024 12:00:00`. */
const FIXED_RE =
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d{2}):(\d{2}):(\d{2})$/i;

/** Anchored HTTP RFC 1123 date-time pattern in GMT. */
const HTTP_RFC_1123_RE =
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\d\d) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d\d):(\d\d):(\d\d) GMT$/;

/** Anchored HTTP RFC 850 date-time pattern in GMT with a two-digit year. */
const HTTP_RFC_850_RE =
  /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (\d\d)-(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-(\d\d) (\d\d):(\d\d):(\d\d) GMT$/;

/** Anchored HTTP asctime date-time pattern (no zone suffix; interpreted in fixed UTC), for example `Tue Mar  5 12:00:00 2024`. */
const HTTP_ASCII_RE =
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) ( \d|\d\d) (\d\d):(\d\d):(\d\d) (\d{4})$/;

/**
 * Unvalidated local time-of-day components extracted from a date string.
 */
interface TimeOfDay {
  /** Hour of day (valid range 0 to 23, or 24 when minute, second and millisecond are all 0). */
  hour: number;
  /** Minute of hour (valid range 0 to 59). */
  minute: number;
  /** Second of minute (valid range 0 to 59). */
  second: number;
  /** Millisecond of second (valid range 0 to 999; may be 1000 before validation when long fractional digits round up). */
  millisecond: number;
}

/**
 * Date fields extracted from one format before computing local midnight in milliseconds.
 */
type DateParts =
  | { kind: 'calendar'; year?: number; month?: number; day?: number; weekday?: number }
  | { kind: 'ordinal'; year: number; ordinal: number }
  | { kind: 'week'; weekYear: number; weekNumber: number; weekday: number };

/**
 * Intermediate fields extracted by a single format reader before validation and time-zone conversion.
 */
interface ParsedParts {
  /** Parsed calendar, ordinal, or ISO week date fields. */
  date: DateParts;
  /** Parsed local time-of-day fields. */
  time: TimeOfDay;
  /** Time zone written in or implied by the format, or `null` when the caller's display zone applies. */
  zone: TimeZone | null;
}

/**
 * A parsed date string converted to a UTC timestamp, the settled offset in minutes, and the time zone used.
 */
export interface ParsedDate {
  /** UTC timestamp in milliseconds since 1970-01-01T00:00:00Z within `[-8.64e15, 8.64e15]`; may be fractional. */
  timestamp: number;
  /** Offset in minutes east of UTC settled on during conversion; may differ from `zone.offset(timestamp)` across an offset change. */
  offset: number;
  /** Time zone the string was interpreted in (either written/implied by the string or the caller's display zone). */
  zone: TimeZone;
}

/**
 * Static parser for date strings across five formats tried in strict order:
 * ISO 8601, RFC 2822, SQL, fixed (for example `Sun, 10 Mar 2024 12:00:00`), and HTTP (RFC 1123, RFC 850, asctime).
 */
export class DateParser {
  /**
   * Format readers in order: ISO 8601, RFC 2822, SQL, fixed, and HTTP.
   * Each reader calls class-qualified static methods so it can be called without a `this` receiver.
   */
  static readonly #readers: readonly ((text: string) => ParsedParts | null)[] = [
    DateParser.#readIso,
    DateParser.#readRfc2822,
    DateParser.#readSql,
    DateParser.#readFixed,
    DateParser.#readHttp,
  ];

  /**
   * Parses `text` by trying ISO 8601, RFC 2822, SQL, fixed, and HTTP formats in order. When a format matches
   * syntactically but fails date, time, or range validation, parsing continues to later formats. `displayZone`
   * is used as the interpretation zone when the string names no zone or offset and the format implies none.
   * The returned `offset` is the value `TimeZone.prototype.resolveLocalTime` settled on.
   *
   * @param {string} text - Raw date or time string to parse.
   * @param {TimeZone} displayZone - Fallback time zone when the string carries no zone or offset.
   * @returns {ParsedDate | null} UTC timestamp, settled offset and zone, or `null` if no format accepts `text`.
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
   * Reads an ISO 8601 calendar, week, ordinal, or time-only string. For week dates, a string whose week year,
   * week number and weekday are all zero or omitted (such as `0000-W00`) falls back to an empty calendar date
   * that defaults to today in the interpretation zone.
   *
   * @param {string} text - Candidate ISO 8601 string.
   * @returns {ParsedParts | null} Extracted parts, or `null` if `text` does not match or names an unrecognized zone.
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
   * Reads an SQL date-time or time-only string with an optional offset or trailing time zone identifier.
   *
   * @param {string} text - Candidate SQL string.
   * @returns {ParsedParts | null} Extracted parts, or `null` if `text` does not match or names an unrecognized zone.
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
   * Reads an RFC 2822 date-time string after removing comments and collapsing whitespace. Always returns a
   * fixed-offset zone (keeping `-0` for `-0000`); `UT` is not accepted.
   *
   * @param {string} text - Candidate RFC 2822 string.
   * @returns {ParsedParts | null} Extracted parts with a fixed zone, or `null` if `text` does not match or uses `UT`.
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
   * Reads the case-insensitive fixed date format (for example `Sun, 10 Mar 2024 12:00:00`) without a zone
   * suffix, leaving `zone` as `null` so the caller's display zone applies.
   *
   * @param {string} text - Candidate fixed-format date string.
   * @returns {ParsedParts | null} Extracted parts with `zone: null`, or `null` if `text` does not match.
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
   * Reads an HTTP date string in RFC 1123, RFC 850, or asctime form, always interpreted in fixed UTC (`+0`).
   *
   * @param {string} text - Candidate HTTP date string.
   * @returns {ParsedParts | null} Extracted parts with fixed `+0` zone, or `null` if `text` does not match.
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
   * Builds calendar `ParsedParts` from raw regex capture groups extracted by RFC 2822, fixed, or HTTP patterns.
   *
   * @param {object} tokens - Raw capture groups for calendar date and time tokens.
   * @param {TimeZone | null} zone - Time zone for the format, or `null` for display zone fallback.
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
   * Attaches time-of-day and zone fields from regex captures onto `date`. Expects four time capture groups
   * starting at `timeIndex` (`timeIndex`: hour, `timeIndex + 1`: minute, `timeIndex + 2`: second,
   * `timeIndex + 3`: fraction) followed immediately by the four zone capture groups at `timeIndex + 4`.
   *
   * @param {DateParts} date - Date fields already extracted from the match.
   * @param {RegExpExecArray} match - Regex execution result containing time and zone capture groups.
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
   * Extracts a time zone written in an ISO or SQL match starting at capture group `zoneIndex`: `zoneIndex` is
   * the `Z`/`z` marker, `zoneIndex + 1` is the signed offset hour, `zoneIndex + 2` is the optional offset
   * minute, and `zoneIndex + 3` is the zone identifier resolved through `TimeZone.iana`. A named zone takes
   * precedence over an offset; a signed zero offset reads as `+0`.
   *
   * @param {RegExpExecArray} match - Regex execution result containing zone capture groups.
   * @param {number} zoneIndex - Capture group index of the `Z` marker.
   * @returns {TimeZone | null | undefined} The parsed zone, `null` if none was written, or `undefined` if a written zone identifier is unrecognized.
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
   * Validates `parts` and converts them to a `ParsedDate` in `parts.zone ?? displayZone`. Uses the zone's
   * offset at `Date.now()` as the initial offset estimate, builds the local timestamp with the year 0 to 99
   * correction, settles the UTC timestamp and offset via `TimeZone.prototype.resolveLocalTime`, checks the
   * timestamp lies within `[-8.64e15, 8.64e15]`, and verifies any explicit calendar weekday against the local
   * date produced by the settled offset.
   *
   * @param {ParsedParts} parts - Intermediate date, time, and zone fields to validate and convert.
   * @param {TimeZone} displayZone - Fallback time zone when `parts.zone` is `null`.
   * @returns {ParsedDate | null} UTC timestamp, settled offset and zone, or `null` if invalid or out of range.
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
   * Computes local midnight in milliseconds for a calendar date. Missing year, month, or day fields default to
   * today's local date when no year is given, or to month 1 / day 1 when a year is given. When the computed
   * local midnight falls outside the supported `Date` range `[-8.64e15, 8.64e15]` (for example `+275760-09-14`
   * or `-271821-04-19`) or is not finite, `toLocalTimestamp` returns `NaN`, which `#toParsedDate` treats as a
   * rejected string (`null`).
   *
   * @param {Extract<DateParts, { kind: 'calendar' }>} date - Calendar date fields.
   * @param {number} localNowMs - Current UTC timestamp shifted by the zone offset so its UTC fields match the zone's current local date.
   * @returns {number | null} Local midnight in milliseconds, `NaN` when the computed local midnight is outside the `Date` range or not finite, or `null` if month or day is out of range.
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
   * Computes local midnight in milliseconds for an ISO ordinal date (`year` and 1-based day of year).
   *
   * @param {number} year - Full calendar year.
   * @param {number} ordinal - One-based day of year (1 to 365, or 366 in a leap year).
   * @returns {number | null} Local midnight in milliseconds, or `null` if `ordinal` is out of range for `year`.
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
   * @param {number} weekNumber - ISO week number (1 to 52, or 53 in a 53-week year).
   * @param {number} weekday - ISO weekday (1 for Monday through 7 for Sunday).
   * @returns {number | null} Local midnight in milliseconds, or `null` if `weekNumber` or `weekday` is out of range.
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
 * Strips parenthesized RFC 2822 comments, replaces newlines and tabs with spaces, collapses repeated whitespace,
 * and trims surrounding whitespace.
 *
 * @param {string} text - Raw RFC 2822 candidate string.
 * @returns {string} Cleaned string ready for `RFC_2822_RE`.
 */
function cleanRfc2822(text: string): string {
  return text
    .replace(/\([^()]*\)|[\n\t]/g, ' ')
    .replace(/(\s\s+)/g, ' ')
    .trim();
}

/**
 * Converts signed offset hour and optional minute tokens into minutes east of UTC. A leading minus sign (even
 * on `-00`) negates the minutes too; minute values above 59 are accepted as written.
 *
 * @param {string} hourText - Signed two-digit hour token (e.g. `'+02'`, `'-05'`, `'-00'`).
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
 * Converts optional string time tokens into an unvalidated `TimeOfDay`, defaulting omitted fields to 0 and
 * computing milliseconds as `Math.floor(parseFloat('0.' + fraction) * 1000)`. When a long run of trailing nines
 * (for example `9999999999999999999`) rounds up to `1` in floating-point parsing before the floor, `millisecond`
 * is `1000`, which `isValidTimeOfDay` then rejects so `DateParser.parse` returns `null`.
 *
 * @param {string} [hour] - Hour token.
 * @param {string} [minute] - Minute token.
 * @param {string} [second] - Second token.
 * @param {string} [fraction] - Fractional-second digit string without leading decimal point.
 * @returns {TimeOfDay} Unvalidated numeric time-of-day fields (millisecond may be `1000`).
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
 * Expands a two-digit year using cutoff 60 (`00` to `60` -> 2000 to 2060, `61` to `99` -> 1961 to 1999) and
 * returns three- or four-digit year strings unchanged as base-10 integers.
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
 * @returns {number | undefined} Parsed integer, or `undefined` when `text` is `undefined`.
 */
function parseOptionalInt(text: string | undefined): number | undefined {
  return text === undefined ? undefined : parseInt(text, 10);
}

/**
 * Resolves a three-letter English month name (case-insensitive) to a one-based month number (1 to 12).
 *
 * @param {string} name - Short English month name.
 * @returns {number} One-based month number (1 to 12), or 0 if not found.
 */
function monthNumber(name: string): number {
  return SHORT_MONTHS.findIndex((month) => month.toLowerCase() === name.toLowerCase()) + 1;
}

/**
 * Resolves a short or long English weekday name (case-insensitive) to an ISO weekday number (Monday 1 to Sunday 7).
 *
 * @param {string} name - Short or long English weekday name.
 * @returns {number} ISO weekday number (1 to 7), or 0 if not found.
 */
function weekdayNumber(name: string): number {
  return SHORT_DAYS.findIndex((day) => day.toLowerCase() === name.slice(0, 3).toLowerCase()) + 1;
}

/**
 * Returns the number of ISO weeks in `year`: 53 when 1 January is a Thursday, or a Wednesday in a leap year,
 * otherwise 52 (also returns 52 if `year` is outside the `Date` range).
 *
 * @param {number} year - Calendar year within the `Date` range.
 * @returns {number} Either 52 or 53.
 */
function weeksInYear(year: number): number {
  const jan1 = new Date(toLocalTimestamp(year, 0, 1)).getUTCDay();
  return jan1 === 4 || (isLeapYear(year) && jan1 === 3) ? 53 : 52;
}

/**
 * Converts local date and time fields to milliseconds encoded as UTC. For years 0 through 99, applies
 * `new Date(ms).setUTCFullYear(year, month0, day)` to the `Date.UTC` result to undo `Date.UTC`'s 1900 mapping
 * (so `day` carries across months and years, while a time rollover such as `hour = 24` does not advance the
 * date).
 *
 * @param {number} year - Full year (may be negative or in 0 to 99).
 * @param {number} month0 - Zero-based month (0 to 11).
 * @param {number} day - Day of month (or day offset from the first of `month0`).
 * @param {number} [hour=0] - Hour of day.
 * @param {number} [minute=0] - Minute of hour.
 * @param {number} [second=0] - Second of minute.
 * @param {number} [millisecond=0] - Millisecond of second.
 * @returns {number} Local timestamp in milliseconds, or `NaN` if outside the `Date` range.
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
 * Checks whether `time` holds valid time-of-day bounds: hours 0 to 23 (or 24:00:00.000), minutes 0 to 59,
 * seconds 0 to 59, and milliseconds 0 to 999.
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
 * Returns the number of calendar days in one-based `month` (1 to 12) of `year`.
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
 * Computes the ISO weekday (Monday 1 to Sunday 7) for a local timestamp encoded as UTC milliseconds, or `NaN`
 * when `localMs` is outside the `Date` range.
 *
 * @param {number} localMs - Local timestamp in milliseconds since 1970-01-01T00:00:00Z.
 * @returns {number} ISO weekday number (1 to 7), or `NaN` when `localMs` is outside the `Date` range.
 */
function isoWeekdayAt(localMs: number): number {
  return ((new Date(localMs).getUTCDay() + 6) % 7) + 1;
}
