import { CronYear } from './fields/index.js';
import type { FieldRange } from './FieldRangeCompactor.js';
import { joinList, toOrdinal } from './utils/text.js';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** One item in a field's list. isSingleValue is true for a lone value whose text does not name the unit yet. */
export interface FieldEntry {
  readonly text: string;
  readonly isSingleValue: boolean;
}

/**
 * Unit that a numeric cron field counts in, such as minutes or hours.
 */
export class FieldUnit {
  readonly #name: string;
  readonly #min: number;
  readonly #size?: number;

  /**
   * Creates a unit.
   *
   * @param {string} name - Singular unit name used in the text.
   * @param {number} min - Smallest value of the field.
   * @param {number} [size] - Number of values in the full field, or omitted when it varies, as for days of a month.
   */
  constructor(name: string, min: number, size?: number) {
    this.#name = name;
    this.#min = min;
    this.#size = size;
  }

  /**
   * Returns the singular unit name.
   *
   * @returns {string} The unit name.
   */
  get name(): string {
    return this.#name;
  }

  /**
   * Checks whether the values are all the values the field can have.
   *
   * @param {readonly number[]} values - Distinct field values.
   * @returns {boolean} True when no value is missing. Always false for a unit without a fixed size.
   */
  isFull(values: readonly number[]): boolean {
    return values.length === this.#size;
  }

  /**
   * Turns the ranges of one field into list entries.
   *
   * @param {readonly FieldRange[]} ranges - All ranges of the field, with numeric bounds.
   * @returns {FieldEntry[]} The entries in the order of the ranges.
   */
  toEntries(ranges: readonly FieldRange[]): FieldEntry[] {
    if (ranges.length === 1 && this.#isWholeFieldInSteps(ranges[0])) {
      return [{ text: this.#everyStep(ranges[0].step as number), isSingleValue: false }];
    }
    return ranges.flatMap((range) => this.#rangeToEntries(range));
  }

  /**
   * Joins entries into a list. The unit is named once when all entries are single values, otherwise in every entry.
   *
   * @param {readonly FieldEntry[]} entries - Entries of one field.
   * @returns {string} Text such as `minute 0 and 30` or `every minute from 1 through 5 and minute 30`.
   */
  joinEntries(entries: readonly FieldEntry[]): string {
    if (entries.every((entry) => entry.isSingleValue)) {
      return this.withName(joinList(entries.map((entry) => entry.text)));
    }
    return joinList(entries.map((entry) => (entry.isSingleValue ? this.withName(entry.text) : entry.text)));
  }

  /**
   * Returns the text for one value of the field.
   *
   * @param {number} value - Field value.
   * @returns {string} The value as shown in the sentence.
   * @protected
   */
  protected valueText(value: number): string {
    return String(value);
  }

  /**
   * Puts the unit name in front of one or more listed values.
   *
   * @param {string} text - Text of the values.
   * @returns {string} The text with the unit name, such as `hour 9`.
   * @protected
   */
  protected withName(text: string): string {
    return `${this.#name} ${text}`;
  }

  /**
   * Turns one range into entries. One or two values are listed, and so are three values with a step above 1.
   * Anything else is named as a range.
   *
   * @param {FieldRange} range - Range with numeric bounds.
   * @returns {FieldEntry[]} One entry for a range, or one entry for each listed value.
   * @private
   */
  #rangeToEntries(range: FieldRange): FieldEntry[] {
    const { count, step = 1 } = range;
    const start = range.start as number;
    if (count > 3 || (count === 3 && step === 1)) {
      const end = start + (count - 1) * step;
      const text = `${this.#everyStep(step)} from ${this.valueText(start)} through ${this.valueText(end)}`;
      return [{ text, isSingleValue: false }];
    }
    return Array.from({ length: count }, (_, index) => ({
      text: this.valueText(start + index * step),
      isSingleValue: true,
    }));
  }

  /**
   * Checks whether a range runs through the whole field in even steps, so that the step also holds across
   * the end of the field.
   *
   * @param {FieldRange} range - Range with numeric bounds.
   * @returns {boolean} True for three or more values that divide the field evenly.
   * @private
   */
  #isWholeFieldInSteps({ start, count, step = 1 }: FieldRange): boolean {
    return count >= 3 && start === this.#min && count * step === this.#size;
  }

  /**
   * Names every value, or every nth value, of the unit.
   *
   * @param {number} step - Distance between the values.
   * @returns {string} Text such as `every minute` or `every 5th minute`.
   * @private
   */
  #everyStep(step: number): string {
    return step === 1 ? `every ${this.#name}` : `every ${toOrdinal(step)} ${this.#name}`;
  }
}

/**
 * Month unit, which shows month names and does not need the word "month" in front of them.
 */
export class MonthUnit extends FieldUnit {
  /**
   * Creates the month unit.
   */
  constructor() {
    super('month', 1, MONTH_NAMES.length);
  }

  /**
   * Returns the name of a month.
   *
   * @param {number} month - One-based month (1 to 12).
   * @returns {string} The English month name.
   * @protected
   */
  protected override valueText(month: number): string {
    return MONTH_NAMES[month - 1];
  }

  /**
   * Returns the month names unchanged.
   *
   * @param {string} text - Text of the months.
   * @returns {string} The same text.
   * @protected
   */
  protected override withName(text: string): string {
    return text;
  }
}

/**
 * Year unit, which shows the years as numbers and does not need the word "year" in front of them.
 */
export class YearUnit extends FieldUnit {
  /**
   * Creates the year unit. It has no size, so a full set of years still names its first and last year.
   */
  constructor() {
    super('year', CronYear.min);
  }

  /**
   * Returns the years unchanged.
   *
   * @param {string} text - Text of the years.
   * @returns {string} The same text.
   * @protected
   */
  protected override withName(text: string): string {
    return text;
  }
}
