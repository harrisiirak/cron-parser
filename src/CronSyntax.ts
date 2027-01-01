import { CronSyntaxError } from './CronSyntaxError.js';
import { isPlainObject } from './utils/object.js';

/** The parts of the cron syntax that an option can allow or refuse. */
export const CronSyntaxFeature = {
  /** a sixth field in front, for seconds */
  SecondsField: 'secondsField',
  /** a seventh field at the end, for years; it has to be allowed by name */
  YearField: 'yearField',
  /** fewer than five fields, or an empty expression; the missing ones are filled in */
  MissingFields: 'missingFields',
  /** the names Linux cron knows: `@yearly`, `@annually`, `@monthly`, `@weekly`, `@daily`, `@midnight`, `@hourly` */
  PredefinedExpressions: 'predefinedExpressions',
  /** the names only this library knows: `@minutely`, `@secondly`, `@weekdays`, `@weekends` */
  ExtraPredefinedExpressions: 'extraPredefinedExpressions',
  /** `JAN`-`DEC` and `SUN`-`SAT`, in any case */
  MonthAndWeekdayNames: 'monthAndWeekdayNames',
  /** a step after `*`, `?` or a range */
  StepValues: 'stepValues',
  /** a step after a single value, read as "from this value to the end" */
  StepFromSingleValue: 'stepFromSingleValue',
  /** `7` for Sunday in the day of week */
  SundayAsSeven: 'sundayAsSeven',
  /** `?` in place of `*` */
  QuestionMark: 'questionMark',
  /** `L` in the day of month, and a weekday followed by `L` in the day of week */
  LastDay: 'lastDay',
  /** `LW` in the day of month: the last weekday of the month */
  LastWeekday: 'lastWeekday',
  /** `#` in the day of week */
  NthWeekday: 'nthWeekday',
  /** `H` in any of its forms */
  HashedValues: 'hashedValues',
} as const;

/** One of the `CronSyntaxFeature` values. */
export type CronSyntaxFeature = (typeof CronSyntaxFeature)[keyof typeof CronSyntaxFeature];

/** The named sets of allowed features. */
export const CronSyntaxPreset = {
  /** plain POSIX cron: five fields with numbers, `*`, lists and ranges, and none of the features above */
  Posix: 'posix',
  /** Linux cron: POSIX plus `PredefinedExpressions`, `MonthAndWeekdayNames`, `StepValues` and `SundayAsSeven` */
  Crontab: 'crontab',
  /** what the parser accepts without a syntax option: every feature but the year field */
  Default: 'default',
} as const;

/** One of the `CronSyntaxPreset` values. */
export type CronSyntaxPreset = (typeof CronSyntaxPreset)[keyof typeof CronSyntaxPreset];

/** A syntax built from another one, or from nothing when `extends` is left out. */
export type CronSyntaxDefinition =
  | {
      extends?: CronSyntaxOption;
      allow?: readonly CronSyntaxFeature[];
      deny?: undefined;
    }
  | {
      extends: CronSyntaxOption;
      allow?: readonly CronSyntaxFeature[];
      deny: readonly CronSyntaxFeature[];
    };

/** What the `syntax` option takes: the name of a preset, or a definition. */
export type CronSyntaxOption = CronSyntaxPreset | CronSyntaxDefinition;

/** The text of each field, before it is parsed. */
export type RawCronFields = {
  second: string;
  minute: string;
  hour: string;
  dayOfMonth: string;
  month: string;
  dayOfWeek: string;
  year?: string;
};

/** The names of the fields, in the order in which the fields are checked. */
const FIELD_NAMES = ['second', 'minute', 'hour', 'dayOfMonth', 'month', 'dayOfWeek', 'year'] as const;

/** The name of a field, as a syntax error gives it. */
export type CronFieldName = (typeof FIELD_NAMES)[number];

/** An expression split into its raw fields, before any of them is parsed. */
export type RawCronExpression = {
  fields: RawCronFields;
  fieldCount: number; // counted before missing fields are filled in; 0 for an empty expression
  hasSecondsField: boolean;
  isPredefined: boolean;
  input: string; // the expression given to parse(), trimmed
  source: string; // the text the fields are read from: the expression as given, or what it stands for
};

/** Every feature, in the order in which a field is checked for them. */
const ALL_FEATURES: readonly CronSyntaxFeature[] = Object.values(CronSyntaxFeature);

/** The features each preset allows. */
const PRESETS = new Map<string, ReadonlySet<CronSyntaxFeature>>([
  [CronSyntaxPreset.Posix, new Set<CronSyntaxFeature>()],
  [
    CronSyntaxPreset.Crontab,
    new Set([
      CronSyntaxFeature.PredefinedExpressions,
      CronSyntaxFeature.MonthAndWeekdayNames,
      CronSyntaxFeature.StepValues,
      CronSyntaxFeature.SundayAsSeven,
    ]),
  ],
  [CronSyntaxPreset.Default, new Set(ALL_FEATURES.filter((feature) => feature !== CronSyntaxFeature.YearField))],
]);

/** The strings that `allow` and `deny` take. */
const FEATURE_NAMES: ReadonlySet<string> = new Set<string>(ALL_FEATURES);

/** The keys a definition can have. */
const DEFINITION_KEYS: ReadonlySet<string> = new Set(['extends', 'allow', 'deny']);

/** The predefined names that only this library knows. Linux cron knows the others. */
const EXTRA_PREDEFINED_NAMES: ReadonlySet<string> = new Set(['@minutely', '@secondly', '@weekdays', '@weekends']);

/** Finds a month or weekday name, such as `JAN`, in a field that has been parsed. */
const NAME_PATTERN = /[A-Za-z]{3}/;

/**
 * A cron syntax: the set of features an expression may use. Resolves syntax options and checks expressions.
 */
export class CronSyntax {
  readonly #features: ReadonlySet<CronSyntaxFeature>;

  /**
   * Creates a syntax from a feature set that is already resolved.
   *
   * @param {ReadonlySet<CronSyntaxFeature>} features - Features the syntax allows.
   * @private
   */
  private constructor(features: ReadonlySet<CronSyntaxFeature>) {
    this.#features = features;
  }

  /**
   * Resolves a syntax option into the syntax it names or defines.
   *
   * @param {CronSyntaxOption} [option='default'] - A preset name or a definition object.
   * @returns {CronSyntax} The resolved syntax.
   * @throws {Error} When the option is neither a preset name nor a valid definition.
   */
  static from(option: CronSyntaxOption = CronSyntaxPreset.Default): CronSyntax {
    return new CronSyntax(CronSyntax.#featuresOfOption(option));
  }

  /**
   * Tells whether this syntax allows a feature.
   *
   * @param {CronSyntaxFeature} feature - Feature to check.
   * @returns {boolean} `true` when the feature is allowed.
   */
  allows(feature: CronSyntaxFeature): boolean {
    return this.#features.has(feature);
  }

  /**
   * Checks the features of the whole expression. A predefined name is checked on its own. Otherwise the field count is
   * checked, then whether a year and a seconds field are allowed, then each field from second to year. The first feature
   * that is used and not allowed throws, and names the field it was found in.
   *
   * @param {RawCronExpression} rawExpression - The expression to check, split into its fields.
   * @returns {void}
   * @throws {CronSyntaxError} When the expression uses a feature this syntax does not allow.
   */
  check(rawExpression: RawCronExpression): void {
    const { fields, fieldCount, hasSecondsField, input, isPredefined } = rawExpression;
    if (isPredefined) {
      const feature = EXTRA_PREDEFINED_NAMES.has(input)
        ? CronSyntaxFeature.ExtraPredefinedExpressions
        : CronSyntaxFeature.PredefinedExpressions;
      if (!this.allows(feature)) {
        throw new CronSyntaxError(feature, input);
      }
      if (input === '@secondly' && !this.allows(CronSyntaxFeature.SecondsField)) {
        throw new CronSyntaxError(CronSyntaxFeature.SecondsField, input);
      }
      return;
    }
    if (fieldCount < 5 && !this.allows(CronSyntaxFeature.MissingFields)) {
      throw new CronSyntaxError(CronSyntaxFeature.MissingFields, input);
    }
    if (fields.year && !this.allows(CronSyntaxFeature.YearField)) {
      throw new CronSyntaxError(CronSyntaxFeature.YearField, fields.year, 'year');
    }
    if (hasSecondsField && !this.allows(CronSyntaxFeature.SecondsField)) {
      throw new CronSyntaxError(CronSyntaxFeature.SecondsField, fields.second, 'second');
    }
    for (const field of FIELD_NAMES) {
      const text = fields[field];
      // Only the year can be missing
      if (!text) {
        continue;
      }
      const used = CronSyntax.#featuresOfField(field, text);
      const feature = ALL_FEATURES.find((candidate) => used.has(candidate) && !this.allows(candidate));
      if (feature !== undefined) {
        throw new CronSyntaxError(feature, text, field);
      }
    }
  }

  /**
   * Collects the features one field uses. Its comma-separated items are read one by one.
   *
   * @param {CronFieldName} field - The field the text belongs to.
   * @param {string} text - The raw text of the field.
   * @returns {Set<CronSyntaxFeature>} The features the field uses.
   * @private
   */
  static #featuresOfField(field: CronFieldName, text: string): Set<CronSyntaxFeature> {
    const used = new Set<CronSyntaxFeature>();
    for (const item of text.split(',')) {
      CronSyntax.#addItemFeatures(field, item, used);
    }
    return used;
  }

  /**
   * Adds the features one item of a field uses. In the day of week a `#` is the nth weekday, and the text before it is
   * read on its own. An item starting with `H` is a hashed value, and a name in its brackets is read as a month or
   * weekday name. Nothing else in it is looked for.
   *
   * @param {CronFieldName} field - The field the item belongs to.
   * @param {string} item - One comma-separated item of the field.
   * @param {Set<CronSyntaxFeature>} used - The set the features are added to.
   * @returns {void}
   * @private
   */
  static #addItemFeatures(field: CronFieldName, item: string, used: Set<CronSyntaxFeature>): void {
    const isDayOfWeek = field === 'dayOfWeek';
    let body = item;
    if (isDayOfWeek && item.includes('#')) {
      used.add(CronSyntaxFeature.NthWeekday);
      body = item.slice(0, item.indexOf('#'));
    }
    if (body.startsWith('H')) {
      used.add(CronSyntaxFeature.HashedValues);
      if (NAME_PATTERN.test(body)) {
        used.add(CronSyntaxFeature.MonthAndWeekdayNames);
      }
      return;
    }
    if ((field === 'month' || isDayOfWeek) && NAME_PATTERN.test(body)) {
      used.add(CronSyntaxFeature.MonthAndWeekdayNames);
    }
    if (body.includes('?')) {
      used.add(CronSyntaxFeature.QuestionMark);
    }
    const slash = body.indexOf('/');
    if (slash !== -1) {
      // A step after a single value (a number or a name) is its own feature; any other step is StepValues
      const base = body.slice(0, slash);
      used.add(/^\w+$/.test(base) ? CronSyntaxFeature.StepFromSingleValue : CronSyntaxFeature.StepValues);
    }
    if (field === 'dayOfMonth' && body.includes('W')) {
      // The L of LW belongs to the last weekday, so it is not the last day too
      used.add(CronSyntaxFeature.LastWeekday);
    } else if ((field === 'dayOfMonth' || isDayOfWeek) && body.includes('L')) {
      used.add(CronSyntaxFeature.LastDay);
    }
    if (isDayOfWeek && CronSyntax.#usesSevenForSunday(body)) {
      used.add(CronSyntaxFeature.SundayAsSeven);
    }
  }

  /**
   * Tells whether a day of week item has a 7 in value position: the value before any step or trailing `L`, or
   * either end of a range.
   *
   * @param {string} body - The item without its `#` part.
   * @returns {boolean} `true` when the value or one end of its range is the number 7.
   * @private
   */
  static #usesSevenForSunday(body: string): boolean {
    const value = body.split('/')[0].replace(/L$/, '');
    return value.split('-').some((part) => /^\d+$/.test(part) && Number(part) === 7);
  }

  /**
   * Finds the features that a `syntax` option allows. A string is looked up as a preset, a plain object is read as a
   * definition, and anything else is refused.
   *
   * @param {unknown} option - Value given as a syntax option.
   * @returns {ReadonlySet<CronSyntaxFeature>} The features the option allows. The set is shared, so it must not change.
   * @throws {Error} When the option is not a preset name or a plain object, or the definition is invalid.
   * @private
   */
  static #featuresOfOption(option: unknown): ReadonlySet<CronSyntaxFeature> {
    if (typeof option === 'string') {
      const features = PRESETS.get(option);
      if (features === undefined) {
        throw new Error(`Invalid syntax option, unknown syntax: ${option}`);
      }
      return features;
    }
    if (isPlainObject(option)) {
      return CronSyntax.#featuresOfDefinition(option);
    }
    throw new Error('Invalid syntax option, expected a preset name or a definition object');
  }

  /**
   * Builds the feature set of a definition: the features of `extends`, plus `allow`, minus `deny`.
   *
   * @param {Record<string, unknown>} definition - Definition object given as a syntax option.
   * @returns {Set<CronSyntaxFeature>} A new set with the features the definition allows.
   * @throws {Error} When a key is unknown, `extends` or a list is invalid, or a feature is both allowed and denied.
   * @private
   */
  static #featuresOfDefinition(definition: Record<string, unknown>): Set<CronSyntaxFeature> {
    for (const key of Reflect.ownKeys(definition)) {
      if (typeof key === 'symbol' || !DEFINITION_KEYS.has(key)) {
        throw new Error(`Invalid syntax option, unknown key: ${String(key)}`);
      }
    }
    // Each key is read once, so a getter gives the same value to every check and to the resolving below
    const { extends: extendsValue, allow: allowValue, deny: denyValue } = definition;
    const allow = CronSyntax.#featureList('allow', allowValue);
    const deny = CronSyntax.#featureList('deny', denyValue);
    if (denyValue !== undefined && extendsValue === undefined) {
      throw new Error('Invalid syntax option, "deny" needs "extends"');
    }
    const both = allow.find((feature) => deny.includes(feature));
    if (both !== undefined) {
      throw new Error(`Invalid syntax option, feature in both "allow" and "deny": ${both}`);
    }

    const features = new Set(extendsValue === undefined ? [] : CronSyntax.#featuresOfOption(extendsValue));
    for (const feature of allow) {
      features.add(feature);
    }
    for (const feature of deny) {
      features.delete(feature);
    }
    return features;
  }

  /**
   * Reads the `allow` or `deny` value, which is a list of features. A missing value is an empty list.
   *
   * @param {'allow' | 'deny'} key - Key the value came from, used in the error message.
   * @param {unknown} value - The value of that key.
   * @returns {CronSyntaxFeature[]} The features listed.
   * @throws {Error} When the value is not a list, or holds something that is not a feature.
   * @private
   */
  static #featureList(key: 'allow' | 'deny', value: unknown): CronSyntaxFeature[] {
    if (value === undefined) {
      return [];
    }
    if (!Array.isArray(value)) {
      throw new Error(`Invalid syntax option, "${key}" must be a list of features`);
    }
    const features: CronSyntaxFeature[] = [];
    for (const item of CronSyntax.#indexedItems(value)) {
      if (!CronSyntax.#isFeature(item)) {
        throw new Error(`Invalid syntax option, unknown feature: ${CronSyntax.#describe(item)}`);
      }
      features.push(item);
    }
    return features;
  }

  /**
   * Copies a list item by item, reading each index, so that a replaced iterator is not used. A hole comes out as
   * `undefined`, which a check over the copy then refuses.
   *
   * @param {unknown[]} list - The list to copy.
   * @returns {unknown[]} A new array holding the items at indexes 0 to the length minus one.
   * @private
   */
  static #indexedItems(list: unknown[]): unknown[] {
    return Array.from({ length: list.length }, (_, index) => list[index]);
  }

  /**
   * Names a value for an error message. An object is named by its type, because converting it to text can run its own
   * `toString`, which may be missing or broken.
   *
   * @param {unknown} value - Value to name.
   * @returns {string} The text of a primitive, or the type of an object or function.
   * @private
   */
  static #describe(value: unknown): string {
    const isObject = (typeof value === 'object' && value !== null) || typeof value === 'function';
    return isObject ? typeof value : String(value);
  }

  /**
   * Tells whether a value is a feature name.
   *
   * @param {unknown} value - Value to check.
   * @returns {boolean} `true` when the value is one of the feature strings.
   * @private
   */
  static #isFeature(value: unknown): value is CronSyntaxFeature {
    return typeof value === 'string' && FEATURE_NAMES.has(value);
  }
}
