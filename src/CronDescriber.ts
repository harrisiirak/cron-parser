import type { CronFields, FieldRange } from './CronFieldCollection';
import { CronMonth } from './fields';
import { joinList, toOrdinal } from './utils/text';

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
const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Groups sorted numbers into evenly stepped ranges. */
type RangeCompactor = (values: number[]) => FieldRange[];

/** One item in a field's list. isSingleValue is true for a lone value whose text does not name the unit yet. */
interface FieldEntry {
  readonly text: string;
  readonly isSingleValue: boolean;
}

/**
 * Describes parsed cron fields in one English sentence with a 24-hour clock.
 */
export class CronDescriber {
  readonly #fields: CronFields;
  readonly #compact: RangeCompactor;

  /**
   * Creates a describer for a set of parsed fields.
   *
   * @param {CronFields} fields - Parsed cron fields to describe.
   * @param {RangeCompactor} compact - Groups sorted numbers into ranges. Passed in so that this file does not
   * import `CronFieldCollection` at load time, which would be a circular import.
   */
  constructor(fields: CronFields, compact: RangeCompactor) {
    this.#fields = fields;
    this.#compact = compact;
  }

  /**
   * Builds the sentence from the time, day, and month parts, leaving out parts that do not restrict anything.
   *
   * @returns {string} The sentence, such as `At 04:05 on Monday in August.`
   */
  describe(): string {
    const parts = [this.#describeTime(), this.#describeDays(), this.#describeMonths()];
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
    return unit.toEntries(this.#compact(values));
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

/**
 * Unit that a numeric cron field counts in, such as minutes or hours.
 */
class FieldUnit {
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
class MonthUnit extends FieldUnit {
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

const SECOND = new FieldUnit('second', 0, 60);
const MINUTE = new FieldUnit('minute', 0, 60);
const HOUR = new FieldUnit('hour', 0, 24);
const DAY_OF_MONTH = new FieldUnit('day-of-month', 1);
const MONTH = new MonthUnit();
