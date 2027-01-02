import type { CronFields } from './CronFieldCollection.js';
import { CronMonth } from './fields/index.js';
import { FieldRangeCompactor } from './FieldRangeCompactor.js';
import { FieldUnit, MonthUnit, YearUnit, type FieldEntry } from './FieldUnit.js';
import { joinList, toOrdinal } from './utils/text.js';

const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** The seconds of a minute. */
const SECOND = new FieldUnit('second', 0, 60);

/** The minutes of an hour. */
const MINUTE = new FieldUnit('minute', 0, 60);

/** The hours of a day. */
const HOUR = new FieldUnit('hour', 0, 24);

/** The days of a month, without a size because months differ in length. */
const DAY_OF_MONTH = new FieldUnit('day-of-month', 1);

/** The months of a year, shown by name. */
const MONTH = new MonthUnit();

/** The years, shown as plain numbers. */
const YEAR = new YearUnit();

/**
 * Describes parsed cron fields in one English sentence with a 24-hour clock.
 */
export class CronDescriber {
  readonly #fields: CronFields;

  /**
   * Creates a describer for a set of parsed fields.
   *
   * @param {CronFields} fields - Parsed cron fields to describe.
   */
  constructor(fields: CronFields) {
    this.#fields = fields;
  }

  /**
   * Builds the sentence from the time, day, month, and year parts, leaving out parts that do not restrict anything.
   *
   * @returns {string} The sentence, such as `At 04:05 on Monday in August.`
   */
  describe(): string {
    const parts = [this.#describeTime(), this.#describeDays(), this.#describeMonths(), this.#describeYears()];
    return `At ${parts.filter((part) => part !== '').join(' ')}.`;
  }

  /**
   * Describes the second, minute, and hour fields. Clock times are used for one second and one minute when the
   * hours are listed one by one, not as a range or a step.
   *
   * @returns {string} Clock times such as `09:00 and 17:00`, or parts such as `minute 0 past every 2nd hour`.
   * @private
   */
  #describeTime(): string {
    const seconds = this.#fields.second.values;
    const minutes = this.#fields.minute.values;
    const hours = this.#fields.hour.values;

    const hasSingleHours = this.#toEntries(hours, HOUR).every((entry) => entry.isSingleValue);
    if (seconds.length === 1 && minutes.length === 1 && hasSingleHours) {
      return joinList(hours.map((hour) => CronDescriber.#toClockTime(hour, minutes[0], seconds[0])));
    }

    const isAtSecondZero = seconds.length === 1 && seconds[0] === 0;
    const isEveryHour = HOUR.isFull(hours);

    const parts: string[] = [];
    if (!isAtSecondZero) {
      parts.push(this.#describeValues(seconds, SECOND));
    }
    if (isAtSecondZero || !isEveryHour || !MINUTE.isFull(minutes)) {
      parts.push(this.#describeValues(minutes, MINUTE));
    }
    if (!isEveryHour) {
      parts.push(this.#describeValues(hours, HOUR));
    }
    return parts.join(' past ');
  }

  /**
   * Describes the day-of-month and day-of-week fields. When both are restricted, a day runs if it matches at
   * least one of them, so they are joined with `or`, and either one covering every day makes the other irrelevant.
   *
   * @returns {string} The days, or an empty string when no day of the selected months is ruled out.
   * @private
   */
  #describeDays(): string {
    const { dayOfMonth, dayOfWeek } = this.#fields;
    const parts: string[] = [];
    if (!dayOfMonth.isWildcard) {
      if (this.#coversEveryDayOfMonth()) {
        return '';
      }
      parts.push(`on ${this.#describeDayOfMonth()}`);
    }
    if (!dayOfWeek.isWildcard) {
      if (this.#coversEveryDayOfWeek()) {
        return '';
      }
      parts.push(`on ${this.#describeDayOfWeek()}`);
    }
    return parts.join(' or ');
  }

  /**
   * Describes the month field.
   *
   * @returns {string} The months, such as `in January and July`, or an empty string for every month.
   * @private
   */
  #describeMonths(): string {
    const months = this.#fields.month.values;
    return MONTH.isFull(months) ? '' : `in ${this.#describeValues(months, MONTH)}`;
  }

  /**
   * Describes the year field. A wildcard year, or a schedule without a year field, adds nothing.
   *
   * @returns {string} The years, such as `in 2027 and 2029`, or an empty string.
   * @private
   */
  #describeYears(): string {
    const year = this.#fields.year;
    return year && !year.isWildcard ? `in ${this.#describeValues(year.values, YEAR)}` : '';
  }

  /**
   * Describes the day-of-month field, with `L` and `LW` after the numbered days.
   *
   * @returns {string} The days, such as `day-of-month 1 and the last day of the month`.
   * @private
   */
  #describeDayOfMonth(): string {
    const { values } = this.#fields.dayOfMonth;
    const entries = this.#toEntries(CronDescriber.#onlyNumbers(values), DAY_OF_MONTH);
    if (values.includes('L')) {
      entries.push({ text: 'the last day of the month', isSingleValue: false });
    }
    if (values.includes('LW')) {
      entries.push({ text: 'the last weekday of the month', isSingleValue: false });
    }
    return DAY_OF_MONTH.joinEntries(entries);
  }

  /**
   * Describes the day-of-week field, with last weekdays such as `5L` after the others.
   *
   * @returns {string} The weekdays, such as `Monday and the last Wednesday of the month`.
   * @private
   */
  #describeDayOfWeek(): string {
    const { values, nthDay } = this.#fields.dayOfWeek;
    const weekdays = CronDescriber.#toWeekdays(CronDescriber.#onlyNumbers(values));
    const lastWeekdays = CronDescriber.#toWeekdays(
      values.filter((value) => typeof value === 'string').map((value) => parseInt(value, 10)),
    );

    const parts: string[] = [];
    if (!(nthDay > 0)) {
      parts.push(...CronDescriber.#listWeekdays(weekdays));
    } else if (weekdays.length > 0) {
      parts.push(`the ${toOrdinal(nthDay)} ${joinList(weekdays.map((weekday) => WEEKDAY_NAMES[weekday]))}`);
    }
    parts.push(...lastWeekdays.map((weekday) => `the last ${WEEKDAY_NAMES[weekday]}`));

    const isWithinMonth = nthDay > 0 || lastWeekdays.length > 0;
    return isWithinMonth ? `${joinList(parts)} of the month` : joinList(parts);
  }

  /**
   * Checks whether the day-of-month numbers include every day of the longest selected month.
   *
   * @returns {boolean} True when the day-of-month field does not rule out any day.
   * @private
   */
  #coversEveryDayOfMonth(): boolean {
    const { month, dayOfMonth } = this.#fields;
    const longestMonth = Math.max(...month.values.map((value) => CronMonth.daysInMonth[value - 1]));
    const days = CronDescriber.#onlyNumbers(dayOfMonth.values);
    return Array.from({ length: longestMonth }, (_, index) => index + 1).every((day) => days.includes(day));
  }

  /**
   * Checks whether the day-of-week field includes all seven weekdays without a `#` limit.
   *
   * @returns {boolean} True when the day-of-week field does not rule out any day.
   * @private
   */
  #coversEveryDayOfWeek(): boolean {
    const { values, nthDay } = this.#fields.dayOfWeek;
    if (nthDay > 0) {
      return false;
    }
    const weekdays = CronDescriber.#toWeekdays(CronDescriber.#onlyNumbers(values));
    return WEEKDAY_NAMES.every((_, weekday) => weekdays.includes(weekday));
  }

  /**
   * Describes the values of one field together with its unit.
   *
   * @param {number[]} values - Sorted field values.
   * @param {FieldUnit} unit - Unit the values are counted in.
   * @returns {string} Text such as `every minute` or `minute 0 and 30`.
   * @private
   */
  #describeValues(values: number[], unit: FieldUnit): string {
    return unit.isFull(values) ? `every ${unit.name}` : unit.joinEntries(this.#toEntries(values, unit));
  }

  /**
   * Groups field values into ranges and turns those into list entries.
   *
   * @param {number[]} values - Sorted field values.
   * @param {FieldUnit} unit - Unit the values are counted in.
   * @returns {FieldEntry[]} The entries in ascending order.
   * @private
   */
  #toEntries(values: number[], unit: FieldUnit): FieldEntry[] {
    return unit.toEntries(FieldRangeCompactor.compact(values));
  }

  /**
   * Lists weekdays by name. Three or more in a row become one range, counting Sunday as next to Monday.
   *
   * @param {number[]} weekdays - Distinct weekdays from 0 (Monday) to 6 (Sunday), not all seven.
   * @returns {string[]} The weekday names and ranges, ordered by the day they start on.
   * @private
   */
  static #listWeekdays(weekdays: number[]): string[] {
    const isSelected = (weekday: number) => weekdays.includes(weekday % 7);
    const firstDays = weekdays.filter((weekday) => !isSelected(weekday + 6));
    const entries: { weekday: number; text: string }[] = [];
    for (const first of firstDays) {
      const run = [first];
      while (isSelected(first + run.length)) {
        run.push((first + run.length) % 7);
      }
      if (run.length >= 3) {
        const last = run[run.length - 1];
        const text = `every day-of-week from ${WEEKDAY_NAMES[first]} through ${WEEKDAY_NAMES[last]}`;
        entries.push({ weekday: first, text });
      } else {
        entries.push(...run.map((weekday) => ({ weekday, text: WEEKDAY_NAMES[weekday] })));
      }
    }
    return entries.sort((a, b) => a.weekday - b.weekday).map((entry) => entry.text);
  }

  /**
   * Converts cron weekdays, where both 0 and 7 are Sunday, to sorted weekdays that start on Monday.
   *
   * @param {number[]} days - Cron weekdays from 0 to 7.
   * @returns {number[]} Distinct weekdays from 0 (Monday) to 6 (Sunday).
   * @private
   */
  static #toWeekdays(days: number[]): number[] {
    return [...new Set(days.map((day) => (day + 6) % 7))].sort((a, b) => a - b);
  }

  /**
   * Leaves out special values such as `L` and `5L`.
   *
   * @param {readonly (number | string)[]} values - Field values.
   * @returns {number[]} The numeric values in their original order.
   * @private
   */
  static #onlyNumbers(values: readonly (number | string)[]): number[] {
    return values.filter((value) => typeof value === 'number');
  }

  /**
   * Formats a time of day, showing seconds only when they are not zero.
   *
   * @param {number} hour - Hour of day.
   * @param {number} minute - Minute of hour.
   * @param {number} second - Second of minute.
   * @returns {string} The time as `HH:MM` or `HH:MM:SS`.
   * @private
   */
  static #toClockTime(hour: number, minute: number, second: number): string {
    const parts = second === 0 ? [hour, minute] : [hour, minute, second];
    return parts.map((part) => String(part).padStart(2, '0')).join(':');
  }
}
