import { DateTime, DateObjectUnits } from 'luxon';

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

/**
 * CronDate class that wraps the Luxon DateTime object to provide
 * a consistent API for working with dates and times in the context of cron.
 */
export class CronDate {
  #date: DateTime;
  #dstStart: number | null = null;
  #dstStartLandingHour: number | null = null;
  #dstEnd: number | null = null;

  /**
   * Constructs a new CronDate instance.
   * @param {CronDate | Date | number | string} [timestamp] - The timestamp to initialize the CronDate with.
   * @param {string} [tz] - The timezone to use for the CronDate.
   */
  constructor(timestamp?: CronDate | Date | number | string, tz?: string) {
    const dateOpts = { zone: tz };

    // Initialize the internal DateTime object based on the type of timestamp provided.
    // 0 is the Unix epoch, not a missing timestamp
    if (!timestamp && timestamp !== 0) {
      this.#date = DateTime.local();
    } else if (timestamp instanceof CronDate) {
      this.#date = timestamp.#date;
      this.#dstStart = timestamp.#dstStart;
      this.#dstStartLandingHour = timestamp.#dstStartLandingHour;
      this.#dstEnd = timestamp.#dstEnd;
    } else if (timestamp instanceof Date) {
      this.#date = DateTime.fromJSDate(timestamp, dateOpts);
    } else if (typeof timestamp === 'number') {
      this.#date = DateTime.fromMillis(timestamp, dateOpts);
    } else {
      this.#date = DateTime.fromISO(timestamp, dateOpts);
      this.#date.isValid || (this.#date = DateTime.fromRFC2822(timestamp, dateOpts));
      this.#date.isValid || (this.#date = DateTime.fromSQL(timestamp, dateOpts));
      this.#date.isValid || (this.#date = DateTime.fromFormat(timestamp, 'EEE, d MMM yyyy HH:mm:ss', dateOpts));
      this.#date.isValid || (this.#date = DateTime.fromHTTP(timestamp, dateOpts));
    }

    // Check for valid DateTime and throw an error if not valid.
    if (!this.#date.isValid) {
      throw new Error(`CronDate: unhandled timestamp: ${timestamp}`);
    }

    // Set the timezone if it is provided and different from the current zone.
    if (tz && tz !== this.#date.zoneName) {
      this.#date = this.#date.setZone(tz);
    }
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
   * Resolves a target wall-clock instant expressed in local milliseconds,
   * replicating Luxon's guess-and-correct `fixOffset` so DST gaps and overlaps
   * resolve identically.
   *
   * @param {number} localTargetMs - Target instant as if the offset were zero.
   * @param {number} guessOffsetMs - Offset to try first, in milliseconds.
   * @returns {DateTime}
   * @private
   */
  #fromLocal(localTargetMs: number, guessOffsetMs: number): DateTime {
    const first = this.#atMillis(localTargetMs - guessOffsetMs);
    const secondOffset = CronDate.#offsetMs(first);
    if (secondOffset === guessOffsetMs) {
      return first;
    }
    const candidate = this.#atMillis(localTargetMs - secondOffset);
    const thirdOffset = CronDate.#offsetMs(candidate);
    if (thirdOffset === secondOffset) {
      return candidate;
    }
    return this.#atMillis(localTargetMs - Math.min(secondOffset, thirdOffset));
  }

  /**
   * Rebuilds a DateTime at an absolute instant, in this instance's zone.
   *
   * @param {number} ms - Milliseconds since the epoch.
   * @returns {DateTime}
   * @private
   */
  #atMillis(ms: number): DateTime {
    return DateTime.fromMillis(ms, { zone: this.#date.zone });
  }

  /**
   * A DateTime's UTC offset in milliseconds. Luxon reports it in minutes.
   *
   * @param {DateTime} from - The instant to read the offset from.
   * @returns {number}
   * @private
   */
  static #offsetMs(from: DateTime): number {
    return from.offset * MS_PER_MINUTE;
  }

  /**
   * The last whole second before a unit boundary, reproducing Luxon's
   * `endOf(unit).startOf('second')`.
   *
   * @param {DateTime} boundary - Start of the unit following the one wanted.
   * @returns {DateTime}
   * @private
   */
  #lastSecondBefore(boundary: DateTime): DateTime {
    return this.#atMillis(boundary.valueOf() - MS_PER_SECOND);
  }

  /**
   * Truncates to the start of a unit, taken at `from` and using `from`'s own
   * offset as the guess. The guess matters: in an ambiguous wall-clock window it
   * selects which of the two occurrences is returned.
   *
   * @param {DateTime} from - The instant to truncate.
   * @param {number} unitMs - Unit length: MS_PER_MINUTE, MS_PER_HOUR or MS_PER_DAY.
   * @returns {DateTime}
   * @private
   */
  #startOfLocal(from: DateTime, unitMs: number): DateTime {
    const offsetMs = CronDate.#offsetMs(from);
    const local = from.valueOf() + offsetMs;
    return this.#fromLocal(Math.floor(local / unitMs) * unitMs, offsetMs);
  }

  /**
   * Wall-clock fields to local milliseconds, with Luxon's correction for years
   * below 100 - `Date.UTC` maps 0-99 onto 1900-1999.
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
   * Shifts the calendar month while preserving the wall clock, the way Luxon's
   * `plus`/`minus({months})` does, clamping an overflowing day.
   *
   * @param {DateTime} from - The instant to shift.
   * @param {number} delta - Months to add; negative subtracts.
   * @returns {DateTime}
   * @private
   */
  #shiftMonth(from: DateTime, delta: number): DateTime {
    const total = from.year * 12 + (from.month - 1) + delta;
    const year = Math.floor(total / 12);
    const month = (((total % 12) + 12) % 12) + 1;
    const day = Math.min(from.day, CronDate.#daysIn(year, month));
    const local = CronDate.#fieldsToLocal(year, month - 1, day, from.hour, from.minute, from.second, from.millisecond);
    return this.#fromLocal(local, CronDate.#offsetMs(from));
  }

  /**
   * Start of `from`'s calendar month, using `from`'s own offset as the guess.
   *
   * @param {DateTime} from - The instant whose month is wanted.
   * @returns {DateTime}
   * @private
   */
  #startOfMonth(from: DateTime): DateTime {
    return this.#fromLocal(CronDate.#fieldsToLocal(from.year, from.month - 1, 1, 0, 0, 0, 0), CronDate.#offsetMs(from));
  }

  /**
   * Adds one year to the current CronDate.
   */
  addYear(): void {
    this.#date = this.#date.plus({ years: 1 });
  }

  /**
   * Adds one month to the current CronDate.
   */
  addMonth(): void {
    this.#date = this.#startOfMonth(this.#shiftMonth(this.#date, 1));
  }

  /**
   * Adds one day to the current CronDate.
   */
  addDay(): void {
    const offsetMs = CronDate.#offsetMs(this.#date);
    const shifted = this.#fromLocal(this.#date.valueOf() + offsetMs + MS_PER_DAY, offsetMs);
    this.#date = this.#startOfLocal(shifted, MS_PER_DAY);
  }

  /**
   * Adds one hour to the current CronDate.
   */
  addHour(): void {
    const shifted = this.#atMillis(this.#date.valueOf() + MS_PER_HOUR);
    this.#date = this.#startOfLocal(shifted, MS_PER_HOUR);
  }

  /**
   * Adds one minute to the current CronDate.
   */
  addMinute(): void {
    const shifted = this.#atMillis(this.#date.valueOf() + MS_PER_MINUTE);
    this.#date = this.#startOfLocal(shifted, MS_PER_MINUTE);
  }

  /**
   * Adds one second to the current CronDate.
   */
  addSecond(): void {
    this.#date = this.#atMillis(this.#date.valueOf() + MS_PER_SECOND);
  }

  /**
   * Subtracts one year from the current CronDate.
   */
  subtractYear(): void {
    this.#date = this.#date.minus({ years: 1 });
  }

  /**
   * Subtracts one month from the current CronDate, landing on the last second
   * of the preceding month. The shift back and forward is load-bearing: each
   * step's offset is the next step's guess, which selects the correct
   * occurrence at an ambiguous month boundary.
   */
  subtractMonth(): void {
    const back = this.#shiftMonth(this.#date, -1);
    const startOfThisMonth = this.#startOfMonth(this.#shiftMonth(back, 1));
    this.#date = this.#lastSecondBefore(startOfThisMonth);
  }

  /**
   * Subtracts one day from the current CronDate.
   * If the day is 1, it will subtract one month instead.
   * Steps back from the start of the current day, so a DST gap late on the previous day
   * cannot roll the result forward into the current day again. When a fall-back repeats
   * midnight, it steps back once more from the earlier occurrence.
   */
  subtractDay(): void {
    const day = this.#date.day;
    let result = this.#lastSecondBefore(this.#startOfLocal(this.#date, MS_PER_DAY));
    if (result.day === day) {
      result = this.#lastSecondBefore(this.#startOfLocal(result, MS_PER_DAY));
    }
    this.#date = result;
  }

  /**
   * Subtracts one hour from the current CronDate.
   * If the hour is 0, it will subtract one day instead.
   */
  subtractHour(): void {
    const startOfThisHour = this.#startOfLocal(this.#date, MS_PER_HOUR);
    this.#date = this.#lastSecondBefore(startOfThisHour);
  }

  /**
   * Subtracts one minute from the current CronDate.
   * If the minute is 0, it will subtract one hour instead.
   */
  subtractMinute(): void {
    const startOfThisMinute = this.#startOfLocal(this.#date, MS_PER_MINUTE);
    this.#date = this.#lastSecondBefore(startOfThisMinute);
  }

  /**
   * Subtracts one second from the current CronDate.
   * If the second is 0, it will subtract one minute instead.
   */
  subtractSecond(): void {
    this.#date = this.#atMillis(this.#date.valueOf() - MS_PER_SECOND);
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
    return this.#date.day;
  }

  /**
   * Returns the year.
   * @returns {number}
   */
  getFullYear(): number {
    return this.#date.year;
  }

  /**
   * Returns the day of the week.
   * @returns {number}
   */
  getDay(): number {
    const weekday = this.#date.weekday;
    return weekday === 7 ? 0 : weekday;
  }

  /**
   * Returns the month.
   * @returns {number}
   */
  getMonth(): number {
    return this.#date.month - 1;
  }

  /**
   * Returns the hour.
   * @returns {number}
   */
  getHours(): number {
    return this.#date.hour;
  }

  /**
   * Returns the minutes.
   * @returns {number}
   */
  getMinutes(): number {
    return this.#date.minute;
  }

  /**
   * Returns the seconds.
   * @returns {number}
   */
  getSeconds(): number {
    return this.#date.second;
  }

  /**
   * Returns the milliseconds.
   * @returns {number}
   */
  getMilliseconds(): number {
    return this.#date.millisecond;
  }

  /**
   * Returns the timezone offset from UTC in minutes (e.g. UTC+2 => 120).
   * Useful for detecting DST transition days.
   *
   * @returns {number} UTC offset in minutes
   */
  getUTCOffset(): number {
    return this.#date.offset;
  }

  /**
   * Primarily for internal use.
   * Checks whether the UTC offset changes during this day, including a change that repeats or skips midnight.
   *
   * @returns {boolean} True when the offset one second before the start of the day differs from the offset at its end
   */
  isDstTransitionDay(): boolean {
    const { zone } = this.#date;
    const start = this.#date.startOf('day').toMillis();
    return zone.offset(start - 1000) !== this.#date.endOf('day').offset;
  }

  /**
   * Returns how many minutes the clock was set back when this instant is the later occurrence of a
   * local time repeated by a backward offset change, such as the end of DST.
   *
   * @returns {number} The backward shift in minutes, or 0 when this local time is not repeated
   */
  getRepeatedTimeShift(): number {
    const { zone, offset } = this.#date;
    const time = this.#date.toMillis();
    const shift = zone.offset(time - 86_400_000) - offset;
    if (shift <= 0 || zone.offset(time - shift * 60_000) !== offset + shift) {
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

    const { zone, offset } = this.#date;
    let earlier = Math.floor((this.#date.toMillis() - shift * 60_000) / 1000);
    let later = Math.floor(this.#date.toMillis() / 1000);
    while (later - earlier > 1) {
      const middle = Math.floor((earlier + later) / 2);
      if (zone.offset(middle * 1000) === offset) {
        later = middle;
      } else {
        earlier = middle;
      }
    }
    this.#date = DateTime.fromMillis(earlier * 1000, { zone });
    return true;
  }

  /**
   * Sets the time to the start of the day (00:00:00.000) in the current timezone.
   */
  setStartOfDay(): void {
    this.#date = this.#date.startOf('day');
  }

  /**
   * Sets the time to the end of the day (23:59:59.999) in the current timezone.
   */
  setEndOfDay(): void {
    this.#date = this.#date.endOf('day');
  }

  /**
   * Returns the time.
   * @returns {number}
   */
  getTime(): number {
    return this.#date.valueOf();
  }

  /**
   * Returns the UTC day.
   * @returns {number}
   */
  getUTCDate(): number {
    return this.#getUTC().day;
  }

  /**
   * Returns the UTC year.
   * @returns {number}
   */
  getUTCFullYear(): number {
    return this.#getUTC().year;
  }

  /**
   * Returns the UTC day of the week.
   * @returns {number}
   */
  getUTCDay(): number {
    const weekday = this.#getUTC().weekday;
    return weekday === 7 ? 0 : weekday;
  }

  /**
   * Returns the UTC month.
   * @returns {number}
   */
  getUTCMonth(): number {
    return this.#getUTC().month - 1;
  }

  /**
   * Returns the UTC hour.
   * @returns {number}
   */
  getUTCHours(): number {
    return this.#getUTC().hour;
  }

  /**
   * Returns the UTC minutes.
   * @returns {number}
   */
  getUTCMinutes(): number {
    return this.#getUTC().minute;
  }

  /**
   * Returns the UTC seconds.
   * @returns {number}
   */
  getUTCSeconds(): number {
    return this.#getUTC().second;
  }

  /**
   * Returns the UTC milliseconds.
   * @returns {string | null}
   */
  toISOString(): string | null {
    return this.#date.toUTC().toISO();
  }

  /**
   * Returns the date as a JSON string.
   * @returns {string | null}
   */
  toJSON(): string | null {
    return this.#date.toJSON();
  }

  /**
   * Sets a date unit, skipping the luxon `set` call when the value does not change.
   */
  #set(unit: keyof DateObjectUnits, value: number): void {
    if (this.#date[unit] !== value) {
      this.#date = this.#date.set({ [unit]: value });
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
   * Sets the day of the week.
   * @param d
   */
  setDay(d: number): void {
    this.#set('weekday', d);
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
    return this.#date.toJSDate();
  }

  /**
   * Returns true if the day is the last day of the month.
   * @returns {boolean}
   */
  isLastDayOfMonth(): boolean {
    const { day, month } = this.#date;

    // Special handling for February in leap years
    if (month === 2) {
      const isLeap = CronDate.#isLeapYear(this.#date.year);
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
    const { day, month } = this.#date;

    // Get the last day of the current month
    let lastDay: number;
    if (month === 2) {
      // Special handling for February
      lastDay = DAYS_IN_MONTH[month - 1] - (CronDate.#isLeapYear(this.#date.year) ? 0 : 1);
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

    const { day, month } = this.#date;
    let lastDay: number;
    if (month === 2) {
      lastDay = DAYS_IN_MONTH[month - 1] - (CronDate.#isLeapYear(this.#date.year) ? 0 : 1);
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
   * @returns {DateTime}
   */
  #getUTC(): DateTime {
    return this.#date.toUTC();
  }
}

export default CronDate;
