import { CronChars, CronMax, CronMin, SixtyRange } from './types.js';
import { CronField, CronFieldOptions } from './CronField.js';

const MIN_SECOND = 0;
const MAX_SECOND = 59;
const SECOND_CHARS: readonly CronChars[] = Object.freeze([]);

/**
 * Represents the "second" field within a cron expression.
 * @class CronSecond
 * @extends CronField
 */
export class CronSecond extends CronField {
  static get min(): CronMin {
    return MIN_SECOND;
  }
  static get max(): CronMax {
    return MAX_SECOND;
  }
  static get chars(): readonly CronChars[] {
    return SECOND_CHARS;
  }

  /**
   * CronSecond constructor. Initializes the "second" field with the provided values.
   * @param {SixtyRange[]} values - Values for the "second" field
   * @param {CronFieldOptions} [options] - Options provided by the parser
   */
  constructor(values: SixtyRange[], options?: CronFieldOptions) {
    super(values, options);
    this.validate();
  }

  /**
   * Returns an array of allowed values for the "second" field.
   * @returns {SixtyRange[]}
   */
  get values(): SixtyRange[] {
    return super.values as SixtyRange[];
  }

  /**
   * Indicates whether the seconds field was explicitly specified.
   * This is true when the expression was parsed from a six-field input.
   * Without a raw value (a five-field expression, an @ alias, or a field
   * built by hand) it counts as explicit unless its values are exactly
   * `[0]`, the default those inputs produce.
   * @returns {boolean}
   */
  get isExplicit(): boolean {
    const values = this.values;
    return this.options.rawValue !== '' || !(values.length === 1 && values[0] === 0);
  }
}
