import { TimeZone } from './TimeZone';
import { DateParser } from './DateParser';

export enum TimeUnit {
  Second = 'Second',
  Minute = 'Minute',
  Hour = 'Hour',
  Day = 'Day',
  Month = 'Month',
  Year = 'Year',
}

export enum DateMathOp {
  Add = 'Add',
  Subtract = 'Subtract',
}

export const DAYS_IN_MONTH: readonly number[] = Object.freeze([31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]);

const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

type StartUnit = TimeUnit.Minute | TimeUnit.Hour | TimeUnit.Day | TimeUnit.Month;

const MS_PER_UNIT = {
  [TimeUnit.Minute]: MS_PER_MINUTE,
  [TimeUnit.Hour]: MS_PER_HOUR,
  [TimeUnit.Day]: MS_PER_DAY,
} as const;

/** Largest timestamp in milliseconds since 1970-01-01T00:00:00Z supported by Date, on either side of zero. */
const MAX_TIMESTAMP_MS = 8.64e15;

/** Local date and time fields as shown in a zone. month runs 1 to 12; weekday runs 0 (Sunday) to 6. */
interface LocalDateFields {
  year: number;
  month: number;
  day: number;
  weekday: number;
  hour: number;
  minute: number;
  second: number;
  millisecond: number;
}

/** Stored UTC offset in minutes and the local date and time fields computed with that offset. */
interface CachedLocalTime {
  offset: number;
  fields: LocalDateFields;
}

/**
 * CronDate holds a timestamp and the zone it is shown in, and provides a consistent
 * API for working with dates and times in the context of cron.
 */
export class CronDate {
  #timestamp: number;
  /**
   * Time zone this date is displayed in. Keeps the requested zone unless parsing a string produced an equal
   * zone (in which case the parsed zone is kept), or copying/defaulting matched an equal base zone (including
   * the host zone name for a system zone), in which case the base zone object is kept.
   */
  #zone: TimeZone;
  /**
   * Cached UTC offset and local date fields for `#timestamp`. May already be populated on construction after
   * parsing a string in an equal zone or copying into the source's own zone. `#moveTo` clears it
   * unconditionally (so the next read refreshes the offset from `#zone` even when `#timestamp` is unchanged),
   * while `#moveToKeepingOffset` clears it only when `#timestamp` changes.
   */
  #cache: CachedLocalTime | null = null;
  #dstStart: number | null = null;
  #dstStartLandingHour: number | null = null;
  #dstEnd: number | null = null;

  /**
   * Constructs a new CronDate instance.
   * @param {CronDate | Date | number | string} [timestamp] - The timestamp to initialize the CronDate with.
   * @param {string} [tz] - The timezone to use for the CronDate.
   */
  constructor(timestamp?: CronDate | Date | number | string, tz?: string) {
    let zone: TimeZone | null;
    let timestampMs: number;
    let stored: CachedLocalTime | null = null;

    // 0 is the Unix epoch, not a missing timestamp
    if (!timestamp && timestamp !== 0) {
      zone = CronDate.#zoneFor(tz, TimeZone.system);
      timestampMs = Date.now();
    } else if (timestamp instanceof CronDate) {
      zone = CronDate.#zoneFor(tz, timestamp.#zone);
      timestampMs = timestamp.#timestamp;
      // A copy into the source's own zone keeps the offset the source holds.
      stored = zone === timestamp.#zone ? timestamp.#currentLocalTime() : null;
      this.#dstStart = timestamp.#dstStart;
      this.#dstStartLandingHour = timestamp.#dstStartLandingHour;
      this.#dstEnd = timestamp.#dstEnd;
    } else {
      const requested = TimeZone.from(tz);
      const read = requested === null ? null : CronDate.#readOf(timestamp, requested);
      zone = read === null ? null : read.zone;
      timestampMs = read === null ? NaN : read.timestamp;
      stored = read === null ? null : read.stored;
    }

    // NaN fails the range test too
    if (
      zone === null ||
      !(Math.abs(timestampMs) <= MAX_TIMESTAMP_MS) ||
      CronDate.#localTimeOutOfRange(timestampMs, zone)
    ) {
      throw new Error(`CronDate: unhandled timestamp: ${timestamp}`);
    }
    this.#zone = zone;
    this.#timestamp = timestampMs;
    this.#cache = stored;
  }

  /**
   * Whether the local time of an instant in range falls outside the Date range, so no local fields exist for it.
   * Only instants within five days of either end of the range can, as no zone is more than about four days
   * from UTC (UTC+99:99).
   *
   * @param {number} timestampMs - UTC timestamp in milliseconds, already inside the Date range.
   * @param {TimeZone} zone - The zone the local time is read in.
   * @returns {boolean}
   * @private
   */
  static #localTimeOutOfRange(timestampMs: number, zone: TimeZone): boolean {
    if (Math.abs(timestampMs) <= MAX_TIMESTAMP_MS - 5 * MS_PER_DAY) {
      return false;
    }
    return !(Math.abs(timestampMs + zone.offset(timestampMs) * MS_PER_MINUTE) <= MAX_TIMESTAMP_MS);
  }

  /**
   * Resolves a Date, number or date string to its UTC timestamp, display zone, and any stored offset from
   * parsing. A string is read in the zone given unless it names its own zone or offset. When that zone equals
   * the zone given, the parsed zone and settled offset are kept; otherwise the requested zone is used.
   *
   * @param {Date | number | string} timestamp
   * @param {TimeZone} requested - The zone the constructor was given.
   * @returns {{timestamp: number, zone: TimeZone, stored: CachedLocalTime | null}} NaN as the timestamp when a string is not a date.
   * @private
   */
  static #readOf(
    timestamp: Date | number | string,
    requested: TimeZone,
  ): { timestamp: number; zone: TimeZone; stored: CachedLocalTime | null } {
    if (timestamp instanceof Date) {
      return { timestamp: timestamp.valueOf(), zone: requested, stored: null };
    }
    if (typeof timestamp === 'number') {
      return { timestamp: Math.trunc(timestamp), zone: requested, stored: null };
    }
    const parsed = DateParser.parse(timestamp, requested);
    if (parsed === null) {
      return { timestamp: NaN, zone: requested, stored: null };
    }
    if (parsed.zone.equals(requested)) {
      return {
        timestamp: parsed.timestamp,
        zone: parsed.zone,
        stored: CronDate.#buildLocalTime(parsed.timestamp, parsed.offset),
      };
    }
    return { timestamp: parsed.timestamp, zone: requested, stored: null };
  }

  /**
   * The zone a missing timestamp or a copy is shown in. An empty tz keeps the base zone. A tz naming the
   * host's own zone keeps a system base zone, so a UTC host prints +00:00, not Z. Any other tz equal to the
   * base zone also keeps the base zone, so a negative zero offset stays negative.
   *
   * @param {string | undefined} tz - The tz given to the constructor.
   * @param {TimeZone} base - The source's zone, or the system zone for a missing timestamp.
   * @returns {TimeZone | null} null when tz names no zone.
   * @private
   */
  static #zoneFor(tz: string | undefined, base: TimeZone): TimeZone | null {
    if (!tz) {
      return base;
    }
    if (base.kind === 'system' && tz === new Intl.DateTimeFormat().resolvedOptions().timeZone) {
      return base;
    }
    const next = TimeZone.from(tz);
    return next !== null && next.equals(base) ? base : next;
  }

  /**
   * Determines if the given year is a leap year.
   * @param {number} year - The year to check
   * @returns {boolean} - True if the year is a leap year, false otherwise
   * @private
   */
  static #isLeapYear(year: number): boolean {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  }

  /**
   * Returns daylight savings start time.
   * @returns {number | null}
   */
  get dstStart(): number | null {
    return this.#dstStart;
  }

  /**
   * Returns the first existing hour after the skipped window, or null.
   * @returns {number | null}
   */
  get dstStartLandingHour(): number | null {
    return this.#dstStartLandingHour;
  }

  /**
   * Discards the recorded daylight savings start window. The two halves are
   * only meaningful together, so neither is writable on its own.
   */
  clearDstStart(): void {
    this.#dstStart = null;
    this.#dstStartLandingHour = null;
  }

  /**
   * Returns daylight savings end time.
   * @returns {number | null}
   */
  get dstEnd(): number | null {
    return this.#dstEnd;
  }

  /**
   * Sets daylight savings end time.
   * @param {number | null} value
   */
  set dstEnd(value: number | null) {
    this.#dstEnd = value;
  }

  /**
   * The zone's offset at a UTC timestamp, in milliseconds.
   *
   * @param {number} ms - Milliseconds since 1970-01-01T00:00:00Z.
   * @returns {number}
   * @private
   */
  #offsetMs(ms: number): number {
    return this.#zone.offset(ms) * MS_PER_MINUTE;
  }

  /**
   * Computes this zone's offset and local date fields at a UTC timestamp.
   *
   * @param {number} ms - Milliseconds since 1970-01-01T00:00:00Z.
   * @returns {CachedLocalTime}
   * @private
   */
  #localTimeAt(ms: number): CachedLocalTime {
    return CronDate.#buildLocalTime(ms, this.#zone.offset(ms));
  }

  /**
   * Builds the local date and time fields for a UTC timestamp using the given offset in minutes east of UTC.
   *
   * @param {number} ms - Milliseconds since 1970-01-01T00:00:00Z.
   * @param {number} offset - Minutes east of UTC.
   * @returns {CachedLocalTime}
   * @private
   */
  static #buildLocalTime(ms: number, offset: number): CachedLocalTime {
    const shifted = new Date(ms + offset * 60 * 1000);
    return {
      offset,
      fields: {
        year: shifted.getUTCFullYear(),
        month: shifted.getUTCMonth() + 1,
        day: shifted.getUTCDate(),
        weekday: shifted.getUTCDay(),
        hour: shifted.getUTCHours(),
        minute: shifted.getUTCMinutes(),
        second: shifted.getUTCSeconds(),
        millisecond: shifted.getUTCMilliseconds(),
      },
    };
  }

  /**
   * Returns the cached offset and local date fields for `#timestamp`, computing them from `#zone` when
   * `#cache` is null (on first read if not pre-populated by parsing or copying, or after a move clears
   * `#cache`, even when `#timestamp` stays the same).
   *
   * @returns {CachedLocalTime}
   * @private
   */
  #currentLocalTime(): CachedLocalTime {
    if (this.#cache === null) {
      this.#cache = this.#localTimeAt(this.#timestamp);
    }
    return this.#cache;
  }

  /**
   * Moves to a UTC timestamp. Anything outside the Date range becomes NaN.
   *
   * @param {number} ms - Milliseconds since 1970-01-01T00:00:00Z.
   * @private
   */
  #moveTo(ms: number): void {
    this.#timestamp = this.#reachable(ms);
    this.#cache = null;
  }

  /**
   * The timestamp itself when both it and its local time are inside the Date range, otherwise NaN.
   *
   * @param {number} ms - Milliseconds since 1970-01-01T00:00:00Z.
   * @returns {number}
   * @private
   */
  #reachable(ms: number): number {
    return Math.abs(ms) <= MAX_TIMESTAMP_MS && !CronDate.#localTimeOutOfRange(ms, this.#zone) ? ms : NaN;
  }

  /**
   * Moves to a UTC timestamp, keeping the stored offset when the timestamp is unchanged.
   *
   * @param {number} ms - Milliseconds since 1970-01-01T00:00:00Z.
   * @private
   */
  #moveToKeepingOffset(ms: number): void {
    const next = this.#reachable(ms);
    if (next !== this.#timestamp) {
      this.#cache = null;
    }
    this.#timestamp = next;
  }

  /**
   * Last second of the previous unit, one second before `start`.
   *
   * @param {number} start - Start of a minute, hour, day or month, in milliseconds.
   * @returns {number}
   * @private
   */
  #endOfPrevious(start: number): number {
    return start - MS_PER_SECOND;
  }

  /**
   * Start of the minute, hour, day or month that `ms` is in. `offsetMs` is the first guess, so when DST
   * repeats the start time we stay on the same side of the change. Returns `ms` itself when it is already
   * at the start.
   *
   * @param {number} ms - Milliseconds since 1970-01-01T00:00:00Z.
   * @param {StartUnit} unit - Minute, hour, day or month.
   * @param {number} [offsetMs] - Offset to try first, in milliseconds.
   * @returns {number}
   * @private
   */
  #startOf(ms: number, unit: StartUnit, offsetMs: number = this.#offsetMs(ms)): number {
    const local = ms + offsetMs;
    let start: number;
    if (unit === TimeUnit.Month) {
      const shifted = new Date(local);
      start = CronDate.#toLocalTimestamp(shifted.getUTCFullYear(), shifted.getUTCMonth(), 1, 0, 0, 0, 0);
    } else {
      start = Math.floor(local / MS_PER_UNIT[unit]) * MS_PER_UNIT[unit];
    }
    return start === local ? ms : this.#zone.toUtcTimestamp(start, offsetMs);
  }

  /**
   * Converts local date and time fields to local milliseconds, undoing Date.UTC's 1900 mapping for years 0 to 99.
   *
   * @param {number} year - Full year, may be negative or below 100.
   * @param {number} month0 - Zero-based month.
   * @param {number} day - Day of month.
   * @param {number} hour - Hour of day.
   * @param {number} minute - Minute of hour.
   * @param {number} second - Second of minute.
   * @param {number} ms - Milliseconds.
   * @returns {number}
   * @private
   */
  static #toLocalTimestamp(
    year: number,
    month0: number,
    day: number,
    hour: number,
    minute: number,
    second: number,
    ms: number,
  ): number {
    const ts = Date.UTC(year, month0, day, hour, minute, second, ms);
    if (year >= 0 && year < 100) {
      return new Date(ts).setUTCFullYear(year, month0, day);
    }
    return ts;
  }

  /**
   * Days in a month, 1-based month.
   *
   * @param {number} year - Full year, used only to resolve February.
   * @param {number} month - One-based month.
   * @returns {number}
   * @private
   */
  static #daysIn(year: number, month: number): number {
    if (month === 2) {
      return CronDate.#isLeapYear(year) ? 29 : 28;
    }
    return DAYS_IN_MONTH[month - 1];
  }

  /**
   * Local milliseconds with some fields replaced. A month outside 1 to 12 carries into the year. Unless the
   * day is one of the changes, it is limited to the length of the resulting month.
   *
   * @param {CachedLocalTime} from - Stored local time whose fields are changed.
   * @param {Partial<LocalDateFields>} changes - The fields to replace.
   * @returns {number}
   * @private
   */
  static #replaceLocalFields(from: CachedLocalTime, changes: Partial<LocalDateFields>): number {
    const fields = { ...from.fields, ...changes };
    const monthIndex = fields.month - 1;
    const year = fields.year + Math.floor(monthIndex / 12);
    const month0 = ((monthIndex % 12) + 12) % 12;
    const day = changes.day === undefined ? Math.min(fields.day, CronDate.#daysIn(year, month0 + 1)) : fields.day;
    return CronDate.#toLocalTimestamp(year, month0, day, fields.hour, fields.minute, fields.second, fields.millisecond);
  }

  /**
   * Replaces some local fields and converts the result to a UTC timestamp using `from.offset` as the initial
   * offset estimate.
   *
   * @param {CachedLocalTime} from - Stored local time whose fields are changed.
   * @param {Partial<LocalDateFields>} changes - The fields to replace.
   * @returns {number}
   * @private
   */
  #resolveSet(from: CachedLocalTime, changes: Partial<LocalDateFields>): number {
    return this.#zone.resolveLocalTime(CronDate.#replaceLocalFields(from, changes), from.offset).timestamp;
  }

  /**
   * Shifts a local date by `delta` calendar months, keeping the time of day and limiting an overflowing day.
   *
   * @param {CachedLocalTime} from - Stored local time to shift.
   * @param {number} delta - Months to add; negative subtracts.
   * @returns {number}
   * @private
   */
  #shiftMonth(from: CachedLocalTime, delta: number): number {
    return this.#zone.toUtcTimestamp(
      CronDate.#replaceLocalFields(from, { month: from.fields.month + delta }),
      from.offset * MS_PER_MINUTE,
    );
  }

  /**
   * Requests local midnight (`00:00:00.000`) of `from`'s calendar day, resolved in one step using `from.offset`
   * as the initial offset estimate. When midnight is skipped by a forward offset change, the resulting local
   * time is later (for example `01:00:00.000`).
   *
   * @param {CachedLocalTime} from - Stored local time whose calendar day is wanted.
   * @returns {number}
   * @private
   */
  #startOfDay(from: CachedLocalTime): number {
    return this.#resolveSet(from, { hour: 0, minute: 0, second: 0, millisecond: 0 });
  }

  /**
   * Advances one calendar day from `from` keeping the time of day (resolved with `from.offset`), refreshes the
   * offset and local fields from `#zone` at that timestamp, requests midnight of that next day via `#startOfDay`
   * (whose resulting local time can be later when midnight does not exist, for example
   * `2025-03-09T01:00:00.000-04:00` from `2025-03-08T12:00:00` in `America/Havana`), refreshes the offset and
   * local fields from `#zone` again (dropping any sub-millisecond fraction), re-resolves those fields with the
   * refreshed offset, and subtracts 1 millisecond. When the next day's midnight is repeated by a backward offset
   * change, stepping from a time of day that uses the later offset selects the second midnight, so subtracting
   * 1 millisecond lands 1 millisecond before that later midnight (for example `2025-11-02T00:59:59.999-04:00`
   * from `2025-11-01T12:00:00` in `America/Havana`).
   *
   * @param {CachedLocalTime} from - Stored local time to step from.
   * @returns {number}
   * @private
   */
  #endOfDay(from: CachedLocalTime): number {
    const start = this.#startOfDay(this.#localTimeAt(this.#resolveSet(from, { day: from.fields.day + 1 })));
    const nextDay = this.#localTimeAt(start);
    return this.#zone.resolveLocalTime(CronDate.#replaceLocalFields(nextDay, {}), nextDay.offset).timestamp - 1;
  }

  /**
   * Adds one year to the current CronDate.
   */
  addYear(): void {
    const from = this.#currentLocalTime();
    this.#moveToKeepingOffset(this.#resolveSet(from, { year: from.fields.year + 1 }));
  }

  /**
   * Adds one month to the current CronDate.
   */
  addMonth(): void {
    this.#moveTo(this.#startOf(this.#shiftMonth(this.#currentLocalTime(), 1), TimeUnit.Month));
  }

  /**
   * Adds one day to the current CronDate.
   */
  addDay(): void {
    const offsetMs = this.#currentLocalTime().offset * MS_PER_MINUTE;
    const shifted = this.#zone.toUtcTimestamp(this.#timestamp + offsetMs + MS_PER_DAY, offsetMs);
    this.#moveTo(this.#startOf(shifted, TimeUnit.Day));
  }

  /**
   * Adds one hour to the current CronDate.
   */
  addHour(): void {
    this.#moveTo(this.#startOf(this.#timestamp + MS_PER_HOUR, TimeUnit.Hour));
  }

  /**
   * Adds one minute to the current CronDate.
   */
  addMinute(): void {
    this.#moveTo(this.#startOf(this.#timestamp + MS_PER_MINUTE, TimeUnit.Minute));
  }

  /**
   * Adds one second to the current CronDate.
   */
  addSecond(): void {
    this.#moveTo(this.#timestamp + MS_PER_SECOND);
  }

  /**
   * Subtracts one year from the current CronDate.
   */
  subtractYear(): void {
    const from = this.#currentLocalTime();
    this.#moveToKeepingOffset(this.#resolveSet(from, { year: from.fields.year - 1 }));
  }

  /**
   * Subtracts one month from the current CronDate, landing on the last second
   * of the preceding month. The shift back and forward is load-bearing: each
   * step's offset is the next step's guess, which selects the correct
   * occurrence at an ambiguous month boundary.
   */
  subtractMonth(): void {
    const back = this.#shiftMonth(this.#currentLocalTime(), -1);
    const startOfThisMonth = this.#startOf(this.#shiftMonth(this.#localTimeAt(back), 1), TimeUnit.Month);
    this.#moveTo(this.#endOfPrevious(startOfThisMonth));
  }

  /**
   * Subtracts one day from the current CronDate.
   * If the day is 1, it will subtract one month instead.
   * Steps back from the start of the current day, so a DST gap late on the previous day
   * cannot roll the result forward into the current day again. When a fall-back repeats
   * midnight, it steps back once more from the earlier occurrence.
   */
  subtractDay(): void {
    const day = this.#currentLocalTime().fields.day;
    let result = this.#endOfPrevious(
      this.#startOf(this.#timestamp, TimeUnit.Day, this.#currentLocalTime().offset * MS_PER_MINUTE),
    );
    if (this.#localTimeAt(result).fields.day === day) {
      result = this.#endOfPrevious(this.#startOf(result, TimeUnit.Day));
    }
    this.#moveTo(result);
  }

  /**
   * Subtracts one hour from the current CronDate.
   * If the hour is 0, it will subtract one day instead.
   */
  subtractHour(): void {
    this.#moveTo(
      this.#endOfPrevious(
        this.#startOf(this.#timestamp, TimeUnit.Hour, this.#currentLocalTime().offset * MS_PER_MINUTE),
      ),
    );
  }

  /**
   * Subtracts one minute from the current CronDate.
   * If the minute is 0, it will subtract one hour instead.
   */
  subtractMinute(): void {
    this.#moveTo(
      this.#endOfPrevious(
        this.#startOf(this.#timestamp, TimeUnit.Minute, this.#currentLocalTime().offset * MS_PER_MINUTE),
      ),
    );
  }

  /**
   * Subtracts one second from the current CronDate.
   * If the second is 0, it will subtract one minute instead.
   */
  subtractSecond(): void {
    this.#moveTo(this.#timestamp - MS_PER_SECOND);
  }

  /**
   * Adds a unit of time to the current CronDate.
   * @param {TimeUnit} unit
   */
  addUnit(unit: TimeUnit): void {
    switch (unit) {
      case TimeUnit.Year:
        return this.addYear();
      case TimeUnit.Month:
        return this.addMonth();
      case TimeUnit.Day:
        return this.addDay();
      case TimeUnit.Hour:
        return this.addHour();
      case TimeUnit.Minute:
        return this.addMinute();
      case TimeUnit.Second:
        return this.addSecond();
    }
  }

  /**
   * Subtracts a unit of time from the current CronDate.
   * @param {TimeUnit} unit
   */
  subtractUnit(unit: TimeUnit): void {
    switch (unit) {
      case TimeUnit.Year:
        return this.subtractYear();
      case TimeUnit.Month:
        return this.subtractMonth();
      case TimeUnit.Day:
        return this.subtractDay();
      case TimeUnit.Hour:
        return this.subtractHour();
      case TimeUnit.Minute:
        return this.subtractMinute();
      case TimeUnit.Second:
        return this.subtractSecond();
    }
  }

  /**
   * Handles a math operation.
   * @param {DateMathOp} verb - {'add' | 'subtract'}
   * @param {TimeUnit} unit - {'year' | 'month' | 'day' | 'hour' | 'minute' | 'second'}
   */
  invokeDateOperation(verb: DateMathOp, unit: TimeUnit) {
    if (verb === DateMathOp.Add) {
      this.addUnit(unit);
      return;
    }
    if (verb === DateMathOp.Subtract) {
      this.subtractUnit(unit);
      return;
    }
    /* istanbul ignore next - this would only happen if an end user call the handleMathOp with an invalid verb */
    throw new Error(`Invalid verb: ${verb}`);
  }

  /**
   * Returns the day.
   * @returns {number}
   */
  getDate(): number {
    return this.#currentLocalTime().fields.day;
  }

  /**
   * Returns the year.
   * @returns {number}
   */
  getFullYear(): number {
    return this.#currentLocalTime().fields.year;
  }

  /**
   * Returns the day of the week.
   * @returns {number}
   */
  getDay(): number {
    return this.#currentLocalTime().fields.weekday;
  }

  /**
   * Returns the month.
   * @returns {number}
   */
  getMonth(): number {
    return this.#currentLocalTime().fields.month - 1;
  }

  /**
   * Returns the hour.
   * @returns {number}
   */
  getHours(): number {
    return this.#currentLocalTime().fields.hour;
  }

  /**
   * Returns the minutes.
   * @returns {number}
   */
  getMinutes(): number {
    return this.#currentLocalTime().fields.minute;
  }

  /**
   * Returns the seconds.
   * @returns {number}
   */
  getSeconds(): number {
    return this.#currentLocalTime().fields.second;
  }

  /**
   * Returns the milliseconds.
   * @returns {number}
   */
  getMilliseconds(): number {
    return this.#currentLocalTime().fields.millisecond;
  }

  /**
   * Returns the timezone offset from UTC in minutes (e.g. UTC+2 => 120).
   * Useful for detecting DST transition days.
   *
   * @returns {number} UTC offset in minutes
   */
  getUTCOffset(): number {
    return this.#currentLocalTime().offset;
  }

  /**
   * Primarily for internal use.
   * Checks whether the UTC offset changes during this day, including a change that repeats or skips midnight.
   *
   * @returns {boolean} True when the offset one second before the start of the day differs from the offset at its end
   */
  isDstTransitionDay(): boolean {
    if (this.#zone.kind === 'fixed') {
      // A fixed zone never changes its offset. Only a day that ends past the Date range, or no date at all, reads as a change.
      const local = this.#timestamp + this.#zone.offset(this.#timestamp) * MS_PER_MINUTE;
      return !((Math.floor(local / MS_PER_DAY) + 1) * MS_PER_DAY - 1 <= MAX_TIMESTAMP_MS);
    }
    const start = this.#startOfDay(this.#currentLocalTime());
    return this.#zone.offset(start - MS_PER_SECOND) !== this.#zone.offset(this.#endOfDay(this.#currentLocalTime()));
  }

  /**
   * Returns how many minutes the clock was set back when this instant is the later occurrence of a
   * local time repeated by a backward offset change, such as the end of DST.
   *
   * @returns {number} The backward shift in minutes, or 0 when this local time is not repeated
   */
  getRepeatedTimeShift(): number {
    const time = this.#timestamp;
    const { offset } = this.#currentLocalTime();
    const shift = this.#zone.offset(time - MS_PER_DAY) - offset;
    if (shift <= 0 || this.#zone.offset(time - shift * MS_PER_MINUTE) !== offset + shift) {
      return 0;
    }
    return shift;
  }

  /**
   * Primarily for internal use.
   * Moves the later occurrence of a repeated local time to the last second before the backward offset change.
   *
   * @returns {boolean} True when the date was moved, false when this local time is not repeated
   */
  skipRepeatedTime(): boolean {
    const shift = this.getRepeatedTimeShift();
    if (shift === 0) {
      return false;
    }

    const { offset } = this.#currentLocalTime();
    let earlier = Math.floor((this.#timestamp - shift * MS_PER_MINUTE) / MS_PER_SECOND);
    let later = Math.floor(this.#timestamp / MS_PER_SECOND);
    while (later - earlier > 1) {
      const middle = Math.floor((earlier + later) / 2);
      if (this.#zone.offset(middle * MS_PER_SECOND) === offset) {
        later = middle;
      } else {
        earlier = middle;
      }
    }
    this.#moveTo(earlier * MS_PER_SECOND);
    return true;
  }

  /**
   * Sets the time to the start of the day (00:00:00.000) in the current timezone.
   */
  setStartOfDay(): void {
    this.#moveToKeepingOffset(this.#startOfDay(this.#currentLocalTime()));
  }

  /**
   * Sets the time to the end of the day (23:59:59.999) in the current timezone.
   */
  setEndOfDay(): void {
    this.#moveTo(this.#endOfDay(this.#currentLocalTime()));
  }

  /**
   * Returns the time.
   * @returns {number}
   */
  getTime(): number {
    return this.#timestamp;
  }

  /**
   * Returns the UTC day.
   * @returns {number}
   */
  getUTCDate(): number {
    return new Date(this.#timestamp).getUTCDate();
  }

  /**
   * Returns the UTC year.
   * @returns {number}
   */
  getUTCFullYear(): number {
    return new Date(this.#timestamp).getUTCFullYear();
  }

  /**
   * Returns the UTC day of the week.
   * @returns {number}
   */
  getUTCDay(): number {
    return new Date(this.#timestamp).getUTCDay();
  }

  /**
   * Returns the UTC month.
   * @returns {number}
   */
  getUTCMonth(): number {
    return new Date(this.#timestamp).getUTCMonth();
  }

  /**
   * Returns the UTC hour.
   * @returns {number}
   */
  getUTCHours(): number {
    return new Date(this.#timestamp).getUTCHours();
  }

  /**
   * Returns the UTC minutes.
   * @returns {number}
   */
  getUTCMinutes(): number {
    return new Date(this.#timestamp).getUTCMinutes();
  }

  /**
   * Returns the UTC seconds.
   * @returns {number}
   */
  getUTCSeconds(): number {
    return new Date(this.#timestamp).getUTCSeconds();
  }

  /**
   * Returns the date in UTC as an ISO 8601 string.
   * @returns {string | null} null when the date is invalid
   */
  toISOString(): string | null {
    return Number.isNaN(this.#timestamp) ? null : new Date(this.#timestamp).toISOString();
  }

  /**
   * Returns the date as a JSON string: local time with the offset of the zone.
   * @returns {string | null}
   */
  toJSON(): string | null {
    const { offset, fields } = this.#currentLocalTime();
    // NaN when the timestamp is invalid, or its local time lies outside the range of Date
    if (Number.isNaN(fields.year)) {
      return null;
    }
    const offsetText = this.#zone.kind === 'fixed' && offset === 0 ? 'Z' : formatOffset(offset);
    const date = `${formatYear(fields.year)}-${pad(fields.month)}-${pad(fields.day)}`;
    const time = `${pad(fields.hour)}:${pad(fields.minute)}:${pad(fields.second)}.${pad(fields.millisecond, 3)}`;
    return `${date}T${time}${offsetText}`;
  }

  /**
   * A setter argument: null and undefined leave the field alone, and any
   * other value is converted with Number. A boolean, an empty string, or a result that is not finite throws
   * `Invalid unit value <value>`. A string or an object that converts to a finite number is accepted.
   *
   * @param {unknown} value - The argument as given.
   * @returns {number | null} The number, or null when the argument leaves the field alone.
   * @private
   */
  static #unitValue(value: unknown): number | null {
    if (value === undefined || value === null) {
      return null;
    }
    const numeric = Number(value);
    if (typeof value === 'boolean' || value === '' || !Number.isFinite(numeric)) {
      throw new Error(`Invalid unit value ${value}`);
    }
    return numeric;
  }

  /**
   * Sets one local date or time field. Setting the value the field already has changes nothing.
   *
   * @param {Exclude<keyof LocalDateFields, 'weekday'>} unit - The field to set.
   * @param {unknown} value - The new value.
   * @private
   */
  #set(unit: Exclude<keyof LocalDateFields, 'weekday'>, value: unknown): void {
    const current = this.#currentLocalTime();
    if (current.fields[unit] !== value) {
      const unitValue = CronDate.#unitValue(value);
      this.#moveToKeepingOffset(this.#resolveSet(current, unitValue === null ? {} : { [unit]: unitValue }));
    }
  }

  /**
   * Sets the day.
   * @param d
   */
  setDate(d: number): void {
    this.#set('day', d);
  }

  /**
   * Sets the year.
   * @param y
   */
  setFullYear(y: number): void {
    this.#set('year', y);
  }

  /**
   * Sets the day of the week, within the current ISO week from Monday to Sunday. 0 is the Sunday before that week.
   * @param d
   */
  setDay(d: number): void {
    const current = this.#currentLocalTime();
    const isoWeekday = current.fields.weekday === 0 ? 7 : current.fields.weekday;
    if (isoWeekday === d) {
      return;
    }
    // The argument is checked before it is turned into a day of the month, so a bad value changes nothing.
    const unitValue = CronDate.#unitValue(d);
    const changes = unitValue === null ? {} : { day: current.fields.day + (unitValue - isoWeekday) };
    this.#moveToKeepingOffset(this.#resolveSet(current, changes));
  }

  /**
   * Sets the month.
   * @param m
   */
  setMonth(m: number): void {
    this.#set('month', m + 1);
  }

  /**
   * Sets the hour.
   * @param h
   */
  setHours(h: number): void {
    this.#set('hour', h);
  }

  /**
   * Sets the minutes.
   * @param m
   */
  setMinutes(m: number): void {
    this.#set('minute', m);
  }

  /**
   * Sets the seconds.
   * @param s
   */
  setSeconds(s: number): void {
    this.#set('second', s);
  }

  /**
   * Sets the milliseconds.
   * @param s
   */
  setMilliseconds(s: number): void {
    this.#set('millisecond', s);
  }

  /**
   * Returns the date as a string.
   * @returns {string}
   */
  toString(): string {
    return this.toDate().toString();
  }

  /**
   * Returns the date as a Date object.
   * @returns {Date}
   */
  toDate(): Date {
    return new Date(this.#timestamp);
  }

  /**
   * Returns true if the day is the last day of the month.
   * @returns {boolean}
   */
  isLastDayOfMonth(): boolean {
    const { day, month, year } = this.#currentLocalTime().fields;
    return day === CronDate.#daysIn(year, month);
  }

  /**
   * Returns true if the day is the last weekday of the month.
   * @returns {boolean}
   */
  isLastWeekdayOfMonth(): boolean {
    const { day, month, year } = this.#currentLocalTime().fields;

    // Check if the current day is within 7 days of the end of the month
    return day > CronDate.#daysIn(year, month) - 7;
  }

  /**
   * Returns true if the day is the last business day (Monday to Friday) of
   * the month, as matched by the `LW` day-of-month value.
   * @returns {boolean}
   */
  isLastBusinessDayOfMonth(): boolean {
    const weekday = this.getDay();
    if (weekday === 0 || weekday === 6) {
      return false;
    }

    const { day, month, year } = this.#currentLocalTime().fields;
    const lastDay = CronDate.#daysIn(year, month);

    // Every remaining day of the month after this one must be a weekend day
    for (let offset = 1; day + offset <= lastDay; offset++) {
      const remainingWeekday = (weekday + offset) % 7;
      if (remainingWeekday !== 0 && remainingWeekday !== 6) {
        return false;
      }
    }

    return true;
  }

  /**
   * Primarily for internal use.
   * @param {DateMathOp} op - The operation to perform.
   * @param {TimeUnit} unit - The unit of time to use.
   * @param {number} [hoursLength] - The length of the hours. Used to skip the DST handling when every hour is scheduled.
   */
  applyDateOperation(op: DateMathOp, unit: TimeUnit, hoursLength?: number): void {
    if (unit === TimeUnit.Month || unit === TimeUnit.Day) {
      this.invokeDateOperation(op, unit);
      // The hours a DST change skipped belong to the day that was left
      this.clearDstStart();

      // Stepping forward lands on 00:00, or on the first hour that exists when a DST change skips midnight
      if (op === DateMathOp.Add && hoursLength !== 24 && this.getHours() > 0) {
        this.#dstStart = 0;
        this.#dstStartLandingHour = this.getHours();
      }
      return;
    }

    const previousHour = this.getHours();
    const previousOffset = this.getUTCOffset();
    this.invokeDateOperation(op, unit);
    const currentHour = this.getHours();
    // Wall-clock hours crossed, modular so a step over midnight measures the
    // same as one within the day.
    const advance = (currentHour - previousHour + 24) % 24;

    // advance >= 2: at least one whole wall-clock hour was skipped, which
    // sub-hour shifts and calendar-day jumps must not qualify as.
    if (op === DateMathOp.Add && this.getUTCOffset() > previousOffset && advance >= 2) {
      if (hoursLength !== 24) {
        // First skipped hour, then the hour landed on. Modulo carries a window
        // that starts at 23:00 over midnight.
        this.#dstStart = (previousHour + 1) % 24;
        this.#dstStartLandingHour = currentHour;
      }
    } else if (advance === 0 && this.getMinutes() === 0 && this.getSeconds() === 0) {
      if (hoursLength !== 24) {
        this.dstEnd = currentHour;
      }
    }
  }
}

/** A year as ISO 8601 writes it: four digits, or a sign and six digits outside 0 to 9999. */
function formatYear(year: number): string {
  if (year >= 0 && year <= 9999) {
    return pad(year, 4);
  }
  return `${year < 0 ? '-' : '+'}${pad(Math.abs(year), 6)}`;
}

/** A UTC offset in minutes as +HH:MM. Seconds of an offset are dropped, so -44.5 minutes reads -00:44. */
function formatOffset(offset: number): string {
  const sign = offset >= 0 ? '+' : '-';
  const hours = Math.trunc(Math.abs(offset / 60));
  const minutes = Math.trunc(Math.abs(offset % 60));
  return `${sign}${pad(hours)}:${pad(minutes)}`;
}

function pad(value: number, width = 2): string {
  return String(value).padStart(width, '0');
}

export default CronDate;
