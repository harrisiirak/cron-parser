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

/** Local UTC offset in minutes and the corresponding local date and time fields. */
interface LocalTime {
  offset: number;
  fields: LocalDateFields;
}

/**
 * CronDate holds a timestamp and the zone it is shown in, and provides a consistent
 * API for working with dates and times in the context of cron.
 */
export class CronDate {
  #timestamp: number;
  #zone: TimeZone;
  #localTimeCache: LocalTime | null = null;
  #dstStart: number | null = null;
  #dstStartLandingHour: number | null = null;
  #dstEnd: number | null = null;

  /**
   * Constructs a new CronDate instance.
   * @param {CronDate | Date | number | string} [timestamp] - The timestamp to initialize the CronDate with.
   * @param {string} [tz] - The timezone to use for the CronDate.
   */
  constructor(timestamp?: CronDate | Date | number | string, tz?: string) {
    let zone: TimeZone | null = null;
    let timestampMs = NaN;
    let localTimeCache: LocalTime | null = null;

    // 0 is the Unix epoch, not a missing timestamp
    if (!timestamp && timestamp !== 0) {
      zone = CronDate.#resolveZone(tz, TimeZone.system);
      timestampMs = Date.now();
    } else if (timestamp instanceof CronDate) {
      zone = CronDate.#resolveZone(tz, timestamp.#zone);
      timestampMs = timestamp.#timestamp;
      // A copy into the source's own zone keeps the offset the source holds.
      localTimeCache = zone === timestamp.#zone ? timestamp.#getLocalTime() : null;
      this.#dstStart = timestamp.#dstStart;
      this.#dstStartLandingHour = timestamp.#dstStartLandingHour;
      this.#dstEnd = timestamp.#dstEnd;
    } else {
      const targetZone = TimeZone.from(tz);
      if (targetZone !== null) {
        const resolved = CronDate.#resolveTimestamp(timestamp, targetZone);
        zone = resolved.zone;
        timestampMs = resolved.timestamp;
        localTimeCache = resolved.localTime;
      }
    }

    if (zone === null || !CronDate.#isTimestampInRange(timestampMs, zone)) {
      throw new Error(`CronDate: unhandled timestamp: ${timestamp}`);
    }
    this.#zone = zone;
    this.#timestamp = timestampMs;
    this.#localTimeCache = localTimeCache;
  }

  /**
   * Checks whether a UTC timestamp and its local time in the given zone fall within the Date range.
   *
   * @param {number} timestampMs - UTC timestamp in milliseconds
   * @param {TimeZone} zone - Time zone used to compute local time
   * @returns {boolean}
   * @private
   */
  static #isTimestampInRange(timestampMs: number, zone: TimeZone): boolean {
    if (!(Math.abs(timestampMs) <= MAX_TIMESTAMP_MS)) {
      return false;
    }
    // Only instants within 5 days of the range ends can overflow local time (max zone offset is UTC+99:99)
    if (Math.abs(timestampMs) <= MAX_TIMESTAMP_MS - 5 * MS_PER_DAY) {
      return true;
    }
    return Math.abs(timestampMs + zone.offset(timestampMs) * MS_PER_MINUTE) <= MAX_TIMESTAMP_MS;
  }

  /**
   * Resolves a Date, numeric timestamp, or date string into its UTC timestamp, display zone,
   * and optional cached local time.
   *
   * @param {Date | number | string} timestamp - Input value to resolve
   * @param {TimeZone} targetZone - Default display zone
   * @returns {{ timestamp: number; zone: TimeZone; localTime: LocalTime | null }}
   * @private
   */
  static #resolveTimestamp(
    timestamp: Date | number | string,
    targetZone: TimeZone,
  ): { timestamp: number; zone: TimeZone; localTime: LocalTime | null } {
    if (timestamp instanceof Date) {
      return { timestamp: timestamp.valueOf(), zone: targetZone, localTime: null };
    }
    if (typeof timestamp === 'number') {
      return { timestamp: Math.trunc(timestamp), zone: targetZone, localTime: null };
    }
    const parsed = DateParser.parse(timestamp, targetZone);
    if (parsed === null) {
      return { timestamp: NaN, zone: targetZone, localTime: null };
    }
    if (parsed.zone.equals(targetZone)) {
      return {
        timestamp: parsed.timestamp,
        zone: parsed.zone,
        localTime: CronDate.#toLocalTime(parsed.timestamp, parsed.offset),
      };
    }
    return { timestamp: parsed.timestamp, zone: targetZone, localTime: null };
  }

  /**
   * Resolves the display zone when copying or defaulting to the current time, keeping the fallback zone
   * instance when `tz` is omitted or equivalent.
   *
   * @param {string | undefined} tz - Timezone identifier passed to the constructor
   * @param {TimeZone} fallbackZone - Source zone or system zone
   * @returns {TimeZone | null} Null when `tz` is unrecognized
   * @private
   */
  static #resolveZone(tz: string | undefined, fallbackZone: TimeZone): TimeZone | null {
    if (!tz) {
      return fallbackZone;
    }
    if (fallbackZone.kind === 'system' && tz === new Intl.DateTimeFormat().resolvedOptions().timeZone) {
      return fallbackZone;
    }
    const resolved = TimeZone.from(tz);
    return resolved !== null && resolved.equals(fallbackZone) ? fallbackZone : resolved;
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
   * Returns the zone's UTC offset at `ms`, in milliseconds.
   *
   * @param {number} ms - UTC timestamp in milliseconds
   * @returns {number}
   * @private
   */
  #getOffsetMs(ms: number): number {
    return this.#zone.offset(ms) * MS_PER_MINUTE;
  }

  /**
   * Computes this zone's offset and local date fields at `ms`.
   *
   * @param {number} ms - UTC timestamp in milliseconds
   * @returns {LocalTime}
   * @private
   */
  #getLocalTimeAt(ms: number): LocalTime {
    return CronDate.#toLocalTime(ms, this.#zone.offset(ms));
  }

  /**
   * Converts a UTC timestamp and offset (in minutes east of UTC) to local date and time fields.
   *
   * @param {number} ms - UTC timestamp in milliseconds
   * @param {number} offset - UTC offset in minutes
   * @returns {LocalTime}
   * @private
   */
  static #toLocalTime(ms: number, offset: number): LocalTime {
    const shifted = new Date(ms + offset * MS_PER_MINUTE);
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
   * Returns the cached local time for `#timestamp`, computing it on demand.
   *
   * @returns {LocalTime}
   * @private
   */
  #getLocalTime(): LocalTime {
    if (this.#localTimeCache === null) {
      this.#localTimeCache = this.#getLocalTimeAt(this.#timestamp);
    }
    return this.#localTimeCache;
  }

  /**
   * Returns `ms` when both it and its local time are within the Date range, otherwise NaN.
   *
   * @param {number} ms - UTC timestamp in milliseconds
   * @returns {number}
   * @private
   */
  #toValidTimestamp(ms: number): number {
    return CronDate.#isTimestampInRange(ms, this.#zone) ? ms : NaN;
  }

  /**
   * Sets the UTC timestamp (or NaN if out of range) and invalidates the local time cache.
   *
   * @param {number} ms - UTC timestamp in milliseconds
   * @private
   */
  #setTimestamp(ms: number): void {
    this.#timestamp = this.#toValidTimestamp(ms);
    this.#localTimeCache = null;
  }

  /**
   * Sets the UTC timestamp (or NaN if out of range), keeping the cached offset when unchanged.
   *
   * @param {number} ms - UTC timestamp in milliseconds
   * @private
   */
  #setTimestampKeepingOffset(ms: number): void {
    const next = this.#toValidTimestamp(ms);
    if (next !== this.#timestamp) {
      this.#localTimeCache = null;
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
   * Start of the minute, hour, day or month that `ms` is in, using `offsetMs` as the initial offset estimate.
   *
   * @param {number} ms - UTC timestamp in milliseconds
   * @param {StartUnit} unit - Minute, hour, day or month
   * @param {number} [offsetMs] - Initial offset estimate in milliseconds
   * @returns {number}
   * @private
   */
  #startOf(ms: number, unit: StartUnit, offsetMs: number = this.#getOffsetMs(ms)): number {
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
   * Converts local date and time fields to local milliseconds, preserving years 0 to 99.
   *
   * @param {number} year - Full year, may be negative or below 100
   * @param {number} month0 - Zero-based month
   * @param {number} day - Day of month
   * @param {number} hour - Hour of day
   * @param {number} minute - Minute of hour
   * @param {number} second - Second of minute
   * @param {number} ms - Milliseconds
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
   * Returns the number of days in the given 1-based month.
   *
   * @param {number} year - Full year (used for February leap-year check)
   * @param {number} month - One-based month (1-12)
   * @returns {number}
   * @private
   */
  static #getDaysInMonth(year: number, month: number): number {
    if (month === 2) {
      return CronDate.#isLeapYear(year) ? 29 : 28;
    }
    return DAYS_IN_MONTH[month - 1];
  }

  /**
   * Applies partial field overrides to `baseFields` and returns the resulting local timestamp,
   * carrying overflowing months into the year and clamping the day when not explicitly overridden.
   *
   * @param {LocalDateFields} baseFields - Base local date and time fields
   * @param {Partial<LocalDateFields>} overrides - Fields to replace
   * @returns {number}
   * @private
   */
  static #buildLocalTimestamp(baseFields: LocalDateFields, overrides: Partial<LocalDateFields>): number {
    const fields = { ...baseFields, ...overrides };
    const monthIndex = fields.month - 1;
    const year = fields.year + Math.floor(monthIndex / 12);
    const month0 = ((monthIndex % 12) + 12) % 12;
    const day =
      overrides.day === undefined ? Math.min(fields.day, CronDate.#getDaysInMonth(year, month0 + 1)) : fields.day;
    return CronDate.#toLocalTimestamp(year, month0, day, fields.hour, fields.minute, fields.second, fields.millisecond);
  }

  /**
   * Applies optional local field overrides to `localTime` and resolves the result to a UTC timestamp
   * using `localTime.offset` as the initial offset estimate.
   *
   * @param {LocalTime} localTime - Base local time
   * @param {Partial<LocalDateFields>} [overrides] - Fields to replace
   * @returns {number}
   * @private
   */
  #resolveLocalTime(localTime: LocalTime, overrides: Partial<LocalDateFields> = {}): number {
    return this.#zone.resolveLocalTime(CronDate.#buildLocalTimestamp(localTime.fields, overrides), localTime.offset)
      .timestamp;
  }

  /**
   * Adds `months` calendar months to `localTime` (negative subtracts) and converts the result to a UTC timestamp.
   *
   * @param {LocalTime} localTime - Base local time
   * @param {number} months - Months to add (negative subtracts)
   * @returns {number}
   * @private
   */
  #addMonths(localTime: LocalTime, months: number): number {
    return this.#zone.toUtcTimestamp(
      CronDate.#buildLocalTimestamp(localTime.fields, { month: localTime.fields.month + months }),
      localTime.offset * MS_PER_MINUTE,
    );
  }

  /**
   * Returns the UTC timestamp for the start of `localTime`'s calendar day (`00:00:00.000`, or the first
   * existing local time when midnight is skipped by DST).
   *
   * @param {LocalTime} localTime - Local time whose day start is computed
   * @returns {number}
   * @private
   */
  #getStartOfDay(localTime: LocalTime): number {
    return this.#resolveLocalTime(localTime, { hour: 0, minute: 0, second: 0, millisecond: 0 });
  }

  /**
   * Returns the UTC timestamp for the last millisecond of `localTime`'s calendar day
   * (one millisecond before the next day's local start, handling DST transitions at midnight).
   *
   * @param {LocalTime} localTime - Local time whose day end is computed
   * @returns {number}
   * @private
   */
  #getEndOfDay(localTime: LocalTime): number {
    const nextDayMs = this.#resolveLocalTime(localTime, { day: localTime.fields.day + 1 });
    const nextDayStart = this.#getStartOfDay(this.#getLocalTimeAt(nextDayMs));
    const nextDay = this.#getLocalTimeAt(nextDayStart);
    return this.#resolveLocalTime(nextDay) - 1;
  }

  /**
   * Adds one year to the current CronDate.
   */
  addYear(): void {
    const localTime = this.#getLocalTime();
    this.#setTimestampKeepingOffset(this.#resolveLocalTime(localTime, { year: localTime.fields.year + 1 }));
  }

  /**
   * Adds one month to the current CronDate.
   */
  addMonth(): void {
    this.#setTimestamp(this.#startOf(this.#addMonths(this.#getLocalTime(), 1), TimeUnit.Month));
  }

  /**
   * Adds one day to the current CronDate.
   */
  addDay(): void {
    const offsetMs = this.#getLocalTime().offset * MS_PER_MINUTE;
    const shifted = this.#zone.toUtcTimestamp(this.#timestamp + offsetMs + MS_PER_DAY, offsetMs);
    this.#setTimestamp(this.#startOf(shifted, TimeUnit.Day));
  }

  /**
   * Adds one hour to the current CronDate.
   */
  addHour(): void {
    this.#setTimestamp(this.#startOf(this.#timestamp + MS_PER_HOUR, TimeUnit.Hour));
  }

  /**
   * Adds one minute to the current CronDate.
   */
  addMinute(): void {
    this.#setTimestamp(this.#startOf(this.#timestamp + MS_PER_MINUTE, TimeUnit.Minute));
  }

  /**
   * Adds one second to the current CronDate.
   */
  addSecond(): void {
    this.#setTimestamp(this.#timestamp + MS_PER_SECOND);
  }

  /**
   * Subtracts one year from the current CronDate.
   */
  subtractYear(): void {
    const localTime = this.#getLocalTime();
    this.#setTimestampKeepingOffset(this.#resolveLocalTime(localTime, { year: localTime.fields.year - 1 }));
  }

  /**
   * Subtracts one month from the current CronDate, landing on the last second
   * of the preceding month. The shift back and forward is load-bearing: each
   * step's offset is the next step's guess, which selects the correct
   * occurrence at an ambiguous month boundary.
   */
  subtractMonth(): void {
    const back = this.#addMonths(this.#getLocalTime(), -1);
    const startOfThisMonth = this.#startOf(this.#addMonths(this.#getLocalTimeAt(back), 1), TimeUnit.Month);
    this.#setTimestamp(this.#endOfPrevious(startOfThisMonth));
  }

  /**
   * Subtracts one day from the current CronDate.
   * If the day is 1, it will subtract one month instead.
   * Steps back from the start of the current day, so a DST gap late on the previous day
   * cannot roll the result forward into the current day again. When a fall-back repeats
   * midnight, it steps back once more from the earlier occurrence.
   */
  subtractDay(): void {
    const day = this.#getLocalTime().fields.day;
    let result = this.#endOfPrevious(
      this.#startOf(this.#timestamp, TimeUnit.Day, this.#getLocalTime().offset * MS_PER_MINUTE),
    );
    if (this.#getLocalTimeAt(result).fields.day === day) {
      result = this.#endOfPrevious(this.#startOf(result, TimeUnit.Day));
    }
    this.#setTimestamp(result);
  }

  /**
   * Subtracts one hour from the current CronDate.
   * If the hour is 0, it will subtract one day instead.
   */
  subtractHour(): void {
    this.#setTimestamp(
      this.#endOfPrevious(this.#startOf(this.#timestamp, TimeUnit.Hour, this.#getLocalTime().offset * MS_PER_MINUTE)),
    );
  }

  /**
   * Subtracts one minute from the current CronDate.
   * If the minute is 0, it will subtract one hour instead.
   */
  subtractMinute(): void {
    this.#setTimestamp(
      this.#endOfPrevious(this.#startOf(this.#timestamp, TimeUnit.Minute, this.#getLocalTime().offset * MS_PER_MINUTE)),
    );
  }

  /**
   * Subtracts one second from the current CronDate.
   * If the second is 0, it will subtract one minute instead.
   */
  subtractSecond(): void {
    this.#setTimestamp(this.#timestamp - MS_PER_SECOND);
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
    return this.#getLocalTime().fields.day;
  }

  /**
   * Returns the year.
   * @returns {number}
   */
  getFullYear(): number {
    return this.#getLocalTime().fields.year;
  }

  /**
   * Returns the day of the week.
   * @returns {number}
   */
  getDay(): number {
    return this.#getLocalTime().fields.weekday;
  }

  /**
   * Returns the month.
   * @returns {number}
   */
  getMonth(): number {
    return this.#getLocalTime().fields.month - 1;
  }

  /**
   * Returns the hour.
   * @returns {number}
   */
  getHours(): number {
    return this.#getLocalTime().fields.hour;
  }

  /**
   * Returns the minutes.
   * @returns {number}
   */
  getMinutes(): number {
    return this.#getLocalTime().fields.minute;
  }

  /**
   * Returns the seconds.
   * @returns {number}
   */
  getSeconds(): number {
    return this.#getLocalTime().fields.second;
  }

  /**
   * Returns the milliseconds.
   * @returns {number}
   */
  getMilliseconds(): number {
    return this.#getLocalTime().fields.millisecond;
  }

  /**
   * Returns the timezone offset from UTC in minutes (e.g. UTC+2 => 120).
   * Useful for detecting DST transition days.
   *
   * @returns {number} UTC offset in minutes
   */
  getUTCOffset(): number {
    return this.#getLocalTime().offset;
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
    const localTime = this.#getLocalTime();
    const start = this.#getStartOfDay(localTime);
    return this.#zone.offset(start - MS_PER_SECOND) !== this.#zone.offset(this.#getEndOfDay(localTime));
  }

  /**
   * Returns how many minutes the clock was set back when this instant is the later occurrence of a
   * local time repeated by a backward offset change, such as the end of DST.
   *
   * @returns {number} The backward shift in minutes, or 0 when this local time is not repeated
   */
  getRepeatedTimeShift(): number {
    const time = this.#timestamp;
    const { offset } = this.#getLocalTime();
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

    const { offset } = this.#getLocalTime();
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
    this.#setTimestamp(earlier * MS_PER_SECOND);
    return true;
  }

  /**
   * Sets the time to the start of the day (00:00:00.000) in the current timezone.
   */
  setStartOfDay(): void {
    this.#setTimestampKeepingOffset(this.#getStartOfDay(this.#getLocalTime()));
  }

  /**
   * Sets the time to the end of the day (23:59:59.999) in the current timezone.
   */
  setEndOfDay(): void {
    this.#setTimestamp(this.#getEndOfDay(this.#getLocalTime()));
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
    const { offset, fields } = this.#getLocalTime();
    // NaN when the timestamp is invalid, or its local time lies outside the range of Date
    if (Number.isNaN(fields.year)) {
      return null;
    }
    const offsetText = this.#zone.kind === 'fixed' && offset === 0 ? 'Z' : formatOffset(offset);
    const date = `${formatYear(fields.year)}-${padZero(fields.month)}-${padZero(fields.day)}`;
    const time = `${padZero(fields.hour)}:${padZero(fields.minute)}:${padZero(fields.second)}.${padZero(fields.millisecond, 3)}`;
    return `${date}T${time}${offsetText}`;
  }

  /**
   * Parses and validates a setter argument: null/undefined returns null (no-op),
   * finite numeric values are returned as numbers, and invalid values throw.
   *
   * @param {unknown} value - Setter argument to validate
   * @returns {number | null}
   * @private
   */
  static #parseUnitValue(value: unknown): number | null {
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
    const current = this.#getLocalTime();
    if (current.fields[unit] !== value) {
      const unitValue = CronDate.#parseUnitValue(value);
      this.#setTimestampKeepingOffset(this.#resolveLocalTime(current, unitValue === null ? {} : { [unit]: unitValue }));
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
    const current = this.#getLocalTime();
    const isoWeekday = current.fields.weekday === 0 ? 7 : current.fields.weekday;
    if (isoWeekday === d) {
      return;
    }
    // Validate before computing day-of-month so invalid values leave the date unchanged
    const unitValue = CronDate.#parseUnitValue(d);
    const changes = unitValue === null ? {} : { day: current.fields.day + (unitValue - isoWeekday) };
    this.#setTimestampKeepingOffset(this.#resolveLocalTime(current, changes));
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
    const { day, month, year } = this.#getLocalTime().fields;
    return day === CronDate.#getDaysInMonth(year, month);
  }

  /**
   * Returns true if the day is the last weekday of the month.
   * @returns {boolean}
   */
  isLastWeekdayOfMonth(): boolean {
    const { day, month, year } = this.#getLocalTime().fields;

    // Check if the current day is within 7 days of the end of the month
    return day > CronDate.#getDaysInMonth(year, month) - 7;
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

    const { day, month, year } = this.#getLocalTime().fields;
    const lastDay = CronDate.#getDaysInMonth(year, month);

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
    return padZero(year, 4);
  }
  return `${year < 0 ? '-' : '+'}${padZero(Math.abs(year), 6)}`;
}

/** A UTC offset in minutes as +HH:MM. Seconds of an offset are dropped, so -44.5 minutes reads -00:44. */
function formatOffset(offset: number): string {
  const sign = offset >= 0 ? '+' : '-';
  const hours = Math.trunc(Math.abs(offset / 60));
  const minutes = Math.trunc(Math.abs(offset % 60));
  return `${sign}${padZero(hours)}:${padZero(minutes)}`;
}

function padZero(value: number, width = 2): string {
  return String(value).padStart(width, '0');
}

export default CronDate;
