import type { RawCronFields } from './CronExpressionParser.js';
import type { CronSyntaxFeature } from './CronSyntax.js';

/**
 * The words that name each feature in a syntax error message. The keys are plain strings, not taken from CronSyntaxFeature,
 * so this table does not depend on the order in which the modules load.
 */
const FEATURE_WORDS: Record<CronSyntaxFeature, string> = {
  secondsField: 'a seconds field',
  missingFields: 'an expression with fewer than five fields',
  predefinedExpressions: 'a predefined expression',
  extraPredefinedExpressions: 'a predefined expression outside standard cron',
  monthAndWeekdayNames: 'a month or weekday name',
  stepValues: 'a step (/)',
  stepFromSingleValue: 'a step from a single value',
  sundayAsSeven: 'Sunday as 7',
  questionMark: 'a question mark (?)',
  lastDay: 'last day (L)',
  lastWeekday: 'last weekday (LW)',
  nthWeekday: 'nth weekday (#)',
  hashedValues: 'a hashed value (H)',
};

/**
 * Error thrown when an expression uses a feature that the syntax option does not allow.
 */
export class CronSyntaxError extends Error {
  readonly feature: CronSyntaxFeature;
  // Declared rather than a class field, so that the property is absent when the error is not about one field
  declare readonly field?: keyof RawCronFields;
  readonly value: string;

  /**
   * Creates the error for the first feature that is used and not allowed.
   *
   * @param {CronSyntaxFeature} feature - The feature that is not allowed.
   * @param {string} value - The text of the field when `field` is set, or the trimmed expression otherwise.
   * @param {keyof RawCronFields} [field] - The field the feature was found in, when it was found in one field.
   */
  constructor(feature: CronSyntaxFeature, value: string, field?: keyof RawCronFields) {
    super(
      field === undefined
        ? `Syntax error, ${FEATURE_WORDS[feature]} is not allowed, got expression: ${value}`
        : `Syntax error, ${FEATURE_WORDS[feature]} is not allowed in the ${field} field, got value: ${value}`,
    );
    this.name = 'CronSyntaxError';
    this.feature = feature;
    if (field !== undefined) {
      this.field = field;
    }
    this.value = value;
  }
}
