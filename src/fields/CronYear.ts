import { CronField, CronFieldOptions } from './CronField.js';
import { CronMax, CronMin, YearRange } from './types.js';

const MIN_YEAR = 1970;
const MAX_YEAR = 2199;

/**
 * Represents the "year" field within a cron expression.
 * @class CronYear
 * @extends CronField
 */
export class CronYear extends CronField {
  /**
   * Returns the first year allowed in the "year" field.
   *
   * @returns {CronMin} The first year, 1970.
   */
  static get min(): CronMin {
    return MIN_YEAR;
  }

  /**
   * Returns the last year allowed in the "year" field.
   *
   * @returns {CronMax} The last year, 2199.
   */
  static get max(): CronMax {
    return MAX_YEAR;
  }

  /**
   * Returns the regular expression for the characters allowed in the "year" field.
   *
   * @returns {RegExp} Digits, `*`, `,`, `-` and `/`.
   */
  static get validChars(): RegExp {
    return /^[\d*,/-]+$/;
  }

  /**
   * Creates the "year" field with the provided values.
   * Only a raw text of exactly `*`, or the `wildcard` option, makes the field a wildcard.
   *
   * @param {YearRange[]} values - Values for the "year" field.
   * @param {CronFieldOptions} [options] - Options provided by the parser.
   * @throws {Error} if validation fails.
   */
  constructor(values: YearRange[], options: CronFieldOptions = { rawValue: '' }) {
    super(values, { ...options, wildcard: options.wildcard ?? options.rawValue === '*' });
    this.validate();
  }

  /**
   * Returns an array of allowed values for the "year" field.
   *
   * @returns {YearRange[]} The years in this field.
   */
  get values(): YearRange[] {
    return super.values as YearRange[];
  }

  /**
   * Checks that every year is a whole number, then runs the range and duplicate checks of the base field.
   *
   * @throws {Error} if a year is not a whole number, is out of range, or is repeated.
   */
  validate(): void {
    const fraction = this.values.find((value) => !Number.isInteger(value));
    if (fraction !== undefined) {
      throw new Error(
        `${this.constructor.name} Validation error, got value ${fraction} expected range ${this.min}-${this.max}`,
      );
    }
    super.validate();
  }
}
