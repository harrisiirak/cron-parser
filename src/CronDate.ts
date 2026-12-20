import { Zone, getZone, resolveLocal } from './utils/zoneOffsets';
import { parseDate } from './utils/parseDate';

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
/** The largest instant a Date can hold, on either side of the epoch. */
const MAX_INSTANT_MS = 8.64e15;

/** Wall-clock fields of an instant. month runs 1 to 12; weekday runs 0 (Sunday) to 6. */
interface WallFields {
  year: number;
  month: number;
  day: number;
  weekday: number;
  hour: number;
  minute: number;
  second: number;
  millisecond: number;
}

/** The zone's offset in minutes at an instant, and the instant's wall-clock fields at that offset. */
interface Snapshot {
  offset: number;
  wall: WallFields;
}

/**
 * CronDate holds a timestamp and the zone it is shown in, and provides a consistent
 * API for working with dates and times in the context of cron.
 */
export class CronDate {
  #timestamp: number;
  #zone: Zone;
  /** Offset and fields at #timestamp. Null until first read, and after every change to #timestamp. */
  #cache: Snapshot | null = null;
  #dstStart: number | null = null;
  #dstStartLandingHour: number | null = null;
  #dstEnd: number | null = null;

  /**
   * Constructs a new CronDate instance.
   * @param {CronDate | Date | number | string} [timestamp] - The timestamp to initialize the CronDate with.
   * @param {string} [tz] - The timezone to use for the CronDate.
   */
  constructor(timestamp?: CronDate | Date | number | string, tz?: string) {
    let zone: Zone | null;
    let instant: number;

    // 0 is the Unix epoch, not a missing timestamp
    if (!timestamp && timestamp !== 0) {
      zone = CronDate.#zoneFor(tz, getZone()!);
      instant = Date.now();
    } else if (timestamp instanceof CronDate) {
      zone = CronDate.#zoneFor(tz, timestamp.#zone);
      instant = timestamp.#timestamp;
      this.#dstStart = timestamp.#dstStart;
      this.#dstStartLandingHour = timestamp.#dstStartLandingHour;
      this.#dstEnd = timestamp.#dstEnd;
    } else {
      zone = getZone(tz);
      instant = zone === null ? NaN : CronDate.#instantOf(timestamp, zone);
    }

    // NaN fails the range test too
    if (zone === null || !(Math.abs(instant) <= MAX_INSTANT_MS)) {
      throw new Error(`CronDate: unhandled timestamp: ${timestamp}`);
    }
    this.#zone = zone;
    this.#timestamp = instant;
  }

  /**
   * The instant a Date, number or date string stands for. A string is read in the
   * zone given, unless it names its own zone or offset.
   * @param {Date | number | string} timestamp
   * @param {Zone} zone - The zone to show the instant in.
   * @returns {number} The instant, or NaN when a string is not a date.
   * @private
   */
  static #instantOf(timestamp: Date | number | string, zone: Zone): number {
    if (timestamp instanceof Date) {
      return timestamp.getTime();
    }
    if (typeof timestamp === 'number') {
      return timestamp;
    }
    return parseDate(timestamp, zone) ?? NaN;
  }

  /**
   * The zone a missing timestamp or a copy is shown in. An empty tz keeps the base zone. A tz spelled
   * like the system zone keeps a system base zone, as the baseline did: the baseline compared zone names
   * and kept the zone when they matched. Under a host zone named UTC that gives +00:00, not Z.
   *
   * @param {string | undefined} tz - The tz given to the constructor.
   * @param {Zone} base - The source's zone, or the system zone for a missing timestamp.
   * @returns {Zone | null} null when tz names no zone.
   * @private
   */
  static #zoneFor(tz: string | undefined, base: Zone): Zone | null {
    if (!tz) {
      return base;
    }
    if (base.kind === 'system' && tz === new Intl.DateTimeFormat().resolvedOptions().timeZone) {
      return base;
    }
    return getZone(tz);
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
   * Resolves a wall-clock time in this zone to an instant. The guess is tried first: a time in
   * a gap moves forward by the gap, and a repeated time follows the offset the guess points at.
   *
   * @param {number} localMs - Wall-clock time as if it were UTC, in milliseconds.
   * @param {number} guessOffsetMs - Offset to try first, in milliseconds.
   * @returns {number} The instant in milliseconds. #moveTo turns one outside the range of Date into NaN.
   * @private
   */
  #fromLocal(localMs: number, guessOffsetMs: number): number {
    return resolveLocal(this.#zone, localMs, guessOffsetMs);
  }

  /**
   * The zone's offset at an instant, in milliseconds.
   *
   * @param {number} ms - Milliseconds since the epoch.
   * @returns {number}
   * @private
   */
  #offsetMs(ms: number): number {
    return this.#zone.offset(ms) * MS_PER_MINUTE;
  }

  /**
   * The zone's offset at an instant, and the instant's wall-clock fields. The fields are read
   * from a Date shifted by the offset, so its UTC getters give the wall clock.
   *
   * @param {number} ms - Milliseconds since the epoch.
   * @returns {Snapshot}
   * @private
   */
  #snapshot(ms: number): Snapshot {
    const offset = this.#zone.offset(ms);
    const wall = new Date(ms + offset * MS_PER_MINUTE);
    return {
      offset,
      wall: {
        year: wall.getUTCFullYear(),
        month: wall.getUTCMonth() + 1,
        day: wall.getUTCDate(),
        weekday: wall.getUTCDay(),
        hour: wall.getUTCHours(),
        minute: wall.getUTCMinutes(),
        second: wall.getUTCSeconds(),
        millisecond: wall.getUTCMilliseconds(),
      },
    };
  }

  /**
   * The snapshot at the current timestamp, read once and kept until the timestamp changes.
   *
   * @returns {Snapshot}
   * @private
   */
  #current(): Snapshot {
    if (this.#cache === null) {
      this.#cache = this.#snapshot(this.#timestamp);
    }
    return this.#cache;
  }

  /**
   * Moves to an instant. Anything outside the range of Date becomes NaN, as it does in Date.
   *
   * @param {number} ms - Milliseconds since the epoch.
   * @private
   */
  #moveTo(ms: number): void {
    this.#timestamp = Math.abs(ms) <= MAX_INSTANT_MS ? ms : NaN;
    this.#cache = null;
  }

  /**
   * The last whole second before a unit boundary.
   *
   * @param {number} boundary - Start of the unit following the one wanted, in milliseconds.
   * @returns {number}
   * @private
   */
  #lastSecondBefore(boundary: number): number {
    return boundary - MS_PER_SECOND;
  }

  /**
   * Truncates to the start of a unit, taken at `ms` and using `ms`'s own offset as the guess. The guess
   * matters: in an ambiguous wall-clock window it selects which of the two occurrences is returned.
   *
   * @param {number} ms - Milliseconds since the epoch.
   * @param {number} unitMs - Unit length: MS_PER_MINUTE, MS_PER_HOUR or MS_PER_DAY.
   * @returns {number}
   * @private
   */
  #startOfLocal(ms: number, unitMs: number): number {
    const offsetMs = this.#offsetMs(ms);
    const local = ms + offsetMs;
    return this.#fromLocal(Math.floor(local / unitMs) * unitMs, offsetMs);
  }

  /**
   * Wall-clock fields to local milliseconds, with the correction for years below 100:
   * `Date.UTC` maps 0-99 onto 1900-1999.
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
  static #fieldsToLocal(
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
   * Replaces some wall-clock fields of an instant and resolves the result in this zone, using the
   * instant's offset as the guess. A month outside 1 to 12 carries into the year. Unless the day is
   * one of the changes, it is clamped to the length of the resulting month.
   *
   * @param {Snapshot} from - The instant whose wall clock is changed.
   * @param {Partial<WallFields>} changes - The fields to replace.
   * @returns {number}
   * @private
   */
  #resolveSet(from: Snapshot, changes: Partial<WallFields>): number {
    const fields = { ...from.wall, ...changes };
    const monthIndex = fields.month - 1;
    const year = fields.year + Math.floor(monthIndex / 12);
    const month0 = ((monthIndex % 12) + 12) % 12;
    const day = changes.day === undefined ? Math.min(fields.day, CronDate.#daysIn(year, month0 + 1)) : fields.day;
    const local = CronDate.#fieldsToLocal(
      year,
      month0,
      day,
      fields.hour,
      fields.minute,
      fields.second,
      fields.millisecond,
    );
    return this.#fromLocal(local, from.offset * MS_PER_MINUTE);
  }

  /**
   * The instant `delta` calendar months from `ms`, keeping the wall clock and clamping an overflowing day.
   *
   * @param {number} ms - Milliseconds since the epoch.
   * @param {number} delta - Months to add; negative subtracts.
   * @returns {number}
   * @private
   */
  #shiftMonth(ms: number, delta: number): number {
    const from = this.#snapshot(ms);
    return this.#resolveSet(from, { month: from.wall.month + delta });
  }

  /**
   * Start of the calendar month of `ms`, using `ms`'s own offset as the guess.
   *
   * @param {number} ms - Milliseconds since the epoch.
   * @returns {number}
   * @private
   */
  #startOfMonth(ms: number): number {
    const from = this.#snapshot(ms);
    const local = CronDate.#fieldsToLocal(from.wall.year, from.wall.month - 1, 1, 0, 0, 0, 0);
    return this.#fromLocal(local, from.offset * MS_PER_MINUTE);
  }

  /**
   * Start of the calendar day of `ms`: the wall clock set to midnight in one step.
   *
   * @param {number} ms - Milliseconds since the epoch.
   * @returns {number}
   * @private
   */
  #startOfDay(ms: number): number {
    return this.#resolveSet(this.#snapshot(ms), { hour: 0, minute: 0, second: 0, millisecond: 0 });
  }

  /**
   * The last millisecond of the calendar day of `ms`: the next day's start, less one millisecond.
   *
   * @param {number} ms - Milliseconds since the epoch.
   * @returns {number}
   * @private
   */
  #endOfDay(ms: number): number {
    const from = this.#snapshot(ms);
    return this.#startOfDay(this.#resolveSet(from, { day: from.wall.day + 1 })) - 1;
  }

  /**
   * Adds one year to the current CronDate.
   */
  addYear(): void {
    const from = this.#current();
    this.#moveTo(this.#resolveSet(from, { year: from.wall.year + 1 }));
  }

  /**
   * Adds one month to the current CronDate.
   */
  addMonth(): void {
    this.#moveTo(this.#startOfMonth(this.#shiftMonth(this.#timestamp, 1)));
  }

  /**
   * Adds one day to the current CronDate.
   */
  addDay(): void {
    const offsetMs = this.#offsetMs(this.#timestamp);
    const shifted = this.#fromLocal(this.#timestamp + offsetMs + MS_PER_DAY, offsetMs);
    this.#moveTo(this.#startOfLocal(shifted, MS_PER_DAY));
  }

  /**
   * Adds one hour to the current CronDate.
   */
  addHour(): void {
    this.#moveTo(this.#startOfLocal(this.#timestamp + MS_PER_HOUR, MS_PER_HOUR));
  }

  /**
   * Adds one minute to the current CronDate.
   */
  addMinute(): void {
    this.#moveTo(this.#startOfLocal(this.#timestamp + MS_PER_MINUTE, MS_PER_MINUTE));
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
    const from = this.#current();
    this.#moveTo(this.#resolveSet(from, { year: from.wall.year - 1 }));
  }

  /**
   * Subtracts one month from the current CronDate, landing on the last second
   * of the preceding month. The shift back and forward is load-bearing: each
   * step's offset is the next step's guess, which selects the correct
   * occurrence at an ambiguous month boundary.
   */
  subtractMonth(): void {
    const back = this.#shiftMonth(this.#timestamp, -1);
    const startOfThisMonth = this.#startOfMonth(this.#shiftMonth(back, 1));
    this.#moveTo(this.#lastSecondBefore(startOfThisMonth));
  }

  /**
   * Subtracts one day from the current CronDate.
   * If the day is 1, it will subtract one month instead.
   * Steps back from the start of the current day, so a DST gap late on the previous day
   * cannot roll the result forward into the current day again. When a fall-back repeats
   * midnight, it steps back once more from the earlier occurrence.
   */
  subtractDay(): void {
    const day = this.#current().wall.day;
    let result = this.#lastSecondBefore(this.#startOfLocal(this.#timestamp, MS_PER_DAY));
    if (this.#snapshot(result).wall.day === day) {
      result = this.#lastSecondBefore(this.#startOfLocal(result, MS_PER_DAY));
    }
    this.#moveTo(result);
  }

  /**
   * Subtracts one hour from the current CronDate.
   * If the hour is 0, it will subtract one day instead.
   */
  subtractHour(): void {
    this.#moveTo(this.#lastSecondBefore(this.#startOfLocal(this.#timestamp, MS_PER_HOUR)));
  }

  /**
   * Subtracts one minute from the current CronDate.
   * If the minute is 0, it will subtract one hour instead.
   */
  subtractMinute(): void {
    this.#moveTo(this.#lastSecondBefore(this.#startOfLocal(this.#timestamp, MS_PER_MINUTE)));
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
    return this.#current().wall.day;
  }

  /**
   * Returns the year.
   * @returns {number}
   */
  getFullYear(): number {
    return this.#current().wall.year;
  }

  /**
   * Returns the day of the week.
   * @returns {number}
   */
  getDay(): number {
    return this.#current().wall.weekday;
  }

  /**
   * Returns the month.
   * @returns {number}
   */
  getMonth(): number {
    return this.#current().wall.month - 1;
  }

  /**
   * Returns the hour.
   * @returns {number}
   */
  getHours(): number {
    return this.#current().wall.hour;
  }

  /**
   * Returns the minutes.
   * @returns {number}
   */
  getMinutes(): number {
    return this.#current().wall.minute;
  }

  /**
   * Returns the seconds.
   * @returns {number}
   */
  getSeconds(): number {
    return this.#current().wall.second;
  }

  /**
   * Returns the milliseconds.
   * @returns {number}
   */
  getMilliseconds(): number {
    return this.#current().wall.millisecond;
  }

  /**
   * Returns the timezone offset from UTC in minutes (e.g. UTC+2 => 120).
   * Useful for detecting DST transition days.
   *
   * @returns {number} UTC offset in minutes
   */
  getUTCOffset(): number {
    return this.#current().offset;
  }

  /**
   * Primarily for internal use.
   * Checks whether the UTC offset changes during this day, including a change that repeats or skips midnight.
   *
   * @returns {boolean} True when the offset one second before the start of the day differs from the offset at its end
   */
  isDstTransitionDay(): boolean {
    const start = this.#startOfDay(this.#timestamp);
    return this.#zone.offset(start - MS_PER_SECOND) !== this.#zone.offset(this.#endOfDay(this.#timestamp));
  }

  /**
   * Returns how many minutes the clock was set back when this instant is the later occurrence of a
   * local time repeated by a backward offset change, such as the end of DST.
   *
   * @returns {number} The backward shift in minutes, or 0 when this local time is not repeated
   */
  getRepeatedTimeShift(): number {
    const time = this.#timestamp;
    const { offset } = this.#current();
    const shift = this.#zone.offset(time - 86_400_000) - offset;
    if (shift <= 0 || this.#zone.offset(time - shift * 60_000) !== offset + shift) {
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

    const { offset } = this.#current();
    let earlier = Math.floor((this.#timestamp - shift * 60_000) / 1000);
    let later = Math.floor(this.#timestamp / 1000);
    while (later - earlier > 1) {
      const middle = Math.floor((earlier + later) / 2);
      if (this.#zone.offset(middle * 1000) === offset) {
        later = middle;
      } else {
        earlier = middle;
      }
    }
    this.#moveTo(earlier * 1000);
    return true;
  }

  /**
   * Sets the time to the start of the day (00:00:00.000) in the current timezone.
   */
  setStartOfDay(): void {
    this.#moveTo(this.#startOfDay(this.#timestamp));
  }

  /**
   * Sets the time to the end of the day (23:59:59.999) in the current timezone.
   */
  setEndOfDay(): void {
    this.#moveTo(this.#endOfDay(this.#timestamp));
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
    return this.#getUTC().getUTCDate();
  }

  /**
   * Returns the UTC year.
   * @returns {number}
   */
  getUTCFullYear(): number {
    return this.#getUTC().getUTCFullYear();
  }

  /**
   * Returns the UTC day of the week.
   * @returns {number}
   */
  getUTCDay(): number {
    return this.#getUTC().getUTCDay();
  }

  /**
   * Returns the UTC month.
   * @returns {number}
   */
  getUTCMonth(): number {
    return this.#getUTC().getUTCMonth();
  }

  /**
   * Returns the UTC hour.
   * @returns {number}
   */
  getUTCHours(): number {
    return this.#getUTC().getUTCHours();
  }

  /**
   * Returns the UTC minutes.
   * @returns {number}
   */
  getUTCMinutes(): number {
    return this.#getUTC().getUTCMinutes();
  }

  /**
   * Returns the UTC seconds.
   * @returns {number}
   */
  getUTCSeconds(): number {
    return this.#getUTC().getUTCSeconds();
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
    const { offset, wall } = this.#current();
    // NaN when the instant is invalid, or its wall clock lies outside the range of Date
    if (Number.isNaN(wall.year)) {
      return null;
    }
    const offsetText = this.#zone.kind === 'fixed' && offset === 0 ? 'Z' : formatOffset(offset);
    const date = `${formatYear(wall.year)}-${pad(wall.month)}-${pad(wall.day)}`;
    const time = `${pad(wall.hour)}:${pad(wall.minute)}:${pad(wall.second)}.${pad(wall.millisecond, 3)}`;
    return `${date}T${time}${offsetText}`;
  }

  /**
   * Sets one wall-clock field. Setting the value the field already has changes nothing. Anything that is
   * not a finite number throws, as on the baseline.
   *
   * @param {keyof WallFields} unit - The field to set.
   * @param {number} value - The new value.
   * @private
   */
  #set(unit: keyof WallFields, value: number): void {
    if (!Number.isFinite(value)) {
      throw new Error(`Invalid unit value ${value}`);
    }
    const current = this.#current();
    if (current.wall[unit] !== value) {
      this.#moveTo(this.#resolveSet(current, { [unit]: value }));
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
    const { day, weekday } = this.#current().wall;
    const isoWeekday = weekday === 0 ? 7 : weekday;
    this.#set('day', day + (d - isoWeekday));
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
    const { day, month, year } = this.#current().wall;

    // Special handling for February in leap years
    if (month === 2) {
      const isLeap = CronDate.#isLeapYear(year);
      return day === DAYS_IN_MONTH[month - 1] - (isLeap ? 0 : 1);
    }

    // For other months, check against the static map
    return day === DAYS_IN_MONTH[month - 1];
  }

  /**
   * Returns true if the day is the last weekday of the month.
   * @returns {boolean}
   */
  isLastWeekdayOfMonth(): boolean {
    const { day, month, year } = this.#current().wall;

    // Get the last day of the current month
    let lastDay: number;
    if (month === 2) {
      // Special handling for February
      lastDay = DAYS_IN_MONTH[month - 1] - (CronDate.#isLeapYear(year) ? 0 : 1);
    } else {
      lastDay = DAYS_IN_MONTH[month - 1];
    }

    // Check if the current day is within 7 days of the end of the month
    return day > lastDay - 7;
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

    const { day, month, year } = this.#current().wall;
    let lastDay: number;
    if (month === 2) {
      lastDay = DAYS_IN_MONTH[month - 1] - (CronDate.#isLeapYear(year) ? 0 : 1);
    } else {
      lastDay = DAYS_IN_MONTH[month - 1];
    }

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

  /**
   * Returns the UTC date.
   * @private
   * @returns {Date}
   */
  #getUTC(): Date {
    return new Date(this.#timestamp);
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
