import { CronField, CronFieldOptions } from './CronField';
import { CronMonth } from './CronMonth';
import { CronChars, CronMax, CronMin, DayOfMonthRange, MonthRange } from './types';

const MIN_DAY = 1;
const MAX_DAY = 31;
const DAY_CHARS = Object.freeze(['L', 'LW']) as CronChars[];

/**
 * Represents the "day of the month" field within a cron expression.
 * @class CronDayOfMonth
 * @extends CronField
 */
export class CronDayOfMonth extends CronField {
  #fullValues?: DayOfMonthRange[];

  /**
   * Creates a "day of the month" field limited to the days the given month has.
   * @param {MonthRange[]} month - Values for the "month" field the days are used with
   * @param {DayOfMonthRange[]} values - Values for the "day of the month" field
   * @param {CronFieldOptions} [options] - Options provided by the parser
   * @returns {CronDayOfMonth}
   */
  static fromMonth(month: MonthRange[], values: DayOfMonthRange[], options?: CronFieldOptions): CronDayOfMonth {
    if (month.length !== 1) {
      return new CronDayOfMonth(values, options);
    }

    const daysInMonth = CronMonth.daysInMonth[month[0] - 1];
    const days = values.filter((value) => typeof value !== 'number' || value <= daysInMonth);
    const field = new CronDayOfMonth(days.length > 0 ? days : values, options);
    field.#fullValues = values;
    return field;
  }

  /** Restore explicit days removed for a shorter month when a new month has them. */
  forMonth(month: MonthRange[]): CronDayOfMonth {
    if (!this.#fullValues) {
      return this;
    }
    // Preserve the field when the new month adds no days.
    const field = CronDayOfMonth.fromMonth(month, this.#fullValues, this.options);
    return field.values.length > this.values.length ? field : this;
  }

  /**
   * Returns the maximum day-of-month value for plain `H` given the parsed month values.
   * Caps February at 28 so hashed expressions remain valid in non-leap years.
   * @param {MonthRange[]} month - Values for the "month" field
   * @returns {number}
   */
  static hashMax(month: MonthRange[]): number {
    return Math.max(...month.map((m) => (m === 2 ? 28 : CronMonth.daysInMonth[m - 1])));
  }

  static get min(): CronMin {
    return MIN_DAY;
  }

  static get max(): CronMax {
    return MAX_DAY;
  }

  static get chars(): CronChars[] {
    return DAY_CHARS;
  }
  static get validChars(): RegExp {
    return /^(?:[?,*\dLWH/-]|H\(\d+-\d+\))+$/;
  }
  /**
   * CronDayOfMonth constructor. Initializes the "day of the month" field with the provided values.
   * @param {DayOfMonthRange[]} values - Values for the "day of the month" field
   * @param {CronFieldOptions} [options] - Options provided by the parser
   * @throws {Error} if validation fails
   */
  constructor(values: DayOfMonthRange[], options?: CronFieldOptions) {
    super(values, options);
    this.validate();
  }

  /**
   * Returns an array of allowed values for the "day of the month" field.
   * @returns {DayOfMonthRange[]}
   */
  get values(): DayOfMonthRange[] {
    return super.values as DayOfMonthRange[];
  }
}
