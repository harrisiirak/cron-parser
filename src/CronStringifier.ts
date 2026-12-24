import type { CronFields } from './CronFieldCollection';
import { CronDayOfMonth, CronDayOfWeek, CronField, CronMonth } from './fields';
import { FieldRangeCompactor, type FieldRange } from './FieldRangeCompactor';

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
   * either form.
   * @returns {string} The formatted cron string.
   */
  stringify(includeSeconds?: boolean): string {
    const include = includeSeconds ?? this.#fields.second.isExplicit;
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
    return arr.join(' ');
  }

  /**
   * Returns a string representation of one cron field. A day of month is measured against the months of this
   * set of fields.
   *
   * @param {CronField} field - The cron field to stringify.
   * @returns {string} The stringified cron field.
   */
  stringifyField(field: CronField): string {
    let max = field.max;
    let values = field.values;
    if (field instanceof CronDayOfWeek) {
      max = 6;
      // 7 is Sunday like 0, and L items sort after the numbers, so 7 is not always last
      values = this.#fields.dayOfWeek.values.filter((value) => value !== 7);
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
   * @param {FieldRange} range - The range to handle, with numeric bounds.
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
      const isDayField = field instanceof CronDayOfMonth || field instanceof CronDayOfWeek;
      if (isDayField && !field.isWildcard) {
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
   * Writes a range of several values as `start-end`, as `start-end/step`, or as a list of its values when the
   * step fills the range.
   *
   * @param {FieldRange} range - The range to handle, with numeric bounds.
   * @returns {string} The stringified range.
   * @private
   */
  static #stringifyRange(range: FieldRange): string {
    const step = range.step;
    if (step === 1) {
      return `${range.start}-${range.end}`;
    }

    const multiplier = range.start === 0 ? range.count - 1 : range.count;
    /* istanbul ignore if */
    if (!step) {
      throw new Error('Unexpected range step');
    }
    /* istanbul ignore if */
    if (!range.end) {
      throw new Error('Unexpected range end');
    }
    if (step * multiplier > range.end) {
      const mapFn = (_: number, index: number) => {
        /* istanbul ignore if */
        if (typeof range.start !== 'number') {
          throw new Error('Unexpected range start');
        }
        return index % step === 0 ? range.start + index : null;
      };
      /* istanbul ignore if */
      if (typeof range.start !== 'number') {
        throw new Error('Unexpected range start');
      }
      const seed = { length: range.end - range.start + 1 };
      return Array.from(seed, mapFn)
        .filter((value) => value !== null)
        .join(',');
    }

    return `${range.start}-${range.end}/${step}`;
  }
}
