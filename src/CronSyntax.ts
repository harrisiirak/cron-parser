import type { RawCronFields } from './CronExpressionParser.js';
import { CronSyntaxError } from './CronSyntaxError.js';

/** The parts of the cron syntax that an option can allow or refuse. */
export const CronSyntaxFeature = {
  /** a sixth field in front, for seconds */
  SecondsField: 'secondsField',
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
  /** `7` written in the day of week */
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
  /** none */
  Posix: 'posix',
  /** `PredefinedExpressions`, `MonthAndWeekdayNames`, `StepValues`, `SundayAsSeven` */
  Crontab: 'crontab',
  /** what the parser accepts without a syntax option: every feature */
  Default: 'default',
} as const;

/** One of the `CronSyntaxPreset` values. */
export type CronSyntaxPreset = (typeof CronSyntaxPreset)[keyof typeof CronSyntaxPreset];

export type CronSyntaxName = CronSyntaxPreset | (string & {}) | symbol;

export type CronSyntaxBase = CronSyntaxName | readonly CronSyntaxName[];

export type CronSyntaxDefinition =
  | {
      extends?: CronSyntaxBase | undefined;
      allow?: readonly CronSyntaxFeature[] | undefined;
      deny?: undefined;
    }
  | {
      extends: CronSyntaxBase;
      allow?: readonly CronSyntaxFeature[] | undefined;
      deny: readonly CronSyntaxFeature[];
    };

export type CronSyntaxOption = CronSyntaxName | CronSyntaxDefinition;

/** The expression as it was written, with the facts the syntax check needs. */
export type CronWrittenExpression = RawCronFields & {
  hasSecondsField: boolean;
  text: string; // the trimmed expression as typed, '' when empty or missing
  fieldCount: number; // the fields in text, 0 when empty or missing
  predefined?: string; // the predefined name, when text is one
};

const ALL_FEATURES: readonly CronSyntaxFeature[] = Object.values(CronSyntaxFeature);
const PRESETS = new Map<string | symbol, ReadonlySet<CronSyntaxFeature>>([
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
  [CronSyntaxPreset.Default, new Set(ALL_FEATURES)],
]);
const FEATURE_NAMES: ReadonlySet<string> = new Set<string>(ALL_FEATURES);
const DEFINITION_KEYS: ReadonlySet<string> = new Set(['extends', 'allow', 'deny']);
const EXTRA_PREDEFINED_NAMES: ReadonlySet<string> = new Set(['@minutely', '@secondly', '@weekdays', '@weekends']);
const CHECKED_FIELDS: ReadonlyArray<keyof RawCronFields> = [
  'second',
  'minute',
  'hour',
  'dayOfMonth',
  'month',
  'dayOfWeek',
];
const NAME_PATTERN = /[A-Za-z]{3}/;

/**
 * A cron syntax: the set of features an expression may use. Resolves syntax options and keeps the registered names.
 */
export class CronSyntax {
  static readonly #registry = new Map<string | symbol, ReadonlySet<CronSyntaxFeature>>();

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
   * @param {CronSyntaxOption | undefined} option - A preset or registered name, a definition object, or `undefined`.
   * @returns {CronSyntax | undefined} The resolved syntax, or `undefined` when the option is omitted.
   * @throws {Error} When the option is neither a name nor a valid definition.
   */
  static from(option: CronSyntaxOption | undefined): CronSyntax | undefined {
    if (option === undefined) {
      return undefined;
    }
    return new CronSyntax(CronSyntax.#resolve(option));
  }

  /**
   * Stores a syntax under a name for the rest of the process. Registering the same features under the same name again
   * does nothing.
   *
   * @param {string | symbol} name - Non-empty string or symbol that is not a preset name.
   * @param {CronSyntaxOption} option - Definition object or name the syntax is built from. It is resolved right away.
   * @returns {void}
   * @throws {Error} When the name is invalid or a preset, the option is invalid, or the name is taken by other features.
   */
  static register(name: string | symbol, option: CronSyntaxOption): void {
    if (!CronSyntax.#isRegistrableName(name)) {
      throw new Error('Invalid syntax name, expected a non-empty string or a symbol');
    }
    if (PRESETS.has(name)) {
      throw new Error(`Invalid syntax name, "${String(name)}" is a preset`);
    }
    const features = CronSyntax.#resolve(option);
    const taken = CronSyntax.#registry.get(name);
    if (taken === undefined) {
      CronSyntax.#registry.set(name, new Set(features));
    } else if (!CronSyntax.#sameFeatures(taken, features)) {
      throw new Error(`Syntax "${String(name)}" is already registered with different features`);
    }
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
   * checked, then the seconds field, then each field from second to day of week. The first feature that is used and not
   * allowed throws, and names the field it was found in.
   *
   * @param {CronWrittenExpression} written - The expression as it was written.
   * @returns {void}
   * @throws {CronSyntaxError} When the expression uses a feature this syntax does not allow.
   */
  check(written: CronWrittenExpression): void {
    if (written.predefined !== undefined) {
      const feature = EXTRA_PREDEFINED_NAMES.has(written.predefined)
        ? CronSyntaxFeature.ExtraPredefinedExpressions
        : CronSyntaxFeature.PredefinedExpressions;
      if (!this.allows(feature)) {
        throw new CronSyntaxError(feature, written.text);
      }
      if (written.predefined === '@secondly' && !this.allows(CronSyntaxFeature.SecondsField)) {
        throw new CronSyntaxError(CronSyntaxFeature.SecondsField, written.text);
      }
      return;
    }
    if (written.fieldCount < 5 && !this.allows(CronSyntaxFeature.MissingFields)) {
      throw new CronSyntaxError(CronSyntaxFeature.MissingFields, written.text);
    }
    if (written.hasSecondsField && !this.allows(CronSyntaxFeature.SecondsField)) {
      throw new CronSyntaxError(CronSyntaxFeature.SecondsField, written.second, 'second');
    }
    for (const field of CHECKED_FIELDS) {
      const text = written[field];
      const used = CronSyntax.#featuresOfField(field, text);
      const feature = ALL_FEATURES.find((candidate) => used.has(candidate) && !this.allows(candidate));
      if (feature !== undefined) {
        throw new CronSyntaxError(feature, text, field);
      }
    }
  }

  /**
   * Collects the features one written field uses. Its comma-separated items are read one by one.
   *
   * @param {keyof RawCronFields} field - The field the text belongs to.
   * @param {string} text - The text of the field as written.
   * @returns {Set<CronSyntaxFeature>} The features the field uses.
   * @private
   */
  static #featuresOfField(field: keyof RawCronFields, text: string): Set<CronSyntaxFeature> {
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
   * @param {keyof RawCronFields} field - The field the item belongs to.
   * @param {string} item - One comma-separated item of the field.
   * @param {Set<CronSyntaxFeature>} used - The set the features are added to.
   * @returns {void}
   * @private
   */
  static #addItemFeatures(field: keyof RawCronFields, item: string, used: Set<CronSyntaxFeature>): void {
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
    if (isDayOfWeek && CronSyntax.#hasWrittenSeven(body)) {
      used.add(CronSyntaxFeature.SundayAsSeven);
    }
  }

  /**
   * Tells whether a day of week item has a 7 written in value position: the value before any step or trailing `L`, or
   * either end of a range.
   *
   * @param {string} body - The item without its `#` part.
   * @returns {boolean} `true` when the value or one end of its range is the number 7.
   * @private
   */
  static #hasWrittenSeven(body: string): boolean {
    const value = body.split('/')[0].replace(/L$/, '');
    return value.split('-').some((part) => /^\d+$/.test(part) && Number(part) === 7);
  }

  /**
   * Turns an option value into its feature set. A name is looked up, a plain object is read as a definition, and
   * anything else is refused.
   *
   * @param {unknown} option - Value given as a syntax option.
   * @returns {ReadonlySet<CronSyntaxFeature>} The features the option allows. The set is shared, so it must not change.
   * @throws {Error} When the option is not a name or a plain object, or the definition is invalid.
   * @private
   */
  static #resolve(option: unknown): ReadonlySet<CronSyntaxFeature> {
    if (CronSyntax.#isName(option)) {
      return CronSyntax.#lookup(option);
    }
    if (CronSyntax.#isPlainObject(option)) {
      return CronSyntax.#resolveDefinition(option);
    }
    throw new Error('Invalid syntax option, expected a syntax name or a definition object');
  }

  /**
   * Finds the features of a preset or registered name.
   *
   * @param {string | symbol} name - Name to look up.
   * @returns {ReadonlySet<CronSyntaxFeature>} The features of that name.
   * @throws {Error} When the name is neither a preset nor registered.
   * @private
   */
  static #lookup(name: string | symbol): ReadonlySet<CronSyntaxFeature> {
    const features = PRESETS.get(name) ?? CronSyntax.#registry.get(name);
    if (features === undefined) {
      throw new Error(`Invalid syntax option, unknown syntax: ${String(name)}`);
    }
    return features;
  }

  /**
   * Builds the feature set of a definition: the union of the `extends` syntaxes, plus `allow`, minus `deny`.
   *
   * @param {Record<string, unknown>} definition - Definition object given as a syntax option.
   * @returns {Set<CronSyntaxFeature>} A new set with the features the definition allows.
   * @throws {Error} When a key is unknown, a list is malformed, or a feature is both allowed and denied.
   * @private
   */
  static #resolveDefinition(definition: Record<string, unknown>): Set<CronSyntaxFeature> {
    for (const key of Reflect.ownKeys(definition)) {
      if (typeof key === 'symbol' || !DEFINITION_KEYS.has(key)) {
        throw new Error(`Invalid syntax option, unknown key: ${String(key)}`);
      }
    }
    // Each key is read once, so a getter gives the same value to every check and to the resolving below
    const { extends: extendsValue, allow: allowValue, deny: denyValue } = definition;
    const bases = CronSyntax.#extendsNames(extendsValue);
    const allow = CronSyntax.#featureList('allow', allowValue);
    const deny = CronSyntax.#featureList('deny', denyValue);
    if (denyValue !== undefined && bases.length === 0) {
      throw new Error('Invalid syntax option, "deny" needs "extends"');
    }
    const both = allow.find((feature) => deny.includes(feature));
    if (both !== undefined) {
      throw new Error(`Invalid syntax option, feature in both "allow" and "deny": ${both}`);
    }

    const features = new Set<CronSyntaxFeature>();
    for (const base of bases) {
      for (const feature of CronSyntax.#lookup(base)) {
        features.add(feature);
      }
    }
    for (const feature of allow) {
      features.add(feature);
    }
    for (const feature of deny) {
      features.delete(feature);
    }
    return features;
  }

  /**
   * Reads the `extends` value, which is one name or a list of names. A missing value names nothing.
   *
   * @param {unknown} value - The `extends` value of a definition.
   * @returns {Array<string | symbol>} The names to extend, in the order given.
   * @throws {Error} When the value is not a name or a list of names.
   * @private
   */
  static #extendsNames(value: unknown): Array<string | symbol> {
    if (value === undefined) {
      return [];
    }
    const names: unknown[] = Array.isArray(value) ? CronSyntax.#indexedItems(value) : [value];
    if (!names.every(CronSyntax.#isName)) {
      throw new Error('Invalid syntax option, "extends" must be a syntax name or a list of syntax names');
    }
    return names;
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
   * Tells whether two resolved feature sets hold the same features.
   *
   * @param {ReadonlySet<CronSyntaxFeature>} left - One feature set.
   * @param {ReadonlySet<CronSyntaxFeature>} right - The other feature set.
   * @returns {boolean} `true` when both sets hold the same features.
   * @private
   */
  static #sameFeatures(left: ReadonlySet<CronSyntaxFeature>, right: ReadonlySet<CronSyntaxFeature>): boolean {
    return left.size === right.size && [...right].every((feature) => left.has(feature));
  }

  /**
   * Tells whether a value can be a syntax name: a string or a symbol.
   *
   * @param {unknown} value - Value to check.
   * @returns {boolean} `true` for a string or a symbol.
   * @private
   */
  static #isName(value: unknown): value is string | symbol {
    return typeof value === 'string' || typeof value === 'symbol';
  }

  /**
   * Tells whether a value can be given a name in `register()`: a symbol, or a string that is not empty.
   *
   * @param {unknown} value - Value to check.
   * @returns {boolean} `true` for a symbol or a non-empty string.
   * @private
   */
  static #isRegistrableName(value: unknown): value is string | symbol {
    return typeof value === 'symbol' || (typeof value === 'string' && value !== '');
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

  /**
   * Tells whether a value is a plain object that can be a definition. Its prototype is either none or a root prototype,
   * such as the `Object.prototype` of any realm, where a realm is another context like a `vm` context. Arrays, dates and
   * maps are not plain, even without a prototype. `extends`, `allow` and `deny` must be the object's own keys, not
   * inherited ones.
   *
   * @param {unknown} value - Value to check.
   * @returns {boolean} `true` for a plain object.
   * @private
   */
  static #isPlainObject(value: unknown): value is Record<string, unknown> {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return false;
    }
    if (Object.prototype.toString.call(value) !== '[object Object]') {
      return false;
    }
    const prototype = Object.getPrototypeOf(value) as object | null;
    if (prototype !== null && Object.getPrototypeOf(prototype) !== null) {
      return false;
    }
    return ![...DEFINITION_KEYS].some((key) => key in value && !Object.hasOwn(value, key));
  }
}
