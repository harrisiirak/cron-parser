import { TimeZone } from './TimeZone';

/** Milliseconds in one 24-hour day. */
const MS_PER_DAY = 86_400_000;

/** Largest instant in milliseconds since the epoch representable by Date, on either side of zero. */
const MAX_INSTANT_MS = 8.64e15;

/** Days in each calendar month of a common (non-leap) year, indexed 0 for January through 11 for December. */
const COMMON_YEAR_DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Short English weekday names ordered Monday (index 0) through Sunday (index 6). */
const SHORT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Short English month names ordered January (index 0) through December (index 11). */
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Minutes east of UTC for RFC 2822 obsolete zone names. `UT` is omitted because it has no fixed offset and is rejected. */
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

/** Pattern source for an IANA time zone name with up to three slash-separated segments. */
const IANA_NAME = /[A-Za-z_+-]{1,256}(?::?\/[A-Za-z0-9_+-]{1,256}(?:\/[A-Za-z0-9_+-]{1,256})?)?/.source;

/** Pattern source for a UTC offset (`Z`, `±HH`, `±HHMM`, or `±HH:MM`) producing three capture groups. */
const OFFSET = /(?:([Zz])|([+-]\d\d)(?::?(\d\d))?)/.source;

/** Pattern source for a wall clock (`HH`, optional `MM`, `SS`, and fractional digits) producing four capture groups. */
const CLOCK = /(\d\d)(?::?(\d\d)(?::?(\d\d)(?:[.,](\d{1,30}))?)?)?/.source;

/** Pattern source for an optional ISO offset and/or bracketed IANA zone name producing four capture groups. */
const ISO_ZONE = `(?:${OFFSET}?(?:\\[(${IANA_NAME})\\])?)?`;

/** Pattern source for an ISO clock followed by an optional ISO zone. */
const ISO_CLOCK = `${CLOCK}${ISO_ZONE}`;

/** Pattern source for an optional `T`/`t`-prefixed ISO time and zone section. */
const ISO_TIME = `(?:[Tt]${ISO_CLOCK})?`;

/** Pattern source for an ISO calendar date (`YYYY` or `±YYYYYY`, optional month and day). */
const ISO_YMD = /([+-]\d{6}|\d{4})(?:-?(\d\d)(?:-?(\d\d))?)?/.source;

/** Pattern source for an ISO week date (`YYYY-Www` with optional weekday). */
const ISO_WEEK = /(\d{4})-?W(\d\d)(?:-?(\d))?/.source;

/** Pattern source for an ISO ordinal date (`YYYY-DDD`). */
const ISO_ORDINAL = /(\d{4})-?(\d{3})/.source;

/** Pattern source for an SQL calendar date (`YYYY-MM-DD`). */
const SQL_YMD = /(\d{4})-(\d\d)-(\d\d)/.source;

/** Pattern source for an SQL clock followed by an optional offset or trailing IANA zone name. */
const SQL_CLOCK = `${CLOCK} ?(?:${OFFSET}|(${IANA_NAME}))?`;

/** Anchored ISO 8601 calendar date and optional time pattern. */
const ISO_YMD_RE = new RegExp(`^${ISO_YMD}${ISO_TIME}$`);

/** Anchored ISO 8601 week date and optional time pattern. */
const ISO_WEEK_RE = new RegExp(`^${ISO_WEEK}${ISO_TIME}$`);

/** Anchored ISO 8601 ordinal date and optional time pattern. */
const ISO_ORDINAL_RE = new RegExp(`^${ISO_ORDINAL}${ISO_TIME}$`);

/** Anchored ISO 8601 time-only pattern. */
const ISO_CLOCK_RE = new RegExp(`^${ISO_CLOCK}$`);

/** Anchored SQL date and optional time pattern. */
const SQL_YMD_RE = new RegExp(`^${SQL_YMD}(?: ${SQL_CLOCK})?$`);

/** Anchored SQL time-only pattern. */
const SQL_CLOCK_RE = new RegExp(`^${SQL_CLOCK}$`);

/** Anchored RFC 2822 date-time pattern (applied after whitespace and comment preprocessing). */
const RFC_2822_RE =
  /^(?:(Mon|Tue|Wed|Thu|Fri|Sat|Sun),\s)?(\d{1,2})\s(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s(\d{2,4})\s(\d\d):(\d\d)(?::(\d\d))?\s(?:(UT|GMT|[ECMP][SD]T)|([Zz])|(?:([+-]\d\d)(\d\d)))$/;

/** Anchored case-insensitive fixed-format date-time pattern (`DDD, D MMM YYYY HH:mm:ss`). */
const FIXED_RE =
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d{2}):(\d{2}):(\d{2})$/i;

/** Anchored HTTP RFC 1123 date-time pattern in GMT. */
const HTTP_RFC_1123_RE =
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\d\d) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d\d):(\d\d):(\d\d) GMT$/;

/** Anchored HTTP RFC 850 date-time pattern in GMT with a two-digit year. */
const HTTP_RFC_850_RE =
  /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (\d\d)-(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-(\d\d) (\d\d):(\d\d):(\d\d) GMT$/;

/** Anchored HTTP asctime date-time pattern in GMT. */
const HTTP_ASCII_RE =
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) ( \d|\d\d) (\d\d):(\d\d):(\d\d) (\d{4})$/;

/**
 * Unvalidated wall-clock time components extracted from a date string.
 */
interface Clock {
  /** Hour of day (valid range 0 to 23, or 24 when minute, second and millisecond are all 0). */
  hour: number;
  /** Minute of hour (valid range 0 to 59). */
  minute: number;
  /** Second of minute (valid range 0 to 59). */
  second: number;
  /** Millisecond of second (valid range 0 to 999). */
  millisecond: number;
}

/**
 * Discriminated date representation extracted from one format before resolving to midnight UTC milliseconds.
 */
type DateParts =
  | { kind: 'calendar'; year?: number; month?: number; day?: number; weekday?: number }
  | { kind: 'ordinal'; year: number; ordinal: number }
  | { kind: 'week'; weekYear: number; weekNumber: number; weekday: number };

/**
 * Intermediate result produced by a single format reader before validation and time-zone resolution.
 */
interface Reading {
  /** Parsed calendar, ordinal, or ISO week date fields. */
  date: DateParts;
  /** Parsed wall-clock time fields. */
  clock: Clock;
  /** Zone named or implied by the format, or `null` when the caller's display zone applies. */
  zone: TimeZone | null;
}

/**
 * A parsed date string resolved to an instant, the offset settled on during resolution, and the interpretation zone.
 */
export interface ParsedDate {
  /** Resolved instant in milliseconds since the Unix epoch within `[-8.64e15, 8.64e15]`; may be fractional. */
  instant: number;
  /** Offset in minutes east of UTC settled on during resolution; may differ from `zone.offset(instant)` across a transition. */
  offset: number;
  /** Time zone the string was interpreted in (either written/implied by the string or the caller's display zone). */
  zone: TimeZone;
}

/**
 * Static parser for date strings across five formats tried in strict precedence order:
 * ISO 8601, RFC 2822, SQL, fixed (`DDD, D MMM YYYY HH:mm:ss`), and HTTP (RFC 1123, RFC 850, asctime).
 */
export class DateParser {
  /**
   * Format readers in precedence order: ISO 8601, RFC 2822, SQL, fixed, and HTTP.
   * Each reader references class-qualified static methods so it can be invoked without a `this` receiver.
   */
  static readonly #readers: readonly ((text: string) => Reading | null)[] = [
    DateParser.#readIso,
    DateParser.#readRfc2822,
    DateParser.#readSql,
    DateParser.#readFixed,
    DateParser.#readHttp,
  ];

  /**
   * Parses `text` by trying ISO 8601, RFC 2822, SQL, fixed, and HTTP readers in order. When a reader matches
   * syntactically but fails validation or range resolution, parsing continues to later formats. `displayZone`
   * is used as the interpretation zone when the string names no zone or offset and the format implies none.
   * The returned `offset` is the value `TimeZone.prototype.fixOffset` settled on.
   *
   * @param {string} text - Raw date or time string to parse.
   * @param {TimeZone} displayZone - Fallback interpretation zone when the string carries no zone or offset.
   * @returns {ParsedDate | null} Resolved instant, settled offset and zone, or `null` if no format accepts `text`.
   */
  static parse(text: string, displayZone: TimeZone): ParsedDate | null {
    for (const read of DateParser.#readers) {
      const reading = read(text);
      if (reading !== null) {
        const resolved = DateParser.#resolve(reading, displayZone);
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
   * @returns {Reading | null} Extracted reading, or `null` if `text` does not match or names an invalid IANA zone.
   * @private
   */
  static #readIso(text: string): Reading | null {
    const ymd = ISO_YMD_RE.exec(text);
    if (ymd !== null) {
      return DateParser.#withClock(
        { kind: 'calendar', year: int(ymd[1]), month: int(ymd[2]), day: int(ymd[3]) },
        ymd,
        4,
      );
    }
    const week = ISO_WEEK_RE.exec(text);
    if (week !== null) {
      const weekYear = parseInt(week[1], 10);
      const weekNumber = parseInt(week[2], 10);
      const weekday = int(week[3]);
      const date: DateParts =
        weekYear || weekNumber || weekday
          ? { kind: 'week', weekYear, weekNumber, weekday: weekday ?? 1 }
          : { kind: 'calendar' };
      return DateParser.#withClock(date, week, 4);
    }
    const ordinal = ISO_ORDINAL_RE.exec(text);
    if (ordinal !== null) {
      return DateParser.#withClock(
        { kind: 'ordinal', year: parseInt(ordinal[1], 10), ordinal: parseInt(ordinal[2], 10) },
        ordinal,
        3,
      );
    }
    const clock = ISO_CLOCK_RE.exec(text);
    return clock === null ? null : DateParser.#withClock({ kind: 'calendar' }, clock, 1);
  }

  /**
   * Reads an SQL date-time or time-only string with an optional offset or trailing IANA zone name.
   *
   * @param {string} text - Candidate SQL string.
   * @returns {Reading | null} Extracted reading, or `null` if `text` does not match or names an invalid IANA zone.
   * @private
   */
  static #readSql(text: string): Reading | null {
    const ymd = SQL_YMD_RE.exec(text);
    if (ymd !== null) {
      return DateParser.#withClock(
        { kind: 'calendar', year: int(ymd[1]), month: int(ymd[2]), day: int(ymd[3]) },
        ymd,
        4,
      );
    }
    const clock = SQL_CLOCK_RE.exec(text);
    return clock === null ? null : DateParser.#withClock({ kind: 'calendar' }, clock, 1);
  }

  /**
   * Reads an RFC 2822 date-time string after collapsing comments and folding whitespace. Always yields a fixed
   * offset zone; rejects `UT` because it has no fixed offset.
   *
   * @param {string} text - Candidate RFC 2822 string.
   * @returns {Reading | null} Extracted reading with a fixed zone, or `null` if `text` does not match or uses `UT`.
   * @private
   */
  static #readRfc2822(text: string): Reading | null {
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
    return DateParser.#calendarReading({ weekday, day, month, year, hour, minute, second }, TimeZone.fixed(minutes));
  }

  /**
   * Reads the case-insensitive fixed date format (`DDD, D MMM YYYY HH:mm:ss`) without a zone suffix, leaving
   * the zone `null` so the caller's display zone applies.
   *
   * @param {string} text - Candidate fixed-format date string.
   * @returns {Reading | null} Extracted reading with `zone: null`, or `null` if `text` does not match.
   * @private
   */
  static #readFixed(text: string): Reading | null {
    const match = FIXED_RE.exec(text);
    if (match === null) {
      return null;
    }
    const [, weekday, day, month, year, hour, minute, second] = match;
    return DateParser.#calendarReading({ weekday, day, month, year, hour, minute, second }, null);
  }

  /**
   * Reads an HTTP date string in RFC 1123, RFC 850, or asctime form, always interpreted in fixed UTC (`+0`).
   *
   * @param {string} text - Candidate HTTP date string.
   * @returns {Reading | null} Extracted reading with fixed `+0` zone, or `null` if `text` does not match.
   * @private
   */
  static #readHttp(text: string): Reading | null {
    const dated = HTTP_RFC_1123_RE.exec(text) ?? HTTP_RFC_850_RE.exec(text);
    if (dated !== null) {
      const [, weekday, day, month, year, hour, minute, second] = dated;
      return DateParser.#calendarReading({ weekday, day, month, year, hour, minute, second }, TimeZone.fixed(0));
    }
    const ascii = HTTP_ASCII_RE.exec(text);
    if (ascii === null) {
      return null;
    }
    const [, weekday, month, day, hour, minute, second, year] = ascii;
    return DateParser.#calendarReading({ weekday, day, month, year, hour, minute, second }, TimeZone.fixed(0));
  }

  /**
   * Assembles a calendar `Reading` from string tokens extracted by RFC 2822, fixed, or HTTP patterns.
   *
   * @param {object} parts - Raw regex capture groups for calendar date and clock tokens.
   * @param {TimeZone | null} zone - Resolved zone for the format, or `null` for display zone fallback.
   * @returns {Reading} Reading containing converted numeric date and clock fields.
   * @private
   */
  static #calendarReading(
    parts: {
      weekday?: string;
      day: string;
      month: string;
      year: string;
      hour: string;
      minute: string;
      second?: string;
    },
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
   * Attaches clock and zone fields from regex captures onto `date`. Expects four clock capture groups starting
   * at `at` (`at`: hour, `at + 1`: minute, `at + 2`: second, `at + 3`: fraction) followed immediately by the
   * four zone capture groups starting at `at + 4`.
   *
   * @param {DateParts} date - Date portion already extracted from the match.
   * @param {RegExpExecArray} match - Regex execution result containing clock and zone groups.
   * @param {number} at - Capture group index of the hour token.
   * @returns {Reading | null} Complete reading, or `null` if a named IANA zone is unrecognized.
   * @private
   */
  static #withClock(date: DateParts, match: RegExpExecArray, at: number): Reading | null {
    const zone = DateParser.#writtenZone(match, at + 4);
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
   * Extracts a zone written in an ISO or SQL match starting at capture group `z`: `z` is the `Z`/`z` marker,
   * `z + 1` is the signed offset hour, `z + 2` is the optional offset minute, and `z + 3` is the IANA zone
   * name. A named zone takes precedence over an offset; a signed zero offset normalizes to `+0`.
   *
   * @param {RegExpExecArray} match - Regex execution result containing zone groups.
   * @param {number} z - Capture group index of the `Z` marker.
   * @returns {TimeZone | null | undefined} The parsed zone, `null` if none was written, or `undefined` if a written IANA name is invalid.
   * @private
   */
  static #writtenZone(match: RegExpExecArray, z: number): TimeZone | null | undefined {
    const name = match[z + 3];
    if (name !== undefined) {
      const zone = TimeZone.iana(name);
      return zone === null ? undefined : zone;
    }
    if (match[z] !== undefined) {
      return TimeZone.fixed(0);
    }
    if (match[z + 1] !== undefined) {
      const minutes = signedOffset(match[z + 1], match[z + 2]);
      return TimeZone.fixed(minutes === 0 ? 0 : minutes);
    }
    return null;
  }

  /**
   * Validates `reading` and resolves it to an instant in `reading.zone ?? displayZone`. Uses the zone's offset
   * at `Date.now()` as the initial guess, constructs local milliseconds with the year 0 to 99 correction,
   * settles the instant and offset through `TimeZone.prototype.fixOffset`, verifies the instant falls within
   * `[-8.64e15, 8.64e15]`, and checks any explicit calendar weekday against the settled offset's wall clock.
   *
   * @param {Reading} reading - Intermediate format reading to validate and resolve.
   * @param {TimeZone} displayZone - Fallback zone when `reading.zone` is `null`.
   * @returns {ParsedDate | null} Resolved instant, settled offset and zone, or `null` if invalid or out of range.
   * @private
   */
  static #resolve(reading: Reading, displayZone: TimeZone): ParsedDate | null {
    const { date, clock, zone: written } = reading;
    const zone = written ?? displayZone;
    const now = Date.now();
    const guess = zone.offset(now);

    let dayStart: number | null;
    if (date.kind === 'week') {
      dayStart = DateParser.#weekStart(date.weekYear, date.weekNumber, date.weekday);
    } else if (date.kind === 'ordinal') {
      dayStart = DateParser.#ordinalStart(date.year, date.ordinal);
    } else {
      dayStart = DateParser.#calendarStart(date, now + guess * 60 * 1000);
    }
    if (dayStart === null || !clockIsValid(clock)) {
      return null;
    }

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
      const wall = instant + fixed.offset * 60 * 1000;
      if (weekdayAt(wall) !== date.weekday) {
        return null;
      }
    }
    return { instant, offset: fixed.offset, zone };
  }

  /**
   * Computes local midnight milliseconds for a calendar date. Missing year, month, or day fields default to
   * today's wall clock when no year is given, or to month 1 / day 1 when a year is given.
   *
   * @param {Extract<DateParts, { kind: 'calendar' }>} date - Calendar date fields.
   * @param {number} wallMs - Current instant shifted by the zone offset so its UTC fields equal the zone's wall clock.
   * @returns {number | null} Local midnight milliseconds, or `null` if month or day is out of range.
   * @private
   */
  static #calendarStart(date: Extract<DateParts, { kind: 'calendar' }>, wallMs: number): number | null {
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

  /**
   * Computes local midnight milliseconds for an ISO ordinal date (`year` and 1-based day of year).
   *
   * @param {number} year - Full calendar year.
   * @param {number} ordinal - One-based day of year (1 to 365, or 366 in a leap year).
   * @returns {number | null} Local midnight milliseconds, or `null` if `ordinal` is out of range for `year`.
   * @private
   */
  static #ordinalStart(year: number, ordinal: number): number | null {
    if (ordinal < 1 || ordinal > (isLeapYear(year) ? 366 : 365)) {
      return null;
    }
    return localMs(year, 0, ordinal);
  }

  /**
   * Computes local midnight milliseconds for an ISO week date.
   *
   * @param {number} weekYear - ISO week-numbering year.
   * @param {number} weekNumber - ISO week number (1 to 52, or 53 in a 53-week year).
   * @param {number} weekday - ISO weekday (1 for Monday through 7 for Sunday).
   * @returns {number | null} Local midnight milliseconds, or `null` if `weekNumber` or `weekday` is out of range.
   * @private
   */
  static #weekStart(weekYear: number, weekNumber: number, weekday: number): number | null {
    if (weekNumber < 1 || weekNumber > weeksInYear(weekYear) || weekday < 1 || weekday > 7) {
      return null;
    }
    const jan4 = localMs(weekYear, 0, 4);
    const monday = jan4 - ((new Date(jan4).getUTCDay() + 6) % 7) * MS_PER_DAY;
    return monday + ((weekNumber - 1) * 7 + weekday - 1) * MS_PER_DAY;
  }
}

/**
 * Strips parenthesized RFC 2822 comments, replaces newlines and tabs with spaces, collapses repeated whitespace,
 * and trims surrounding whitespace.
 *
 * @param {string} text - Raw RFC 2822 candidate string.
 * @returns {string} Normalized string ready for `RFC_2822_RE`.
 */
function preprocessRfc2822(text: string): string {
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
 * Converts optional string clock tokens into a `Clock` record, defaulting omitted fields to 0 and truncating
 * fractional seconds to whole milliseconds.
 *
 * @param {string} [hour] - Hour token.
 * @param {string} [minute] - Minute token.
 * @param {string} [second] - Second token.
 * @param {string} [fraction] - Fractional-second digit string without leading decimal point.
 * @returns {Clock} Numeric clock fields.
 */
function clockOf(hour?: string, minute?: string, second?: string, fraction?: string): Clock {
  return {
    hour: int(hour) ?? 0,
    minute: int(minute) ?? 0,
    second: int(second) ?? 0,
    millisecond: fraction === undefined ? 0 : Math.floor(parseFloat(`0.${fraction}`) * 1000),
  };
}

/**
 * Expands a two-digit year using cutoff 60 (`00`–`60` -> 2000–2060, `61`–`99` -> 1961–1999) and returns longer
 * year strings unchanged as base-10 integers.
 *
 * @param {string} text - Two- or four-digit year token.
 * @returns {number} Full year number.
 */
function fullYear(text: string): number {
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
function int(text: string | undefined): number | undefined {
  return text === undefined ? undefined : parseInt(text, 10);
}

/**
 * Resolves a three-letter English month name (case-insensitive) to a one-based month number (1 to 12).
 *
 * @param {string} name - Short English month name.
 * @returns {number} One-based month number (1 to 12), or 0 if not found.
 */
function monthOf(name: string): number {
  return SHORT_MONTHS.findIndex((month) => month.toLowerCase() === name.toLowerCase()) + 1;
}

/**
 * Resolves a short or long English weekday name (case-insensitive) to an ISO weekday number (Monday 1 to Sunday 7).
 *
 * @param {string} name - Short or long English weekday name.
 * @returns {number} ISO weekday number (1 to 7), or 0 if not found.
 */
function weekdayOf(name: string): number {
  return SHORT_DAYS.findIndex((day) => day.toLowerCase() === name.slice(0, 3).toLowerCase()) + 1;
}

/**
 * Returns the number of ISO weeks in `year`: 53 when 1 January is a Thursday, or a Wednesday in a leap year,
 * otherwise 52.
 *
 * @param {number} year - Full calendar year.
 * @returns {number} Either 52 or 53.
 */
function weeksInYear(year: number): number {
  const jan1 = new Date(localMs(year, 0, 1)).getUTCDay();
  return jan1 === 4 || (isLeapYear(year) && jan1 === 3) ? 53 : 52;
}

/**
 * Converts wall-clock fields to local milliseconds encoded as UTC, undoing `Date.UTC`'s 1900 mapping for years
 * 0 through 99.
 *
 * @param {number} year - Full year (may be negative or in 0 to 99).
 * @param {number} month0 - Zero-based month (0 to 11).
 * @param {number} day - Day of month (or day offset from the first of `month0`).
 * @param {number} [hour=0] - Hour of day.
 * @param {number} [minute=0] - Minute of hour.
 * @param {number} [second=0] - Second of minute.
 * @param {number} [millisecond=0] - Millisecond of second.
 * @returns {number} Local milliseconds since the epoch, or `NaN` if outside the `Date` range.
 */
function localMs(year: number, month0: number, day: number, hour = 0, minute = 0, second = 0, millisecond = 0): number {
  const ms = Date.UTC(year, month0, day, hour, minute, second, millisecond);
  if (year >= 0 && year < 100) {
    return new Date(ms).setUTCFullYear(year, month0, day);
  }
  return ms;
}

/**
 * Checks whether `clock` holds valid wall-clock bounds: hours 0–23 (or 24:00:00.000), minutes 0–59, seconds
 * 0–59, and milliseconds 0–999.
 *
 * @param {Clock} clock - Clock fields to validate.
 * @returns {boolean} True when all clock fields are in range.
 */
function clockIsValid(clock: Clock): boolean {
  const { hour, minute, second, millisecond } = clock;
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
 * Checks whether `year` is a proleptic Gregorian leap year.
 *
 * @param {number} year - Full calendar year.
 * @returns {boolean} True when `year` is a leap year.
 */
function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Computes the ISO weekday (Monday 1 to Sunday 7) for a wall-clock instant encoded as UTC milliseconds.
 *
 * @param {number} wallMs - Wall-clock milliseconds since the epoch.
 * @returns {number} ISO weekday number (1 to 7).
 */
function weekdayAt(wallMs: number): number {
  return ((new Date(wallMs).getUTCDay() + 6) % 7) + 1;
}
