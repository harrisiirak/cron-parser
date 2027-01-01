import { CronDate, DateMathOp, TimeUnit } from './CronDate.js';
import { CronFieldCollection } from './CronFieldCollection.js';
import { CronFieldType, type CronYear, HourRange, MonthRange, SixtyRange } from './fields/index.js';
import type { CronSyntaxOption } from './CronSyntax.js';

export type CronExpressionOptions = {
  currentDate?: Date | string | number | CronDate;
  endDate?: Date | string | number | CronDate;
  startDate?: Date | string | number | CronDate;
  tz?: string;
  expression?: string;
  hashSeed?: string;
  strict?: boolean;
  syntax?: CronSyntaxOption;
};

/**
 * Error message for when the current date is outside the specified time span.
 */
export const TIME_SPAN_OUT_OF_BOUNDS_ERROR_MESSAGE = 'Out of the time span range';

/**
 * Error message for when the loop limit is exceeded during iteration.
 */
export const LOOPS_LIMIT_EXCEEDED_ERROR_MESSAGE = 'Invalid expression, loop limit exceeded';

/**
 * Cron iteration loop safety limit, enough to find a rare day in a long list of years
 */
const LOOP_LIMIT = 20000;

/**
 * Class representing a Cron expression.
 */
export class CronExpression {
  #options: CronExpressionOptions;
  readonly #tz?: string;
  readonly #initialDate: CronDate;
  #currentDate: CronDate;
  #hasReturnedDate = false;
  readonly #startDate: CronDate | null;
  readonly #endDate: CronDate | null;
  readonly #fields: CronFieldCollection;
  #dstTransitionDayKey: string | null = null;
  #isDstTransitionDay = false;

  /**
   * Creates a new CronExpression instance.
   *
   * @param {CronFieldCollection} fields - Cron fields.
   * @param {CronExpressionOptions} options - Parser options.
   */
  constructor(fields: CronFieldCollection, options: CronExpressionOptions) {
    this.#options = options;
    this.#tz = options.tz;
    this.#startDate = options.startDate != null ? new CronDate(options.startDate, this.#tz) : null;
    this.#endDate = options.endDate != null ? new CronDate(options.endDate, this.#tz) : null;

    // Without a currentDate or startDate this is the current time
    this.#initialDate = new CronDate(options.currentDate ?? options.startDate, this.#tz);
    this.#currentDate = this.#initialDate;
    this.#fields = fields;
  }

  /**
   * Getter for the cron fields.
   *
   * @returns {CronFieldCollection} Cron fields.
   */
  get fields(): CronFieldCollection {
    return this.#fields;
  }

  /**
   * Converts cron fields back to a CronExpression instance.
   *
   * @public
   * @param {Record<string, number[]>} fields - The input cron fields object.
   * @param {CronExpressionOptions} [options] - Optional parsing options.
   * @returns {CronExpression} - A new CronExpression instance.
   */
  static fieldsToExpression(fields: CronFieldCollection, options?: CronExpressionOptions): CronExpression {
    return new CronExpression(fields, options || {});
  }

  /**
   * Checks if the given value matches any element in the sequence.
   *
   * @param {number} value - The value to be matched.
   * @param {number[]} sequence - The sequence to be checked against.
   * @returns {boolean} - True if the value matches an element in the sequence; otherwise, false.
   * @memberof CronExpression
   * @private
   */
  static #matchSchedule(value: number, sequence: CronFieldType): boolean {
    return sequence.some((element) => element === value);
  }

  /**
   * Returns the minimum or maximum value from the given array of numbers.
   *
   * @param {number[]} values - An array of numbers.
   * @param {boolean} reverse - If true, returns the maximum value; otherwise, returns the minimum value.
   * @returns {number} - The minimum or maximum value.
   */
  #getMinOrMax(values: number[], reverse: boolean): number {
    return values[reverse ? values.length - 1 : 0];
  }

  /**
   * Checks whether the given date falls on a DST transition day in its timezone.
   *
   * This is used to disable certain “direct set” fast paths on DST days, because setting the hour
   * directly may land on a non-existent or repeated local time. We cache the result per calendar day
   * to keep iteration overhead low.
   *
   * @param {CronDate} currentDate - Date to check (in the cron timezone)
   * @returns {boolean} True when the day has a DST transition
   * @private
   */
  #checkDstTransition(currentDate: CronDate): boolean {
    // Cache per calendar day (in the cron date's timezone) to avoid repeated work inside the iteration loop.
    const key = `${currentDate.getFullYear()}-${currentDate.getMonth() + 1}-${currentDate.getDate()}`;
    if (this.#dstTransitionDayKey === key) {
      return this.#isDstTransitionDay;
    }

    this.#dstTransitionDayKey = key;
    this.#isDstTransitionDay = currentDate.isDstTransitionDay();
    return this.#isDstTransitionDay;
  }

  /**
   * Moves the date to the next/previous allowed second value. If there is no remaining allowed second
   * within the current minute, rolls to the next/previous minute and resets seconds to the min/max allowed.
   *
   * @param {CronDate} currentDate - Mutable date being iterated
   * @param {DateMathOp} dateMathVerb - Add/Subtract depending on direction
   * @param {boolean} reverse - When true, iterating backwards
   * @private
   */
  #moveToNextSecond(currentDate: CronDate, dateMathVerb: DateMathOp, reverse: boolean): void {
    const seconds = this.#fields.second.values as number[];
    const currentSecond = currentDate.getSeconds();
    const nextSecond = this.#fields.second.findNearestValue(currentSecond, reverse);

    if (nextSecond !== null) {
      currentDate.setSeconds(nextSecond);
      return;
    }

    // Roll over to the next/previous minute and start from the min/max allowed second.
    currentDate.applyDateOperation(dateMathVerb, TimeUnit.Minute, this.#fields.hour.values.length);
    currentDate.setSeconds(this.#getMinOrMax(seconds, reverse));
  }

  /**
   * Moves the date to the next/previous allowed minute value and resets seconds to the min/max allowed.
   * If there is no remaining allowed minute within the current hour, rolls to the next/previous hour and
   * resets minutes/seconds to their extrema.
   *
   * @param {CronDate} currentDate - Mutable date being iterated
   * @param {DateMathOp} dateMathVerb - Add/Subtract depending on direction
   * @param {boolean} reverse - When true, iterating backwards
   * @private
   */
  #moveToNextMinute(currentDate: CronDate, dateMathVerb: DateMathOp, reverse: boolean): void {
    if (reverse && this.#checkDstTransition(currentDate)) {
      const target = new CronDate(currentDate);
      this.#stepToNextMinute(target, dateMathVerb, reverse);
      if (target.getUTCOffset() > currentDate.getUTCOffset() && currentDate.skipRepeatedTime()) {
        return;
      }
    }

    this.#stepToNextMinute(currentDate, dateMathVerb, reverse);
  }

  /**
   * Does the move of `#moveToNextMinute()`, without a check for a repeated hour.
   *
   * @param {CronDate} currentDate - Mutable date being iterated
   * @param {DateMathOp} dateMathVerb - Add/Subtract depending on direction
   * @param {boolean} reverse - When true, iterating backwards
   * @private
   */
  #stepToNextMinute(currentDate: CronDate, dateMathVerb: DateMathOp, reverse: boolean): void {
    const minutes = this.#fields.minute.values as number[];
    const seconds = this.#fields.second.values as number[];

    const currentMinute = currentDate.getMinutes();
    const nextMinute = this.#fields.minute.findNearestValue(currentMinute, reverse);

    if (nextMinute !== null) {
      currentDate.setMinutes(nextMinute);
      currentDate.setSeconds(this.#getMinOrMax(seconds, reverse));
      return;
    }

    // Roll over to the next/previous hour and start from the min/max allowed minute/second.
    currentDate.applyDateOperation(dateMathVerb, TimeUnit.Hour, this.#fields.hour.values.length);
    currentDate.setMinutes(this.#getMinOrMax(minutes, reverse));
    currentDate.setSeconds(this.#getMinOrMax(seconds, reverse));
  }

  /**
   * Moves the date to the first second of the next allowed year, or to the last second of the previous one.
   *
   * @param {CronDate} currentDate - Mutable date being iterated
   * @param {DateMathOp} dateMathVerb - Add/Subtract depending on direction
   * @param {boolean} reverse - When true, iterating backwards
   * @throws {Error} When no allowed year is left in that direction
   * @private
   */
  #moveToNextYear(currentDate: CronDate, dateMathVerb: DateMathOp, reverse: boolean): void {
    const year = (this.#fields.year as CronYear).findNearestValue(currentDate.getFullYear(), reverse);
    if (year === null) {
      throw new Error(TIME_SPAN_OUT_OF_BOUNDS_ERROR_MESSAGE);
    }

    // Go to the month before the year (or after it, in reverse), then take the usual month step.
    // The day is set first, because a time zone can skip 31 December.
    currentDate.setDate(1);
    currentDate.setMonth(reverse ? 0 : 11);
    currentDate.setFullYear(reverse ? year + 1 : year - 1);
    currentDate.applyDateOperation(dateMathVerb, TimeUnit.Month, this.#fields.hour.values.length);
  }

  /**
   * Determines if the current date matches the last specified weekday of the month.
   *
   * @param {Array<(number|string)>} expressions - An array of expressions containing weekdays and "L" for the last weekday.
   * @param {CronDate} currentDate - The current date object.
   * @returns {boolean} - True if the current date matches the last specified weekday of the month; otherwise, false.
   * @memberof CronExpression
   * @private
   */
  static #isLastWeekdayOfMonthMatch(expressions: (number | string)[], currentDate: CronDate): boolean {
    if (!currentDate.isLastWeekdayOfMonth()) {
      return false;
    }

    const day = currentDate.getDay();
    return expressions.some((expression) => day === parseInt(expression.toString().charAt(0), 10) % 7);
  }

  /**
   * Determines if the current date matches the nth occurrence of a weekday in the month.
   *
   * @param {number} nthDay - The nth occurrence (1-5) from a `#` expression; values <= 0 mean no nth constraint.
   * @param {CronDate} currentDate - The current date object.
   * @returns {boolean} - True if there is no nth constraint, or the current date is the nth occurrence of its weekday; otherwise, false.
   * @memberof CronExpression
   * @private
   */
  static #isNthWeekdayOfMonthMatch(nthDay: number, currentDate: CronDate): boolean {
    return nthDay <= 0 || Math.ceil(currentDate.getDate() / 7) === nthDay;
  }

  /**
   * Find the next scheduled date based on the cron expression.
   * @returns {CronDate} - The next scheduled date or an ES6 compatible iterator object.
   * @memberof CronExpression
   * @public
   */
  next(): CronDate {
    return this.#findSchedule();
  }

  /**
   * Find the previous scheduled date based on the cron expression.
   * @returns {CronDate} - The previous scheduled date or an ES6 compatible iterator object.
   * @memberof CronExpression
   * @public
   */
  prev(): CronDate {
    return this.#findSchedule(true);
  }

  /**
   * Check if there is a next scheduled date based on the current date and cron expression.
   * @returns {boolean} - Returns true if there is a next scheduled date, false otherwise.
   * @memberof CronExpression
   * @public
   */
  hasNext(): boolean {
    const current = this.#currentDate;
    const hasReturnedDate = this.#hasReturnedDate;

    try {
      this.#findSchedule();
      return true;
    } catch {
      return false;
    } finally {
      this.#currentDate = current;
      this.#hasReturnedDate = hasReturnedDate;
    }
  }

  /**
   * Check if there is a previous scheduled date based on the current date and cron expression.
   * @returns {boolean} - Returns true if there is a previous scheduled date, false otherwise.
   * @memberof CronExpression
   * @public
   */
  hasPrev(): boolean {
    const current = this.#currentDate;
    const hasReturnedDate = this.#hasReturnedDate;

    try {
      this.#findSchedule(true);
      return true;
    } catch {
      return false;
    } finally {
      this.#currentDate = current;
      this.#hasReturnedDate = hasReturnedDate;
    }
  }

  /**
   * Iterate over a specified number of steps and optionally execute a callback function for each step.
   * @param {number} steps - The number of steps to iterate. Positive value iterates forward, negative value iterates backward.
   * @returns {CronDate[]} - An array of iterator fields or CronDate objects.
   * @memberof CronExpression
   * @public
   */
  take(limit: number): CronDate[] {
    if (!Number.isInteger(limit)) {
      throw new Error(`Invalid take limit: ${limit}, take limit must be a finite integer`);
    }
    const items: CronDate[] = [];
    if (limit >= 0) {
      for (let i = 0; i < limit; i++) {
        try {
          items.push(this.next());
        } catch {
          return items;
        }
      }
    } else {
      for (let i = 0; i > limit; i--) {
        try {
          items.push(this.prev());
        } catch {
          return items;
        }
      }
    }
    return items;
  }

  /**
   * Reset the iterator to a new date or its initial date.
   * @param {Date | CronDate} [newDate] - Optional new date to reset to. If not provided, it will reset to the initial date.
   * @memberof CronExpression
   * @public
   */
  reset(newDate?: Date | CronDate): void {
    this.#currentDate = newDate ? new CronDate(newDate, this.#tz) : this.#initialDate;
    this.#hasReturnedDate = false;
  }

  /**
   * Generate a string representation of the cron expression.
   * @param {boolean} [includeSeconds] - Whether to include the seconds field in the string representation.
   * When omitted, the field count of the parsed input is kept: seconds are
   * included when the input had a seconds field. For hand-built fields
   * without a raw value, seconds are included unless they are exactly `[0]`.
   * Pass `true` or `false` to force either form. A year field is written last, and the seconds are written with it.
   * Pass `false` to leave out the seconds and a wildcard year; a restricted year cannot be left out this way.
   * @returns {string} - The string representation of the cron expression.
   * @throws {Error} If `includeSeconds` is `false` and the year field is restricted.
   * @memberof CronExpression
   * @public
   */
  stringify(includeSeconds?: boolean) {
    return this.#fields.stringify(includeSeconds);
  }

  /**
   * Describe in one English sentence when the cron expression runs, using a 24-hour clock.
   * @returns {string} - The sentence, for example "At 04:05." for `5 4 * * *`.
   * @memberof CronExpression
   * @public
   */
  describe(): string {
    return this.#fields.describe();
  }

  /**
   * Check if the cron expression includes the given date
   * @param {Date|CronDate} date
   * @returns {boolean}
   */
  includesDate(date: Date | CronDate): boolean {
    const { second, minute, hour, month } = this.#fields;
    const dt = new CronDate(date, this.#tz);

    // Check basic time fields first
    if (
      !second.values.includes(<SixtyRange>dt.getSeconds()) ||
      !minute.values.includes(<SixtyRange>dt.getMinutes()) ||
      !hour.values.includes(<HourRange>dt.getHours()) ||
      !month.values.includes(<MonthRange>(dt.getMonth() + 1)) ||
      !this.#matchYear(dt)
    ) {
      return false;
    }

    // Check day of month and day of week using the same logic as #findSchedule
    if (!this.#matchDayOfMonth(dt)) {
      return false;
    }

    return hour.values.length === 24 || dt.getRepeatedTimeShift() === 0;
  }

  /**
   * Returns the cron expression as it was given to `parse()`. A predefined or empty one is returned as the expression
   * it stands for.
   * @returns {string} - The cron expression.
   */
  toString(): string {
    /* istanbul ignore next - should be impossible under normal use to trigger the or branch */
    return this.#options.expression || this.stringify(true);
  }

  /**
   * Determines if the year of the given date is allowed. Every year is when there is no year field or it is a wildcard.
   *
   * @param {CronDate} currentDate - The date to check
   * @returns {boolean} True when the year is allowed
   * @private
   */
  #matchYear(currentDate: CronDate): boolean {
    const { year } = this.#fields;
    return !year || year.isWildcard || CronExpression.#matchSchedule(currentDate.getFullYear(), year.values);
  }

  /**
   * Determines if the given date matches the cron expression's day of month and day of week fields.
   *
   * The function checks the following rules:
   * Rule 1: If both "day of month" and "day of week" are restricted (not wildcard), then one or both must match the current day.
   * Rule 2: If "day of month" is restricted and "day of week" is not restricted, then "day of month" must match the current day.
   * Rule 3: If "day of month" is a wildcard, "day of week" is not a wildcard, and "day of week" matches the current day, then the match is accepted.
   * In all rules, a "day of week" match also honors an nth-occurrence (`#`) constraint (e.g. `5#3` = the 3rd Friday) and the last-weekday (`L`) form.
   * If none of the rules match, the match is rejected.
   *
   * @param {CronDate} currentDate - The current date to be evaluated against the cron expression.
   * @returns {boolean} Returns true if the current date matches the cron expression's day of month and day of week fields, otherwise false.
   * @memberof CronExpression
   * @private
   */
  #matchDayOfMonth(currentDate: CronDate): boolean {
    // Check if day of month and day of week fields are wildcards or restricted (not wildcard).
    const isDayOfMonthWildcardMatch = this.#fields.dayOfMonth.isWildcard;
    const isRestrictedDayOfMonth = !isDayOfMonthWildcardMatch;
    const isDayOfWeekWildcardMatch = this.#fields.dayOfWeek.isWildcard;
    const isRestrictedDayOfWeek = !isDayOfWeekWildcardMatch;

    // Calculate if the current date matches the day of month and day of week fields.
    const matchedDOM =
      CronExpression.#matchSchedule(currentDate.getDate(), this.#fields.dayOfMonth.values) ||
      (this.#fields.dayOfMonth.hasLastChar && currentDate.isLastDayOfMonth()) ||
      (this.#fields.dayOfMonth.hasLastWeekdayChar && currentDate.isLastBusinessDayOfMonth());
    const nthDay = this.#fields.dayOfWeek.nthDay;
    const matchedDOW =
      (CronExpression.#matchSchedule(currentDate.getDay(), this.#fields.dayOfWeek.values) &&
        CronExpression.#isNthWeekdayOfMonthMatch(nthDay, currentDate)) ||
      (this.#fields.dayOfWeek.hasLastChar &&
        CronExpression.#isLastWeekdayOfMonthMatch(this.#fields.dayOfWeek.values, currentDate));

    // Rule 1: Both "day of month" and "day of week" are restricted; one or both must match the current day.
    if (isRestrictedDayOfMonth && isRestrictedDayOfWeek && (matchedDOM || matchedDOW)) {
      return true;
    }

    // Rule 2: "day of month" restricted and "day of week" not restricted; "day of month" must match the current day.
    if (matchedDOM && !isRestrictedDayOfWeek) {
      return true;
    }

    // Rule 3: "day of month" is a wildcard, "day of week" is not a wildcard, and "day of week" matches the current day.
    if (isDayOfMonthWildcardMatch && !isDayOfWeekWildcardMatch && matchedDOW) {
      return true;
    }

    // If none of the rules match, the match is rejected.
    return false;
  }

  /**
   * Determines if the current hour matches the cron expression.
   *
   * @param {CronDate} currentDate - The current date object.
   * @param {DateMathOp} dateMathVerb - The date math operation enumeration value.
   * @param {boolean} reverse - A flag indicating whether the matching should be done in reverse order.
   * @returns {boolean} - True if the current hour matches the cron expression; otherwise, false.
   */
  #matchHour(currentDate: CronDate, dateMathVerb: DateMathOp, reverse: boolean): boolean {
    const hourValues = this.#fields.hour.values;
    const hours = hourValues as number[];

    if (reverse && hours.length !== 24 && this.#checkDstTransition(currentDate) && currentDate.skipRepeatedTime()) {
      return false;
    }

    const currentHour = currentDate.getHours();
    const isMatch = CronExpression.#matchSchedule(currentHour, hourValues);
    const isDstEnd = currentDate.dstEnd === currentHour;

    // DST start: accept the landing hour when a skipped hour was scheduled.
    // The walk is modular because a gap can wrap midnight, and confined to the
    // landing hour so it stops once the clock moves past the window.
    if (currentDate.dstStart !== null && currentDate.dstStartLandingHour === currentHour) {
      for (let skipped = currentDate.dstStart; skipped !== currentHour; skipped = (skipped + 1) % 24) {
        if (CronExpression.#matchSchedule(skipped, hourValues)) {
          return true;
        }
      }
    }

    // DST end: avoid returning the repeated hour twice when searching forward.
    // A schedule with a restricted hour fires the repeated hour once, on its
    // first pass, so skip the later pass even when the search starts inside it.
    if (!reverse && hours.length !== 24 && (isDstEnd || (isMatch && currentDate.getRepeatedTimeShift() !== 0))) {
      currentDate.dstEnd = null;
      currentDate.applyDateOperation(DateMathOp.Add, TimeUnit.Hour, hours.length);
      return false;
    }

    if (isMatch) {
      return true;
    }

    // Normal mismatch: if there's no remaining matching hour in this day, jump a whole day first
    // to avoid scanning hour-by-hour across the day boundary.
    currentDate.clearDstStart();
    const nextHour = this.#fields.hour.findNearestValue(currentHour, reverse);
    if (nextHour === null) {
      currentDate.applyDateOperation(dateMathVerb, TimeUnit.Day, hours.length);
      return false;
    }
    // Fast path: jump directly to the next/previous matching hour and reset lower units.
    //
    // On DST transition days, setting the hour directly can land on a non-existent/repeated local time,
    // which breaks the existing DST handling that relies on `applyDateOperation()` to set `dstStart/dstEnd`.
    // For those days, fall back to stepping hour-by-hour to preserve correctness.
    if (this.#checkDstTransition(currentDate)) {
      const steps = reverse ? currentHour - nextHour : nextHour - currentHour;
      for (let i = 0; i < steps; i++) {
        currentDate.applyDateOperation(dateMathVerb, TimeUnit.Hour, hours.length);
        // Overshoot protection: a spring-forward step can jump 2 wall-clock hours.
        if (!reverse && currentDate.getHours() >= nextHour) break;
        if (reverse && currentDate.getHours() <= nextHour) break;
      }
    } else {
      currentDate.setHours(nextHour);
    }
    currentDate.setMinutes(this.#getMinOrMax(this.#fields.minute.values as number[], reverse));
    currentDate.setSeconds(this.#getMinOrMax(this.#fields.second.values as number[], reverse));
    return false;
  }

  /**
   * Validates the current date against the start and end dates of the cron expression.
   * If the current date is outside the specified time span, an error is thrown.
   *
   * @param currentDate {CronDate} - The current date to validate.
   * @throws {Error} If the current date is outside the specified time span.
   * @private
   */
  #validateTimeSpan(currentDate: CronDate): void {
    if (!this.#startDate && !this.#endDate) {
      return;
    }

    const currentTime = currentDate.getTime();
    if (this.#startDate && currentTime < this.#startDate.getTime()) {
      throw new Error(TIME_SPAN_OUT_OF_BOUNDS_ERROR_MESSAGE);
    }
    if (this.#endDate && currentTime > this.#endDate.getTime()) {
      throw new Error(TIME_SPAN_OUT_OF_BOUNDS_ERROR_MESSAGE);
    }
  }

  /**
   * Finds the next or previous schedule based on the cron expression.
   *
   * @param {boolean} [reverse=false] - If true, finds the previous schedule; otherwise, finds the next schedule.
   * @returns {CronDate} - The next or previous schedule date.
   * @throws {Error} When the search goes outside the time span, or it reaches the loop limit before a match.
   * @private
   */
  #findSchedule(reverse = false): CronDate {
    const dateMathVerb: DateMathOp = reverse ? DateMathOp.Subtract : DateMathOp.Add;
    const startTimestamp = this.#currentDate.getTime();

    // Outside the range, start from the bound when searching towards it
    let searchFrom = this.#currentDate;
    if (!reverse && this.#startDate && startTimestamp < this.#startDate.getTime()) {
      searchFrom = this.#startDate;
    } else if (reverse && this.#endDate && startTimestamp > this.#endDate.getTime()) {
      searchFrom = this.#endDate;
    }
    const currentDate = new CronDate(searchFrom);

    if (currentDate.getMilliseconds() > 0) {
      currentDate.setMilliseconds(0);
      if (!reverse) {
        currentDate.applyDateOperation(DateMathOp.Add, TimeUnit.Second, this.#fields.hour.values.length);
      }
    }

    let stepCount = 0;
    while (++stepCount < LOOP_LIMIT) {
      this.#validateTimeSpan(currentDate);

      if (!this.#matchYear(currentDate)) {
        this.#moveToNextYear(currentDate, dateMathVerb, reverse);
        continue;
      }
      if (!CronExpression.#matchSchedule(currentDate.getMonth() + 1, this.#fields.month.values)) {
        currentDate.applyDateOperation(dateMathVerb, TimeUnit.Month, this.#fields.hour.values.length);
        continue;
      }
      if (!this.#matchDayOfMonth(currentDate)) {
        currentDate.applyDateOperation(dateMathVerb, TimeUnit.Day, this.#fields.hour.values.length);
        continue;
      }
      if (!this.#matchHour(currentDate, dateMathVerb, reverse)) {
        continue;
      }
      if (!CronExpression.#matchSchedule(currentDate.getMinutes(), this.#fields.minute.values)) {
        this.#moveToNextMinute(currentDate, dateMathVerb, reverse);
        continue;
      }
      if (!CronExpression.#matchSchedule(currentDate.getSeconds(), this.#fields.second.values)) {
        this.#moveToNextSecond(currentDate, dateMathVerb, reverse);
        continue;
      }

      if (this.#hasReturnedDate && startTimestamp === currentDate.getTime()) {
        currentDate.applyDateOperation(dateMathVerb, TimeUnit.Second, this.#fields.hour.values.length);
        continue;
      }
      break;
    }

    if (stepCount >= LOOP_LIMIT) {
      throw new Error(LOOPS_LIMIT_EXCEEDED_ERROR_MESSAGE);
    }

    this.#hasReturnedDate = true;
    this.#currentDate = currentDate;
    return currentDate;
  }

  /**
   * Returns an iterator for iterating through future CronDate instances
   *
   * @name Symbol.iterator
   * @memberof CronExpression
   * @returns {Iterator<CronDate>} An iterator object for CronExpression that returns CronDate values.
   */
  [Symbol.iterator](): Iterator<CronDate> {
    return {
      next: () => {
        try {
          const schedule = this.#findSchedule();
          return { value: schedule, done: false };
        } catch {
          return { value: undefined as any, done: true };
        }
      },
    };
  }
}

export default CronExpression;
