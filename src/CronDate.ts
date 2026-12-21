import { Zone, fixOffset, getZone, resolveLocal, sameZone } from './utils/zoneOffsets';
import { parseZonedDate } from './utils/parseDate';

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
    let stored: Snapshot | null = null;

    // 0 is the Unix epoch, not a missing timestamp
    if (!timestamp && timestamp !== 0) {
      zone = CronDate.#zoneFor(tz, getZone()!);
      instant = Date.now();
    } else if (timestamp instanceof CronDate) {
      zone = CronDate.#zoneFor(tz, timestamp.#zone);
      instant = timestamp.#timestamp;
      // A copy into the source's own zone keeps the offset its source holds, as the baseline's copy did.
      stored = zone === timestamp.#zone ? timestamp.#current() : null;
      this.#dstStart = timestamp.#dstStart;
      this.#dstStartLandingHour = timestamp.#dstStartLandingHour;
      this.#dstEnd = timestamp.#dstEnd;
    } else {
      const requested = getZone(tz);
      const read = requested === null ? null : CronDate.#readOf(timestamp, requested);
      zone = read === null ? null : read.zone;
      instant = read === null ? NaN : read.instant;
      stored = read === null ? null : read.stored;
    }

    // NaN fails the range test too
    if (zone === null || !(Math.abs(instant) <= MAX_INSTANT_MS)) {
      throw new Error(`CronDate: unhandled timestamp: ${timestamp}`);
    }
    this.#zone = zone;
    this.#timestamp = instant;
    this.#cache = stored;
  }

  /**
   * The instant a Date, number or date string stands for, the zone it is shown in, and the snapshot a string
   * keeps. A string is read in the zone given, unless it names its own zone or offset. When that zone equals the
   * zone given, the string keeps it, and the offset the parse settled on; otherwise the zone given is shown, as
   * the baseline's setZone did.
   *
   * @param {Date | number | string} timestamp
   * @param {Zone} requested - The zone the constructor was given.
   * @returns {{instant: number, zone: Zone, stored: Snapshot | null}} NaN as the instant when a string is not a date.
   * @private
   */
  static #readOf(
    timestamp: Date | number | string,
    requested: Zone,
  ): { instant: number; zone: Zone; stored: Snapshot | null } {
    if (timestamp instanceof Date) {
      return { instant: timestamp.valueOf(), zone: requested, stored: null };
    }
    if (typeof timestamp === 'number') {
      return { instant: timestamp, zone: requested, stored: null };
    }
    const parsed = parseZonedDate(timestamp, requested);
    if (parsed === null) {
      return { instant: NaN, zone: requested, stored: null };
    }
    if (sameZone(parsed.zone, requested)) {
      return {
        instant: parsed.instant,
        zone: parsed.zone,
        stored: CronDate.#wallSnapshot(parsed.instant, parsed.offset),
      };
    }
    return { instant: parsed.instant, zone: requested, stored: null };
  }

  /**
   * The zone a missing timestamp or a copy is shown in. An empty tz keeps the base zone. A tz naming the
   * host's own zone keeps a system base zone, so a UTC host prints +00:00, not Z. Any other tz equal to the
   * base zone also keeps the base object, as the baseline's setZone kept its DateTime, so a negative zero stays.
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
    const next = getZone(tz);
    return next !== null && sameZone(next, base) ? base : next;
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
    return CronDate.#wallSnapshot(ms, this.#zone.offset(ms));
  }

  /**
   * An instant with the offset given and the wall clock that offset makes. The offset is multiplied by 60 and
   * then by 1000, the order the baseline's calendar conversion used.
   *
   * @param {number} ms - Milliseconds since the epoch.
   * @param {number} offset - Minutes east of UTC.
   * @returns {Snapshot}
   * @private
   */
  static #wallSnapshot(ms: number, offset: number): Snapshot {
    const wall = new Date(ms + offset * 60 * 1000);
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
   * Moves to an instant the way the baseline's set, plus and minus did: the offset is read from the zone,
   * except that an instant equal to the current one keeps the offset the current date holds.
   *
   * @param {number} ms - Milliseconds since the epoch.
   * @private
   */
  #moveToKeepingOffset(ms: number): void {
    const next = Math.abs(ms) <= MAX_INSTANT_MS ? ms : NaN;
    if (next !== this.#timestamp) {
      this.#cache = null;
    }
    this.#timestamp = next;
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
   * Truncates to the start of a unit, taken at `ms` and using `offsetMs` as the guess. The guess matters: in an
   * ambiguous wall-clock window it selects which of the two occurrences is returned. The offset defaults to the
   * zone's offset at `ms`; the current instant passes the offset it holds.
   *
   * @param {number} ms - Milliseconds since the epoch.
   * @param {number} unitMs - Unit length: MS_PER_MINUTE, MS_PER_HOUR or MS_PER_DAY.
   * @param {number} [offsetMs] - The guessed offset in milliseconds.
   * @returns {number}
   * @private
   */
  #startOfLocal(ms: number, unitMs: number, offsetMs: number = this.#offsetMs(ms)): number {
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
   * Local milliseconds of a snapshot with some wall-clock fields replaced. A month outside 1 to 12 carries
   * into the year. Unless the day is one of the changes, it is clamped to the length of the resulting month.
   *
   * @param {Snapshot} from - The instant whose wall clock is changed.
   * @param {Partial<WallFields>} changes - The fields to replace.
   * @returns {number}
   * @private
   */
  static #localOf(from: Snapshot, changes: Partial<WallFields>): number {
    const fields = { ...from.wall, ...changes };
    const monthIndex = fields.month - 1;
    const year = fields.year + Math.floor(monthIndex / 12);
    const month0 = ((monthIndex % 12) + 12) % 12;
    const day = changes.day === undefined ? Math.min(fields.day, CronDate.#daysIn(year, month0 + 1)) : fields.day;
    return CronDate.#fieldsToLocal(year, month0, day, fields.hour, fields.minute, fields.second, fields.millisecond);
  }

  /**
   * Replaces some wall-clock fields of an instant and resolves the result the way the setters and the
   * year steps do, using the instant's offset as the guess.
   *
   * @param {Snapshot} from - The instant whose wall clock is changed.
   * @param {Partial<WallFields>} changes - The fields to replace.
   * @returns {number}
   * @private
   */
  #resolveSet(from: Snapshot, changes: Partial<WallFields>): number {
    return fixOffset(this.#zone, CronDate.#localOf(from, changes), from.offset).instant;
  }

  /**
   * The instant `delta` calendar months from a snapshot, keeping the wall clock and clamping an overflowing day.
   *
   * @param {Snapshot} from - The instant to shift, with the offset it holds.
   * @param {number} delta - Months to add; negative subtracts.
   * @returns {number}
   * @private
   */
  #shiftMonth(from: Snapshot, delta: number): number {
    return this.#fromLocal(CronDate.#localOf(from, { month: from.wall.month + delta }), from.offset * MS_PER_MINUTE);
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
   * Start of the calendar day of a snapshot: the wall clock set to midnight in one step, using the offset it holds.
   *
   * @param {Snapshot} from - The instant whose day is wanted.
   * @returns {number}
   * @private
   */
  #startOfDay(from: Snapshot): number {
    return this.#resolveSet(from, { hour: 0, minute: 0, second: 0, millisecond: 0 });
  }

  /**
   * The last millisecond of the calendar day of a snapshot: the next day's start, less one millisecond.
   * Each step reads the wall clock of the instant before it, as the baseline's chain did, so a fraction of
   * a millisecond is dropped the same way.
   *
   * @param {Snapshot} from - The instant whose day is wanted.
   * @returns {number}
   * @private
   */
  #endOfDay(from: Snapshot): number {
    const start = this.#startOfDay(this.#snapshot(this.#resolveSet(from, { day: from.wall.day + 1 })));
    const wall = this.#snapshot(start);
    return fixOffset(this.#zone, CronDate.#localOf(wall, {}), wall.offset).instant - 1;
  }

  /**
   * Adds one year to the current CronDate.
   */
  addYear(): void {
    const from = this.#current();
    this.#moveToKeepingOffset(this.#resolveSet(from, { year: from.wall.year + 1 }));
  }

  /**
   * Adds one month to the current CronDate.
   */
  addMonth(): void {
    this.#moveTo(this.#startOfMonth(this.#shiftMonth(this.#current(), 1)));
  }

  /**
   * Adds one day to the current CronDate.
   */
  addDay(): void {
    const offsetMs = this.#current().offset * MS_PER_MINUTE;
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
    this.#moveToKeepingOffset(this.#resolveSet(from, { year: from.wall.year - 1 }));
  }

  /**
   * Subtracts one month from the current CronDate, landing on the last second
   * of the preceding month. The shift back and forward is load-bearing: each
   * step's offset is the next step's guess, which selects the correct
   * occurrence at an ambiguous month boundary.
   */
  subtractMonth(): void {
    const back = this.#shiftMonth(this.#current(), -1);
    const startOfThisMonth = this.#startOfMonth(this.#shiftMonth(this.#snapshot(back), 1));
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
    let result = this.#lastSecondBefore(
      this.#startOfLocal(this.#timestamp, MS_PER_DAY, this.#current().offset * MS_PER_MINUTE),
    );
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
    this.#moveTo(
      this.#lastSecondBefore(this.#startOfLocal(this.#timestamp, MS_PER_HOUR, this.#current().offset * MS_PER_MINUTE)),
    );
  }

  /**
   * Subtracts one minute from the current CronDate.
   * If the minute is 0, it will subtract one hour instead.
   */
  subtractMinute(): void {
    this.#moveTo(
      this.#lastSecondBefore(
        this.#startOfLocal(this.#timestamp, MS_PER_MINUTE, this.#current().offset * MS_PER_MINUTE),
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
    const start = this.#startOfDay(this.#current());
    return this.#zone.offset(start - MS_PER_SECOND) !== this.#zone.offset(this.#endOfDay(this.#current()));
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

    const { offset } = this.#current();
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
    this.#moveToKeepingOffset(this.#startOfDay(this.#current()));
  }

  /**
   * Sets the time to the end of the day (23:59:59.999) in the current timezone.
   */
  setEndOfDay(): void {
    this.#moveTo(this.#endOfDay(this.#current()));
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
   * A setter argument as the baseline's calendar set read it: null and undefined leave the field alone, and any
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
   * Sets one wall-clock field. Setting the value the field already has changes nothing. The argument is read
   * before any arithmetic, as the baseline read it; see #unitValue.
   *
   * @param {Exclude<keyof WallFields, 'weekday'>} unit - The field to set.
   * @param {unknown} value - The new value.
   * @private
   */
  #set(unit: Exclude<keyof WallFields, 'weekday'>, value: unknown): void {
    const current = this.#current();
    if (current.wall[unit] !== value) {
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
    const current = this.#current();
    const isoWeekday = current.wall.weekday === 0 ? 7 : current.wall.weekday;
    if (isoWeekday === d) {
      return;
    }
    // The argument is read before it is turned into a day of the month, as the baseline's weekday set read it.
    const unitValue = CronDate.#unitValue(d);
    const changes = unitValue === null ? {} : { day: current.wall.day + (unitValue - isoWeekday) };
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
