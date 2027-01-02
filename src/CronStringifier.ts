import type { CronFields } from './CronFieldCollection.js';
import { CronDayOfMonth, CronDayOfWeek, CronField, CronMonth, CronYear } from './fields/index.js';
import { FieldRangeCompactor, type FieldRange } from './FieldRangeCompactor.js';

/**
 * Turns the fields of a cron expression back into text.
 */
export class CronStringifier {
  readonly #fields: CronFields;

  /**
   * Creates a stringifier for a set of cron fields.
   *
   * @param {CronFields} fields - The cron fields to turn into text.
   */
  constructor(fields: CronFields) {
    this.#fields = fields;
  }

  /**
   * Returns a string representation of the cron field values.
   *
   * @param {boolean} [includeSeconds] - Whether to include seconds in the output. When omitted, the field count
   * of the parsed input is kept: seconds are included when the input had a seconds field. For hand-built fields
   * without a raw value, seconds are included unless they are exactly `[0]`. Pass `true` or `false` to force
   * either form. A year field is written last, and the seconds are written with it. Pass `false` to leave out
   * the seconds and a wildcard year; a restricted year cannot be left out this way.
   * @returns {string} The formatted cron string.
   * @throws {Error} If `includeSeconds` is `false` and the year field is restricted.
   */
  stringify(includeSeconds?: boolean): string {
    const { year } = this.#fields;
    if (includeSeconds === false && year && !year.isWildcard) {
      throw new Error('A year field cannot be written without a seconds field');
    }

    // A year needs the seconds in front of it, so writing the year writes the seconds too
    const yearText = year && includeSeconds !== false ? this.stringifyField(year) : undefined;
    const include = yearText !== undefined || (includeSeconds ?? this.#fields.second.isExplicit);
    const arr = [];
    if (include) {
      arr.push(this.stringifyField(this.#fields.second)); // second
    }

    arr.push(
      this.stringifyField(this.#fields.minute), // minute
      this.stringifyField(this.#fields.hour), // hour
      this.stringifyField(this.#fields.dayOfMonth), // dayOfMonth
      this.stringifyField(this.#fields.month), // month
      this.stringifyField(this.#fields.dayOfWeek), // dayOfWeek
    );
    if (yearText !== undefined) {
      arr.push(yearText); // year
    }
    return arr.join(' ');
  }

  /**
   * Returns a string representation of one cron field. A day of month is measured against the months of this
   * set of fields. A wildcard year is written as `*`, whatever years it holds.
   *
   * @param {CronField} field - The cron field to stringify.
   * @returns {string} The stringified cron field.
   */
  stringifyField(field: CronField): string {
    if (field instanceof CronYear && field.isWildcard) {
      return '*';
    }
    let max = field.max;
    let values = field.values;
    if (field instanceof CronDayOfWeek) {
      if (field.nthDay > 0) {
        const weekdays = new Set(values.map((value) => (value === 7 ? 0 : value)));
        if (weekdays.size === 7 && [...weekdays].every((value) => typeof value === 'number')) {
          return `*#${field.nthDay}`;
        }
        if (weekdays.size > 1) {
          throw new Error('Cannot stringify multiple weekdays with nthDayOfWeek');
        }
      }
      max = 6;
      // 7 is Sunday like 0, and L items sort after the numbers, so 7 is not always last
      values = field.values.filter((value) => value !== 7);
    }
    if (field instanceof CronDayOfMonth) {
      max =
        this.#fields.month.values.length === 1 ? CronMonth.daysInMonth[this.#fields.month.values[0] - 1] : field.max;
    }

    const ranges = FieldRangeCompactor.compact(values);
    if (ranges.length === 1) {
      const singleRangeResult = CronStringifier.#stringifyWholeField(field, ranges[0], max);
      if (singleRangeResult) {
        return singleRangeResult;
      }
    }
    return ranges
      .map((range) => {
        const value = range.count === 1 ? range.start.toString() : CronStringifier.#stringifyRange(range);
        if (field instanceof CronDayOfWeek && field.nthDay > 0) {
          return `${value}#${field.nthDay}`;
        }
        return value;
      })
      .join(',');
  }

  /**
   * Writes a range that covers the whole field as a wildcard, or as a step over the whole field. Any other range
   * is not written here.
   *
   * @param {CronField} field - The cron field to stringify.
   * @param {FieldRange} range - The only range of the field.
   * @param {number} max - The maximum value for the field.
   * @returns {string | null} The stringified range, or null if it cannot be stringified.
   * @private
   */
  static #stringifyWholeField(field: CronField, range: FieldRange, max: number): string | null {
    const step = range.step;
    if (!step) {
      return null;
    }
    if (step === 1 && range.start === field.min && range.end && range.end >= max) {
      const isDayOrYearField =
        field instanceof CronDayOfMonth || field instanceof CronDayOfWeek || field instanceof CronYear;
      if (isDayOrYearField && !field.isWildcard) {
        return null;
      }
      return field.hasQuestionMarkChar ? '?' : '*';
    }
    if (step !== 1 && range.start === field.min && range.end && range.end >= max - step + 1) {
      return `*/${step}`;
    }
    return null;
  }

  /**
   * Writes a range of several values as `start-end`, as `start-end/step`, or as a list of its values when it
   * starts above 0 but below its step.
   *
   * @param {FieldRange} range - The range to handle, with numeric bounds.
   * @returns {string} The stringified range.
   * @private
   */
  static #stringifyRange(range: FieldRange): string {
    // compact() always sets these on a range of several values
    const { start, count, end, step } = range as Required<FieldRange> & { start: number };
    if (step === 1) {
      return `${start}-${end}`;
    }

    const multiplier = start === 0 ? count - 1 : count;
    if (step * multiplier > end) {
      return Array.from({ length: count }, (_, index) => start + index * step).join(',');
    }

    return `${start}-${end}/${step}`;
  }
}
