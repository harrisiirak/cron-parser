import {
  CronSecond,
  CronMinute,
  CronHour,
  CronDayOfMonth,
  CronMonth,
  CronDayOfWeek,
  CronField,
  SerializedCronField,
} from './fields/index.js';
import { SixtyRange, HourRange, DayOfMonthRange, MonthRange, DayOfWeekRange } from './fields/types.js';
import { CronDescriber } from './CronDescriber.js';
import { CronStringifier } from './CronStringifier.js';
import { FieldRangeCompactor, type FieldRange, type FieldRangeValue } from './FieldRangeCompactor.js';

export type { FieldRange } from './FieldRangeCompactor.js';

export type CronFields = {
  second: CronSecond;
  minute: CronMinute;
  hour: CronHour;
  dayOfMonth: CronDayOfMonth;
  month: CronMonth;
  dayOfWeek: CronDayOfWeek;
};

export type CronFieldOverride = {
  second?: CronSecond | SixtyRange[];
  minute?: CronMinute | SixtyRange[];
  hour?: CronHour | HourRange[];
  dayOfMonth?: CronDayOfMonth | DayOfMonthRange[];
  month?: CronMonth | MonthRange[];
  dayOfWeek?: CronDayOfWeek | DayOfWeekRange[];
};

export type SerializedCronFields = {
  second: SerializedCronField;
  minute: SerializedCronField;
  hour: SerializedCronField;
  dayOfMonth: SerializedCronField;
  month: SerializedCronField;
  dayOfWeek: SerializedCronField;
};

/**
 * Represents a complete set of cron fields.
 * @class CronFieldCollection
 */
export class CronFieldCollection {
  readonly #second: CronSecond;
  readonly #minute: CronMinute;
  readonly #hour: CronHour;
  readonly #dayOfMonth: CronDayOfMonth;
  readonly #month: CronMonth;
  readonly #dayOfWeek: CronDayOfWeek;

  /**
   * Creates a new CronFieldCollection instance by partially overriding fields from an existing one.
   * @param {CronFieldCollection} base - The base CronFieldCollection to copy fields from
   * @param {CronFieldOverride} fields - The fields to override, can be CronField instances or raw values
   * @returns {CronFieldCollection} A new CronFieldCollection instance
   * @example
   * const base = new CronFieldCollection({
   *   second: new CronSecond([0]),
   *   minute: new CronMinute([0]),
   *   hour: new CronHour([12]),
   *   dayOfMonth: new CronDayOfMonth([1]),
   *   month: new CronMonth([1]),
   *   dayOfWeek: new CronDayOfWeek([1])
   * });
   *
   * // Using CronField instances
   * const modified1 = CronFieldCollection.from(base, {
   *   hour: new CronHour([15]),
   *   minute: new CronMinute([30])
   * });
   *
   * // Using raw values
   * const modified2 = CronFieldCollection.from(base, {
   *   hour: [15],        // Will create new CronHour
   *   minute: [30]       // Will create new CronMinute
   * });
   */
  static from(base: CronFieldCollection, fields: CronFieldOverride): CronFieldCollection {
    const month = this.resolveField(CronMonth, base.month, fields.month);
    let dayOfMonth = this.resolveField(CronDayOfMonth, base.dayOfMonth, fields.dayOfMonth);
    if ((fields.month || fields.dayOfMonth) && dayOfMonth.isWildcard) {
      // A parsed wildcard only contains the days of the original month (e.g. 1-29 for February).
      const days = Array.from({ length: CronDayOfMonth.max }, (_, i) => (i + 1) as DayOfMonthRange);
      dayOfMonth = CronDayOfMonth.fromMonth(month.values, days, {
        rawValue: dayOfMonth.hasQuestionMarkChar ? '?' : '*',
      });
    }

    return new CronFieldCollection({
      second: this.resolveField(CronSecond, base.second, fields.second),
      minute: this.resolveField(CronMinute, base.minute, fields.minute),
      hour: this.resolveField(CronHour, base.hour, fields.hour),
      dayOfMonth,
      month,
      dayOfWeek: this.resolveField(CronDayOfWeek, base.dayOfWeek, fields.dayOfWeek),
    });
  }

  /**
   * Resolves a field value, either using the provided CronField instance or creating a new one from raw values.
   * @param constructor - The constructor for creating new field instances
   * @param baseField - The base field to use if no override is provided
   * @param fieldValue - The override value, either a CronField instance or raw values
   * @returns The resolved CronField instance
   * @private
   */
  private static resolveField<T extends CronField, V extends any[]>(
    constructor: new (values: V) => T,
    baseField: T,
    fieldValue: T | V | undefined,
  ): T {
    if (!fieldValue) {
      return baseField;
    }
    if (fieldValue instanceof CronField) {
      return fieldValue as T;
    }
    return new constructor(fieldValue as V);
  }

  /**
   * CronFieldCollection constructor. Initializes the cron fields with the provided values.
   * @param {CronFields} param0 - The cron fields values
   * @throws {Error} if validation fails
   * @example
   * const cronFields = new CronFieldCollection({
   *   second: new CronSecond([0]),
   *   minute: new CronMinute([0, 30]),
   *   hour: new CronHour([9]),
   *   dayOfMonth: new CronDayOfMonth([15]),
   *   month: new CronMonth([1]),
   *   dayOfWeek: new CronDayOfTheWeek([1, 2, 3, 4, 5]),
   * })
   *
   * console.log(cronFields.second.values); // [0]
   * console.log(cronFields.minute.values); // [0, 30]
   * console.log(cronFields.hour.values); // [9]
   * console.log(cronFields.dayOfMonth.values); // [15]
   * console.log(cronFields.month.values); // [1]
   * console.log(cronFields.dayOfWeek.values); // [1, 2, 3, 4, 5]
   */
  constructor({ second, minute, hour, dayOfMonth, month, dayOfWeek }: CronFields) {
    if (!second) {
      throw new Error('Validation error, Field second is missing');
    }
    if (!minute) {
      throw new Error('Validation error, Field minute is missing');
    }
    if (!hour) {
      throw new Error('Validation error, Field hour is missing');
    }
    if (!dayOfMonth) {
      throw new Error('Validation error, Field dayOfMonth is missing');
    }
    if (!month) {
      throw new Error('Validation error, Field month is missing');
    }
    if (!dayOfWeek) {
      throw new Error('Validation error, Field dayOfWeek is missing');
    }

    // Only an explicit day of month that can never occur is invalid. When the
    // day of week is restricted it rescues the expression (day of month and day
    // of week combine with OR), so the day of month need not be reachable.
    // With several months, the expression is valid if the smallest day of
    // month fits in at least one of them.
    if (!dayOfMonth.hasLastChar && !dayOfMonth.hasLastWeekdayChar && dayOfWeek.isWildcard) {
      const longestMonth = Math.max(...month.values.map((value) => CronMonth.daysInMonth[value - 1]));
      if (!(parseInt(dayOfMonth.values[0] as string, 10) <= longestMonth)) {
        throw new Error('Invalid explicit day of month definition');
      }
    }

    this.#second = second;
    this.#minute = minute;
    this.#hour = hour;
    this.#month = month;
    this.#dayOfWeek = dayOfWeek;
    this.#dayOfMonth = dayOfMonth;
  }

  /**
   * Returns the second field.
   * @returns {CronSecond}
   */
  get second(): CronSecond {
    return this.#second;
  }

  /**
   * Returns the minute field.
   * @returns {CronMinute}
   */
  get minute(): CronMinute {
    return this.#minute;
  }

  /**
   * Returns the hour field.
   * @returns {CronHour}
   */
  get hour(): CronHour {
    return this.#hour;
  }

  /**
   * Returns the day of the month field.
   * @returns {CronDayOfMonth}
   */
  get dayOfMonth(): CronDayOfMonth {
    return this.#dayOfMonth;
  }

  /**
   * Returns the month field.
   * @returns {CronMonth}
   */
  get month(): CronMonth {
    return this.#month;
  }

  /**
   * Returns the day of the week field.
   * @returns {CronDayOfWeek}
   */
  get dayOfWeek(): CronDayOfWeek {
    return this.#dayOfWeek;
  }

  /**
   * Groups sorted field values into evenly stepped ranges.
   *
   * @param {readonly FieldRangeValue[]} input - The cron fields values
   * @static
   * @returns {FieldRange[]} The compacted cron fields
   */
  static compactField(input: readonly FieldRangeValue[]): FieldRange[] {
    return FieldRangeCompactor.compact(input);
  }

  /**
   * Returns a string representation of one cron field. A day of month is measured against the months of this
   * set of fields.
   *
   * @param {CronField} field - The cron field to stringify
   * @returns {string} The stringified cron field
   */
  stringifyField(field: CronField): string {
    return new CronStringifier(this).stringifyField(field);
  }

  /**
   * Returns a string representation of the cron field values.
   * @param {boolean} [includeSeconds] - Whether to include seconds in the output.
   * When omitted, the field count of the parsed input is kept: seconds are
   * included when the input had a seconds field. For hand-built fields
   * without a raw value, seconds are included unless they are exactly `[0]`.
   * Pass `true` or `false` to force either form.
   * @returns {string} The formatted cron string
   */
  stringify(includeSeconds?: boolean): string {
    return new CronStringifier(this).stringify(includeSeconds);
  }

  /**
   * Describes in one English sentence when the fields run, using a 24-hour clock.
   * @returns {string} - The sentence, for example "At 04:05." for `5 4 * * *`.
   * @example
   * // "At 04:05."
   * CronExpressionParser.parse('5 4 * * *').fields.describe();
   */
  describe(): string {
    return new CronDescriber(this).describe();
  }

  /**
   * Returns a serialized representation of the cron fields values.
   * @returns {SerializedCronFields} An object containing the cron field values
   */
  serialize(): SerializedCronFields {
    return {
      second: this.#second.serialize(),
      minute: this.#minute.serialize(),
      hour: this.#hour.serialize(),
      dayOfMonth: this.#dayOfMonth.serialize(),
      month: this.#month.serialize(),
      dayOfWeek: this.#dayOfWeek.serialize(),
    };
  }
}
