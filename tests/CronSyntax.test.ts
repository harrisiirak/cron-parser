import { runInNewContext } from 'node:vm';
import { describe, expect, test } from 'vitest';
import { CronExpressionParser } from '../src/CronExpressionParser.js';
import {
  CronSyntax,
  CronSyntaxFeature,
  CronSyntaxPreset,
  type CronSyntaxFeatureName,
  type CronSyntaxOption,
} from '../src/CronSyntax.js';
import { CronSyntaxError } from '../src/CronSyntaxError.js';

const allowed = (option: CronSyntaxOption) =>
  Object.values(CronSyntaxFeature).filter((feature) => CronSyntax.from(option)!.allows(feature));

const CRONTAB = [
  CronSyntaxFeature.PredefinedExpressions,
  CronSyntaxFeature.MonthAndWeekdayNames,
  CronSyntaxFeature.StepValues,
  CronSyntaxFeature.SundayAsSeven,
];

const parse = (expression: string, syntax: CronSyntaxOption, hashSeed = 'seed') =>
  CronExpressionParser.parse(expression, { syntax, hashSeed });

const rejection = (expression: string, syntax: CronSyntaxOption, hashSeed?: string): CronSyntaxError => {
  try {
    parse(expression, syntax, hashSeed);
  } catch (err) {
    return err as CronSyntaxError;
  }
  throw new Error(`${expression} was accepted`);
};

const only = (...features: CronSyntaxFeatureName[]): CronSyntaxOption => ({ allow: features });
const without = (feature: CronSyntaxFeatureName): CronSyntaxOption => ({ extends: 'all', deny: [feature] });

const expectRejected = (
  expression: string,
  syntax: CronSyntaxOption,
  feature: CronSyntaxFeature,
  field: string | undefined,
  value: string,
) => {
  const error = rejection(expression, syntax);
  expect(error).toBeInstanceOf(CronSyntaxError);
  expect(error.feature).toBe(feature);
  expect(error.field).toBe(field);
  expect(error.value).toBe(value);
};

describe('resolving a syntax', () => {
  test('posix allows nothing', () => {
    expect(allowed('posix')).toEqual([]);
  });

  test('crontab allows the crontab features', () => {
    expect(allowed('crontab')).toEqual(CRONTAB);
  });

  test('all allows every feature', () => {
    expect(allowed('all')).toEqual(Object.values(CronSyntaxFeature));
  });

  test('a preset member is its string', () => {
    expect(allowed(CronSyntaxPreset.Crontab)).toEqual(CRONTAB);
  });

  test('an omitted option is no syntax', () => {
    expect(CronSyntax.from(undefined)).toBeUndefined();
  });

  test('a definition from scratch allows only what it lists', () => {
    expect(allowed({ allow: ['stepValues'] })).toEqual([CronSyntaxFeature.StepValues]);
  });

  test('an empty definition is posix', () => {
    expect(allowed({})).toEqual([]);
  });

  test('extends adds allowed features', () => {
    expect(allowed({ extends: 'crontab', allow: ['secondsField'] })).toEqual([
      CronSyntaxFeature.SecondsField,
      ...CRONTAB,
    ]);
  });

  test('extends removes denied features', () => {
    expect(allowed({ extends: 'crontab', deny: ['sundayAsSeven'] })).toEqual([
      CronSyntaxFeature.PredefinedExpressions,
      CronSyntaxFeature.MonthAndWeekdayNames,
      CronSyntaxFeature.StepValues,
    ]);
  });

  test('allow and deny together add and remove features', () => {
    expect(allowed({ extends: 'crontab', allow: ['secondsField'], deny: ['stepValues'] })).toEqual([
      CronSyntaxFeature.SecondsField,
      CronSyntaxFeature.PredefinedExpressions,
      CronSyntaxFeature.MonthAndWeekdayNames,
      CronSyntaxFeature.SundayAsSeven,
    ]);
  });

  test('everything but one feature', () => {
    expect(allowed({ extends: 'all', deny: ['secondsField'] })).toEqual(
      Object.values(CronSyntaxFeature).filter((feature) => feature !== CronSyntaxFeature.SecondsField),
    );
  });

  test('a list of names is their union', () => {
    expect(allowed({ extends: ['posix', 'crontab'] })).toEqual(CRONTAB);
  });

  test('a repeated name counts once', () => {
    expect(allowed({ extends: ['crontab', 'crontab'] })).toEqual(CRONTAB);
  });

  test('an empty extends list is from scratch', () => {
    expect(allowed({ extends: [], allow: ['stepValues'] })).toEqual([CronSyntaxFeature.StepValues]);
  });

  test('denying a feature the base lacks changes nothing', () => {
    expect(allowed({ extends: 'crontab', deny: ['hashedValues'] })).toEqual(CRONTAB);
  });

  test('enum members and strings mix', () => {
    expect(allowed({ allow: [CronSyntaxFeature.StepValues, 'lastDay'] })).toEqual([
      CronSyntaxFeature.StepValues,
      CronSyntaxFeature.LastDay,
    ]);
  });

  test('undefined keys count as absent', () => {
    expect(allowed({ extends: undefined, allow: ['stepValues'], deny: undefined })).toEqual([
      CronSyntaxFeature.StepValues,
    ]);
  });

  test('a frozen definition works', () => {
    const definition = Object.freeze({ extends: 'crontab', allow: Object.freeze(['secondsField'] as const) });
    expect(allowed(definition)).toEqual([CronSyntaxFeature.SecondsField, ...CRONTAB]);
  });

  test('a definition from another realm works', () => {
    const definition = runInNewContext("({ extends: 'crontab', allow: ['secondsField'] })") as CronSyntaxOption;
    expect(allowed(definition)).toEqual([CronSyntaxFeature.SecondsField, ...CRONTAB]);
  });

  test('a definition without a prototype works', () => {
    const definition = Object.assign(Object.create(null) as object, { allow: ['stepValues'] }) as CronSyntaxOption;
    expect(allowed(definition)).toEqual([CronSyntaxFeature.StepValues]);
  });

  test('a definition from a realm without isPrototypeOf works', () => {
    const definition = runInNewContext(
      "delete Object.prototype.isPrototypeOf; ({ allow: ['stepValues'] })",
    ) as CronSyntaxOption;
    expect(allowed(definition)).toEqual([CronSyntaxFeature.StepValues]);
  });
});

describe('a wrong syntax option', () => {
  const WRONG_OPTION = 'Invalid syntax option, expected a syntax name or a definition object';

  test('null is a wrong option', () => {
    expect(() => CronSyntax.from(null as never)).toThrow(WRONG_OPTION);
  });

  test('a number is a wrong option', () => {
    expect(() => CronSyntax.from(42 as never)).toThrow(WRONG_OPTION);
  });

  test('an array is a wrong option', () => {
    expect(() => CronSyntax.from(['crontab'] as never)).toThrow(WRONG_OPTION);
  });

  test('an array from another realm is a wrong option', () => {
    expect(() => CronSyntax.from(runInNewContext("['crontab']") as never)).toThrow(WRONG_OPTION);
  });

  test('an array without a prototype is a wrong option', () => {
    expect(() => CronSyntax.from(Object.setPrototypeOf(['crontab'], null) as never)).toThrow(WRONG_OPTION);
  });

  test('an object that inherits from a custom prototype is a wrong option', () => {
    const parent = Object.assign(Object.create(null) as object, { extends: 'all' });
    expect(() => CronSyntax.from(Object.create(parent) as never)).toThrow(WRONG_OPTION);
  });

  test('an object that inherits extends from a parent with its own isPrototypeOf is a wrong option', () => {
    const parent = Object.assign(Object.create(null) as object, { extends: 'all', isPrototypeOf: null });
    expect(() => CronSyntax.from(Object.create(parent) as never)).toThrow(WRONG_OPTION);
  });

  test('a class instance is a wrong option', () => {
    class Definition {}
    expect(() => CronSyntax.from(new Definition() as never)).toThrow(WRONG_OPTION);
  });

  test('a date is a wrong option', () => {
    expect(() => CronSyntax.from(new Date() as never)).toThrow(WRONG_OPTION);
  });

  test('a date with a null prototype is a wrong option', () => {
    expect(() => CronSyntax.from(Object.setPrototypeOf(new Date(0), null) as never)).toThrow(WRONG_OPTION);
  });

  test('a map is a wrong option', () => {
    expect(() => CronSyntax.from(new Map() as never)).toThrow(WRONG_OPTION);
  });

  test('an unknown name is a wrong option', () => {
    expect(() => CronSyntax.from('nope')).toThrow('Invalid syntax option, unknown syntax: nope');
  });

  test('an unknown symbol is a wrong option', () => {
    expect(() => CronSyntax.from(Symbol('backend'))).toThrow('Invalid syntax option, unknown syntax: Symbol(backend)');
  });

  test('a name every object has is an unknown syntax', () => {
    expect(() => CronSyntax.from('constructor')).toThrow('Invalid syntax option, unknown syntax: constructor');
  });

  test('the prototype key is an unknown syntax', () => {
    expect(() => CronSyntax.from('__proto__')).toThrow('Invalid syntax option, unknown syntax: __proto__');
  });

  test('an unknown name under extends is a wrong option', () => {
    expect(() => CronSyntax.from({ extends: 'nope' })).toThrow('Invalid syntax option, unknown syntax: nope');
  });

  test('an unknown name in an extends list is a wrong option', () => {
    expect(() => CronSyntax.from({ extends: ['crontab', 'nope'] })).toThrow(
      'Invalid syntax option, unknown syntax: nope',
    );
  });

  test('extends of a wrong type is a wrong option', () => {
    expect(() => CronSyntax.from({ extends: 42 } as never)).toThrow(
      'Invalid syntax option, "extends" must be a syntax name or a list of syntax names',
    );
  });

  test('a wrong type in an extends list is a wrong option', () => {
    expect(() => CronSyntax.from({ extends: ['crontab', 42] } as never)).toThrow(
      'Invalid syntax option, "extends" must be a syntax name or a list of syntax names',
    );
  });

  test('a hole in an extends list is a wrong option', () => {
    expect(() => CronSyntax.from({ extends: new Array(1) } as never)).toThrow(
      'Invalid syntax option, "extends" must be a syntax name or a list of syntax names',
    );
  });

  test('an extends list with a replaced iterator is checked by index', () => {
    const bases = Object.assign([42], {
      *[Symbol.iterator]() {
        yield 'all';
      },
    });
    expect(() => CronSyntax.from({ extends: bases } as never)).toThrow(
      'Invalid syntax option, "extends" must be a syntax name or a list of syntax names',
    );
  });

  test('an unknown key is a wrong option', () => {
    expect(() => CronSyntax.from({ only: [] } as never)).toThrow('Invalid syntax option, unknown key: only');
  });

  test('an unknown key set to undefined is a wrong option', () => {
    expect(() => CronSyntax.from({ allow: [], typo: undefined } as never)).toThrow(
      'Invalid syntax option, unknown key: typo',
    );
  });

  test('an unknown symbol key set to undefined is a wrong option', () => {
    expect(() => CronSyntax.from({ allow: [], [Symbol('typo')]: undefined } as never)).toThrow(
      'Invalid syntax option, unknown key: Symbol(typo)',
    );
  });

  test('an unknown key that is not enumerable is a wrong option', () => {
    expect(() => CronSyntax.from(Object.defineProperty({}, 'typo', { value: undefined }) as never)).toThrow(
      'Invalid syntax option, unknown key: typo',
    );
  });

  test('allow that is not a list is a wrong option', () => {
    expect(() => CronSyntax.from({ allow: 'stepValues' } as never)).toThrow(
      'Invalid syntax option, "allow" must be a list of features',
    );
  });

  test('deny that is not a list is a wrong option', () => {
    expect(() => CronSyntax.from({ extends: 'all', deny: 'stepValues' } as never)).toThrow(
      'Invalid syntax option, "deny" must be a list of features',
    );
  });

  test('an unknown feature in allow is a wrong option', () => {
    expect(() => CronSyntax.from({ allow: ['stepValue'] } as never)).toThrow(
      'Invalid syntax option, unknown feature: stepValue',
    );
  });

  test('an allow list with a replaced iterator is checked by index', () => {
    const allow = Object.assign([42], {
      *[Symbol.iterator]() {
        yield 'stepValues';
      },
    });
    expect(() => CronSyntax.from({ allow } as never)).toThrow('Invalid syntax option, unknown feature: 42');
  });

  test('a feature name every object has is an unknown feature', () => {
    expect(() => CronSyntax.from({ allow: ['toString'] } as never)).toThrow(
      'Invalid syntax option, unknown feature: toString',
    );
  });

  test('an object with a broken toString in allow is an unknown feature', () => {
    expect(() => CronSyntax.from({ allow: [{ toString: null }] } as never)).toThrow(
      'Invalid syntax option, unknown feature: object',
    );
  });

  test('an object with a broken toString in deny is an unknown feature', () => {
    expect(() => CronSyntax.from({ extends: 'all', deny: [{ toString: null }] } as never)).toThrow(
      'Invalid syntax option, unknown feature: object',
    );
  });

  test('an unknown feature in deny is a wrong option', () => {
    expect(() => CronSyntax.from({ extends: 'all', deny: ['stepValue'] } as never)).toThrow(
      'Invalid syntax option, unknown feature: stepValue',
    );
  });

  test('deny without extends is a wrong option', () => {
    expect(() => CronSyntax.from({ deny: ['secondsField'] } as never)).toThrow(
      'Invalid syntax option, "deny" needs "extends"',
    );
  });

  test('a deny getter that answers a list once and then undefined still needs extends', () => {
    let reads = 0;
    const definition = {
      get deny() {
        reads += 1;
        return reads === 1 ? ['secondsField'] : undefined;
      },
    };
    expect(() => CronSyntax.from(definition as never)).toThrow('Invalid syntax option, "deny" needs "extends"');
  });

  test('deny with extends set to undefined is a wrong option', () => {
    expect(() => CronSyntax.from({ extends: undefined, deny: [] } as never)).toThrow(
      'Invalid syntax option, "deny" needs "extends"',
    );
  });

  test('deny with an empty extends list is a wrong option', () => {
    expect(() => CronSyntax.from({ extends: [], deny: ['secondsField'] } as never)).toThrow(
      'Invalid syntax option, "deny" needs "extends"',
    );
  });

  test('a feature in both allow and deny is a wrong option', () => {
    expect(() => CronSyntax.from({ extends: 'crontab', allow: ['lastDay'], deny: ['lastDay'] })).toThrow(
      'Invalid syntax option, feature in both "allow" and "deny": lastDay',
    );
  });

  test('a wrong option is a plain Error', () => {
    let error: unknown;
    try {
      CronSyntax.from('nope');
    } catch (thrown) {
      error = thrown;
    }
    expect((error as Error).constructor).toBe(Error);
  });
});

describe('registering a syntax', () => {
  test('a syntax registered by string is allowed under that string', () => {
    const name = 'registered-by-string';
    CronSyntax.register(name, { extends: 'crontab', allow: ['secondsField'] });
    expect(allowed(name)).toEqual([CronSyntaxFeature.SecondsField, ...CRONTAB]);
  });

  test('a syntax registered by symbol is allowed under that symbol', () => {
    const name = Symbol('backend');
    CronSyntax.register(name, { extends: 'crontab', allow: ['secondsField'] });
    expect(allowed(name)).toEqual([CronSyntaxFeature.SecondsField, ...CRONTAB]);
  });

  test('a registered syntax can be extended with deny', () => {
    const name = 'registered-used-under-extends';
    CronSyntax.register(name, { extends: 'crontab', allow: ['secondsField'] });
    expect(allowed({ extends: name, deny: ['stepValues'] })).toEqual([
      CronSyntaxFeature.SecondsField,
      CronSyntaxFeature.PredefinedExpressions,
      CronSyntaxFeature.MonthAndWeekdayNames,
      CronSyntaxFeature.SundayAsSeven,
    ]);
  });

  test('a registered syntax can be listed with a preset under extends', () => {
    const name = 'registered-in-extends-list';
    CronSyntax.register(name, { allow: ['lastDay'] });
    expect(allowed({ extends: ['crontab', name] })).toEqual([...CRONTAB, CronSyntaxFeature.LastDay]);
  });

  test('an alias registers the features of the name it points to', () => {
    const name = 'registered-alias';
    CronSyntax.register(name, 'crontab');
    expect(allowed(name)).toEqual(CRONTAB);
  });

  test('a syntax can extend a registered syntax', () => {
    const base = 'registered-base';
    const name = 'registered-extending-registered';
    CronSyntax.register(base, { extends: 'crontab', allow: ['secondsField'] });
    CronSyntax.register(name, { extends: base, allow: ['lastDay'] });
    expect(allowed(name)).toEqual([CronSyntaxFeature.SecondsField, ...CRONTAB, CronSyntaxFeature.LastDay]);
  });

  test('registering the same definition twice does not throw', () => {
    const name = 'registered-same-definition-twice';
    CronSyntax.register(name, { extends: 'crontab', allow: ['secondsField'] });
    expect(() => CronSyntax.register(name, { extends: 'crontab', allow: ['secondsField'] })).not.toThrow();
  });

  test('registering another definition with the same features does not throw', () => {
    const name = 'registered-same-features';
    CronSyntax.register(name, { extends: 'crontab' });
    expect(() => CronSyntax.register(name, 'crontab')).not.toThrow();
  });

  test('a different definition under a taken name throws and keeps the first one', () => {
    const name = 'registered-taken';
    CronSyntax.register(name, { extends: 'crontab', allow: ['secondsField'] });
    expect(() => CronSyntax.register(name, 'posix')).toThrow(
      'Syntax "registered-taken" is already registered with different features',
    );
    expect(allowed(name)).toEqual([CronSyntaxFeature.SecondsField, ...CRONTAB]);
  });

  test('a taken symbol is named in the message', () => {
    const name = Symbol('taken');
    CronSyntax.register(name, { allow: ['stepValues'] });
    expect(() => CronSyntax.register(name, { allow: ['lastDay'] })).toThrow(
      'Syntax "Symbol(taken)" is already registered with different features',
    );
  });

  test('the name posix cannot be registered', () => {
    expect(() => CronSyntax.register('posix', {})).toThrow('Invalid syntax name, "posix" is a preset');
  });

  test('the name crontab cannot be registered', () => {
    expect(() => CronSyntax.register('crontab', {})).toThrow('Invalid syntax name, "crontab" is a preset');
  });

  test('the name all cannot be registered', () => {
    expect(() => CronSyntax.register('all', {})).toThrow('Invalid syntax name, "all" is a preset');
  });

  test('an empty name cannot be registered', () => {
    expect(() => CronSyntax.register('', {})).toThrow('Invalid syntax name, expected a non-empty string or a symbol');
  });

  test('a name that is not a string or symbol cannot be registered', () => {
    expect(() => CronSyntax.register(42 as never, {})).toThrow(
      'Invalid syntax name, expected a non-empty string or a symbol',
    );
  });

  test('a wrong registration is a plain Error', () => {
    let error: unknown;
    try {
      CronSyntax.register('', {});
    } catch (thrown) {
      error = thrown;
    }
    expect((error as Error).constructor).toBe(Error);
  });

  test('registering no definition throws', () => {
    expect(() => CronSyntax.register('registered-no-definition', undefined as never)).toThrow(
      'Invalid syntax option, expected a syntax name or a definition object',
    );
  });

  test('a wrong definition registers nothing', () => {
    const name = 'registered-wrong-definition';
    expect(() => CronSyntax.register(name, { allow: ['stepValue'] } as never)).toThrow(
      'Invalid syntax option, unknown feature: stepValue',
    );
    expect(() => CronSyntax.from(name)).toThrow('Invalid syntax option, unknown syntax');
  });

  test('an object with a broken toString in a registered definition is an unknown feature', () => {
    expect(() => CronSyntax.register('registered-broken-feature', { allow: [{ toString: null }] } as never)).toThrow(
      'Invalid syntax option, unknown feature: object',
    );
  });

  test('a name is unknown until it is registered', () => {
    const name = 'registered-later';
    expect(() => CronSyntax.from(name)).toThrow('Invalid syntax option, unknown syntax');
    CronSyntax.register(name, { allow: ['stepValues'] });
    expect(allowed(name)).toEqual([CronSyntaxFeature.StepValues]);
  });

  test('a registered syntax ignores later changes to its definition', () => {
    const name = 'registered-list-changed-later';
    const allow: CronSyntaxFeatureName[] = ['stepValues'];
    CronSyntax.register(name, { allow });
    allow.push('lastDay');
    expect(allowed(name)).toEqual([CronSyntaxFeature.StepValues]);
  });
});

describe('features of the whole expression', () => {
  test('five fields are accepted by posix', () => {
    expect(() => parse('0 12 * * 1', 'posix')).not.toThrow();
  });

  test('a short expression is rejected as missing fields', () => {
    const error = rejection('0 12 * *', 'posix');
    expect(error).toBeInstanceOf(CronSyntaxError);
    expect(error.feature).toBe(CronSyntaxFeature.MissingFields);
    expect(error.field).toBeUndefined();
    expect(error.value).toBe('0 12 * *');
  });

  test('a short expression is accepted when missing fields are allowed', () => {
    expect(() => parse('0 12 * *', { allow: ['missingFields'] })).not.toThrow();
  });

  test('an empty expression is rejected as missing fields', () => {
    const error = rejection('', 'posix');
    expect(error.feature).toBe(CronSyntaxFeature.MissingFields);
    expect(error.field).toBeUndefined();
    expect(error.value).toBe('');
  });

  test('a missing expression is rejected as missing fields', () => {
    const error = rejection(undefined as never, 'posix');
    expect(error.feature).toBe(CronSyntaxFeature.MissingFields);
    expect(error.field).toBeUndefined();
    expect(error.value).toBe('');
  });

  test('a null expression is rejected as missing fields', () => {
    const error = rejection(null as never, 'posix');
    expect(error.feature).toBe(CronSyntaxFeature.MissingFields);
    expect(error.field).toBeUndefined();
    expect(error.value).toBe('');
  });

  test('the typed spacing is kept in the reported value', () => {
    const error = rejection('  0\t 12 * *  ', 'posix');
    expect(error.feature).toBe(CronSyntaxFeature.MissingFields);
    expect(error.field).toBeUndefined();
    expect(error.value).toBe('0\t 12 * *');
  });

  test('spacing does not change the field count', () => {
    expect(() => parse('  0   12\t*  * 1 ', 'posix')).not.toThrow();
  });

  test('a predefined expression is accepted under crontab', () => {
    expect(() => parse('@daily', 'crontab')).not.toThrow();
  });

  test('a predefined expression is rejected under posix', () => {
    const error = rejection('@daily', 'posix');
    expect(error.feature).toBe(CronSyntaxFeature.PredefinedExpressions);
    expect(error.field).toBeUndefined();
    expect(error.value).toBe('@daily');
  });

  test('a predefined expression is reported without the spacing around it', () => {
    const error = rejection(' @daily ', 'posix');
    expect(error.feature).toBe(CronSyntaxFeature.PredefinedExpressions);
    expect(error.field).toBeUndefined();
    expect(error.value).toBe('@daily');
  });

  test('a library-only predefined expression is rejected under crontab', () => {
    const error = rejection('@weekdays', 'crontab');
    expect(error.feature).toBe(CronSyntaxFeature.ExtraPredefinedExpressions);
    expect(error.field).toBeUndefined();
    expect(error.value).toBe('@weekdays');
  });

  test('a library-only predefined expression is accepted when allowed', () => {
    expect(() => parse('@weekdays', { allow: ['extraPredefinedExpressions'] })).not.toThrow();
  });

  test('allowing library-only names does not allow the standard predefined names', () => {
    const error = rejection('@daily', { allow: ['extraPredefinedExpressions'] });
    expect(error.feature).toBe(CronSyntaxFeature.PredefinedExpressions);
    expect(error.field).toBeUndefined();
    expect(error.value).toBe('@daily');
  });

  test('every second is rejected without the seconds field', () => {
    const error = rejection('@secondly', { allow: ['extraPredefinedExpressions'] });
    expect(error.feature).toBe(CronSyntaxFeature.SecondsField);
    expect(error.field).toBeUndefined();
    expect(error.value).toBe('@secondly');
  });

  test('the predefined feature is reported before the seconds field', () => {
    const error = rejection('@secondly', 'posix');
    expect(error.feature).toBe(CronSyntaxFeature.ExtraPredefinedExpressions);
    expect(error.field).toBeUndefined();
    expect(error.value).toBe('@secondly');
  });

  test('every second is accepted when both features are allowed', () => {
    expect(() => parse('@secondly', { allow: ['extraPredefinedExpressions', 'secondsField'] })).not.toThrow();
  });

  test('a seconds field is rejected under crontab', () => {
    const error = rejection('0 0 12 * * *', 'crontab');
    expect(error.feature).toBe(CronSyntaxFeature.SecondsField);
    expect(error.field).toBe('second');
    expect(error.value).toBe('0');
  });

  test('a seconds field is accepted when allowed', () => {
    expect(() => parse('0 0 12 * * *', { extends: 'crontab', allow: ['secondsField'] })).not.toThrow();
  });

  test('all accepts what no other option accepts', () => {
    expect(() => parse('@secondly', 'all')).not.toThrow();
  });

  test('an undefined option accepts a library-only predefined expression', () => {
    expect(() => parse('@weekdays', undefined as never)).not.toThrow();
  });
});

describe('the syntax error', () => {
  test('a syntax error is an Error with its own name', () => {
    const error = rejection('@daily', 'posix');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('CronSyntaxError');
  });

  test('the message names the field and the value', () => {
    expect(rejection('0 0 12 * * *', 'crontab').message).toBe(
      'Syntax error, a seconds field is not allowed in the second field, got value: 0',
    );
  });

  test('the message gives the expression when there is no field', () => {
    expect(rejection('@daily', 'posix').message).toBe(
      'Syntax error, a predefined expression is not allowed, got expression: @daily',
    );
  });

  test('a predefined expression leaves the field property out', () => {
    expect('field' in rejection('@daily', 'posix')).toBe(false);
  });

  test('a second in a predefined expression leaves the field property out', () => {
    expect('field' in rejection('@secondly', { allow: ['extraPredefinedExpressions'] })).toBe(false);
  });

  test('a missing field leaves the field property out', () => {
    expect('field' in rejection('0 12 * *', 'posix')).toBe(false);
  });

  test('a rejected field keeps the field property', () => {
    expect('field' in rejection('0 0 12 * * *', 'crontab')).toBe(true);
  });
});

describe('the order of errors', () => {
  test('a wrong syntax option is reported before the expression', () => {
    expect(() => CronExpressionParser.parse('not a cron', { syntax: 'nope' })).toThrow(
      'Invalid syntax option, unknown syntax: nope',
    );
  });

  test('an invalid expression keeps its own error under a syntax', () => {
    expect(() => CronExpressionParser.parse('0 0 * * 8', { syntax: 'posix' })).toThrow(
      'Constraint error, got value 8 expected range 0-7',
    );
  });

  test('an invalid expression keeps its own error when a feature is not allowed', () => {
    expect(() => CronExpressionParser.parse('0 0 0 * * 8', { syntax: 'posix' })).toThrow(
      'Constraint error, got value 8 expected range 0-7',
    );
  });

  test('a strict error is reported before a syntax error', () => {
    expect(() => CronExpressionParser.parse('0 0 0 1 * 1', { strict: true, syntax: 'posix' })).toThrow(
      'Cannot use both dayOfMonth and dayOfWeek together in strict mode!',
    );
  });

  test('an invalid time zone is reported before a syntax error', () => {
    expect(() => CronExpressionParser.parse('0 0 12 * * *', { tz: 'Invalid/Zone', syntax: 'crontab' })).toThrow(
      'CronDate: invalid timezone: Invalid/Zone',
    );
  });
});

describe('registering through the parser', () => {
  test('a registered name works as a syntax option', () => {
    CronExpressionParser.registerSyntax('parser-backend', { extends: 'crontab', allow: ['secondsField'] });
    expect(() => parse('0 0 12 * * *', 'parser-backend')).not.toThrow();
    expect(rejection('@weekdays', 'parser-backend').feature).toBe(CronSyntaxFeature.ExtraPredefinedExpressions);
  });
});

describe('month and weekday names', () => {
  test('names parse when allowed', () => {
    expect(() => parse('0 0 * JAN MON-FRI', only('monthAndWeekdayNames'))).not.toThrow();
  });

  test('a month name is rejected when not allowed', () => {
    expectRejected(
      '0 0 * JAN MON-FRI',
      without('monthAndWeekdayNames'),
      CronSyntaxFeature.MonthAndWeekdayNames,
      'month',
      'JAN',
    );
  });

  test('a lower-case name is rejected when not allowed', () => {
    expectRejected(
      '0 0 * jan *',
      without('monthAndWeekdayNames'),
      CronSyntaxFeature.MonthAndWeekdayNames,
      'month',
      'jan',
    );
  });

  test('a weekday name is rejected when not allowed', () => {
    expectRejected(
      '0 0 * * MON',
      without('monthAndWeekdayNames'),
      CronSyntaxFeature.MonthAndWeekdayNames,
      'dayOfWeek',
      'MON',
    );
  });
});

describe('steps', () => {
  test('a step after a wildcard parses when allowed', () => {
    expect(() => parse('*/5 * * * *', only('stepValues'))).not.toThrow();
  });

  test('a step after a range parses when allowed', () => {
    expect(() => parse('10-40/10 * * * *', only('stepValues'))).not.toThrow();
  });

  test('a step is rejected when not allowed', () => {
    expectRejected('*/5 * * * *', without('stepValues'), CronSyntaxFeature.StepValues, 'minute', '*/5');
  });

  test('a step after a single value is its own feature', () => {
    expectRejected('5/10 * * * *', only('stepValues'), CronSyntaxFeature.StepFromSingleValue, 'minute', '5/10');
  });

  test('a step after a single value parses when its feature is allowed', () => {
    expect(() => parse('5/10 * * * *', only('stepFromSingleValue'))).not.toThrow();
  });

  test('a wildcard step is not a single-value step', () => {
    expectRejected('*/5 * * * *', only('stepFromSingleValue'), CronSyntaxFeature.StepValues, 'minute', '*/5');
  });

  test('a step after a named range needs both features', () => {
    expectRejected(
      '0 0 * * MON-FRI/2',
      only('monthAndWeekdayNames'),
      CronSyntaxFeature.StepValues,
      'dayOfWeek',
      'MON-FRI/2',
    );
  });

  test('a step after a named range parses with both features', () => {
    expect(() => parse('0 0 * * MON-FRI/2', only('monthAndWeekdayNames', 'stepValues'))).not.toThrow();
  });

  test('a step after a single name needs its own feature', () => {
    expectRejected(
      '0 0 * JAN/2 *',
      only('monthAndWeekdayNames'),
      CronSyntaxFeature.StepFromSingleValue,
      'month',
      'JAN/2',
    );
  });
});

describe('Sunday as 7', () => {
  const sundayNotAllowed = without('sundayAsSeven');

  test('a plain 7 is rejected when not allowed', () => {
    expectRejected('0 0 * * 7', sundayNotAllowed, CronSyntaxFeature.SundayAsSeven, 'dayOfWeek', '7');
  });

  test('a 7 parses when allowed', () => {
    expect(() => parse('0 0 * * 7', only('sundayAsSeven'))).not.toThrow();
  });

  test('a range ending on 7 is rejected', () => {
    expectRejected('0 0 * * 5-7', sundayNotAllowed, CronSyntaxFeature.SundayAsSeven, 'dayOfWeek', '5-7');
  });

  test('a 7 with a leading zero is rejected', () => {
    expectRejected('0 0 * * 07', sundayNotAllowed, CronSyntaxFeature.SundayAsSeven, 'dayOfWeek', '07');
  });

  test('a 7 in a list is rejected', () => {
    expectRejected('0 0 * * 1,7', sundayNotAllowed, CronSyntaxFeature.SundayAsSeven, 'dayOfWeek', '1,7');
  });

  test('a last 7 is rejected', () => {
    expectRejected('0 0 * * 7L', sundayNotAllowed, CronSyntaxFeature.SundayAsSeven, 'dayOfWeek', '7L');
  });

  test('a second 7 of the month is rejected', () => {
    expectRejected('0 0 * * 7#2', sundayNotAllowed, CronSyntaxFeature.SundayAsSeven, 'dayOfWeek', '7#2');
  });

  test('a step of 7 is not a 7', () => {
    expect(() => parse('0 0 * * */7', sundayNotAllowed)).not.toThrow();
  });

  test('a wildcard is not a 7', () => {
    expect(() => parse('0 0 * * *', sundayNotAllowed)).not.toThrow();
  });

  test('6 is not a 7', () => {
    expect(() => parse('0 0 * * 6', sundayNotAllowed)).not.toThrow();
  });

  test('a 7 in other fields is not a 7', () => {
    expect(() => parse('0 7 7 7 *', sundayNotAllowed)).not.toThrow();
  });

  test('a hashed range up to 7 is not a 7', () => {
    expect(() => parse('0 0 * * H(0-7)', sundayNotAllowed)).not.toThrow();
  });

  test('a range ending on SUN is not a 7', () => {
    expect(() => parse('0 0 * * MON-SUN', sundayNotAllowed)).not.toThrow();
  });
});

describe('the question mark', () => {
  test('a question mark is rejected when not allowed', () => {
    expectRejected('0 0 ? * 1', without('questionMark'), CronSyntaxFeature.QuestionMark, 'dayOfMonth', '?');
  });

  test('a question mark parses when allowed', () => {
    expect(() => parse('0 0 ? * 1', only('questionMark'))).not.toThrow();
  });

  test('a question mark with a step needs both features', () => {
    expectRejected('?/5 * * * *', only('questionMark'), CronSyntaxFeature.StepValues, 'minute', '?/5');
  });

  test('a question mark with a step parses with both features', () => {
    expect(() => parse('?/5 * * * *', only('questionMark', 'stepValues'))).not.toThrow();
  });
});

describe('last day, nearest weekday and nth weekday', () => {
  test('the last day of the month is rejected when not allowed', () => {
    expectRejected('0 0 L * *', without('lastDay'), CronSyntaxFeature.LastDay, 'dayOfMonth', 'L');
  });

  test('the last day of the month parses when allowed', () => {
    expect(() => parse('0 0 L * *', only('lastDay'))).not.toThrow();
  });

  test('the last weekday of its kind is rejected when not allowed', () => {
    expectRejected('0 0 * * 5L', without('lastDay'), CronSyntaxFeature.LastDay, 'dayOfWeek', '5L');
  });

  test('the last weekday by name is rejected when not allowed', () => {
    expectRejected('0 0 * * FRIL', only('monthAndWeekdayNames'), CronSyntaxFeature.LastDay, 'dayOfWeek', 'FRIL');
  });

  test('the L of a month name is not the last day', () => {
    expect(() => parse('0 0 * JUL *', without('lastDay'))).not.toThrow();
  });

  test('LW without nearest weekday is rejected', () => {
    expectRejected('0 0 LW * *', only('lastDay'), CronSyntaxFeature.NearestWeekday, 'dayOfMonth', 'LW');
  });

  test('LW without last day is rejected', () => {
    expectRejected('0 0 LW * *', only('nearestWeekday'), CronSyntaxFeature.LastDay, 'dayOfMonth', 'LW');
  });

  test('LW parses with both features', () => {
    expect(() => parse('0 0 LW * *', only('lastDay', 'nearestWeekday'))).not.toThrow();
  });

  test('the W of a weekday name is not the nearest weekday', () => {
    expect(() => parse('0 0 * * WED', without('nearestWeekday'))).not.toThrow();
  });

  test('the nth weekday is rejected when not allowed', () => {
    expectRejected('0 0 * * 1#2', without('nthWeekday'), CronSyntaxFeature.NthWeekday, 'dayOfWeek', '1#2');
  });

  test('the nth weekday parses when allowed', () => {
    expect(() => parse('0 0 * * 1#2', only('nthWeekday'))).not.toThrow();
  });
});

describe('hashed values', () => {
  test('a hash is rejected when not allowed', () => {
    expectRejected('H * * * *', without('hashedValues'), CronSyntaxFeature.HashedValues, 'minute', 'H');
  });

  test('a plain hash parses when allowed', () => {
    expect(() => parse('H * * * *', only('hashedValues'))).not.toThrow();
  });

  test('a hashed step needs no step feature', () => {
    expect(() => parse('H/5 * * * *', only('hashedValues'))).not.toThrow();
  });

  test('a hashed range with a step needs no step feature', () => {
    expect(() => parse('H(0-29)/10 * * * *', only('hashedValues'))).not.toThrow();
  });

  test('a name in a hashed range is rejected when its feature is not allowed', () => {
    expectRejected(
      '0 0 * H(JAN-MAR) *',
      only('hashedValues'),
      CronSyntaxFeature.MonthAndWeekdayNames,
      'month',
      'H(JAN-MAR)',
    );
  });

  test('a name in a hashed range parses with both features', () => {
    expect(() => parse('0 0 * H(JAN-MAR) *', only('hashedValues', 'monthAndWeekdayNames'))).not.toThrow();
  });

  test('a hashed nth weekday is rejected without the nth weekday feature', () => {
    expectRejected('0 0 * * H#2', only('hashedValues'), CronSyntaxFeature.NthWeekday, 'dayOfWeek', 'H#2');
  });

  test('a hashed nth weekday parses with both features', () => {
    expect(() => parse('0 0 * * H#2', only('hashedValues', 'nthWeekday'))).not.toThrow();
  });

  test('a hash in a list does not hide a 7 beside it', () => {
    // The default seed hashes H to 0 here, and the duplicate check runs first, so this test uses another seed
    const error = rejection('0 0 * * H,7', only('hashedValues'), 'x');
    expect(error).toBeInstanceOf(CronSyntaxError);
    expect(error.feature).toBe(CronSyntaxFeature.SundayAsSeven);
    expect(error.field).toBe('dayOfWeek');
    expect(error.value).toBe('H,7');
  });

  test('the H of a weekday name is not a hash', () => {
    expect(() => parse('0 0 * * THU', without('hashedValues'))).not.toThrow();
  });
});

describe('which feature is reported', () => {
  test('the first field wins', () => {
    expectRejected('H 0 * * 5L', 'posix', CronSyntaxFeature.HashedValues, 'minute', 'H');
  });

  test('in one field the features follow their order', () => {
    expectRejected('0 0 * * MON-FRI/2', 'posix', CronSyntaxFeature.MonthAndWeekdayNames, 'dayOfWeek', 'MON-FRI/2');
  });

  test('in one field across list items the first feature in order is reported', () => {
    expectRejected('0 0 * * 5L,7', 'posix', CronSyntaxFeature.SundayAsSeven, 'dayOfWeek', '5L,7');
  });

  test('a seconds field is reported before the fields', () => {
    expectRejected('0 0 12 * * 5L', 'posix', CronSyntaxFeature.SecondsField, 'second', '0');
  });

  test('missing fields are reported before the fields', () => {
    expectRejected('*/5 12 * *', 'posix', CronSyntaxFeature.MissingFields, undefined, '*/5 12 * *');
  });
});

describe('presets', () => {
  test('crontab takes lists, ranges and steps', () => {
    expect(() => parse('*/15 0 1,15 * 1-5', 'crontab')).not.toThrow();
  });

  test('crontab takes names', () => {
    expect(() => parse('0 0 * JAN MON-FRI', 'crontab')).not.toThrow();
  });

  test('crontab takes Sunday as 7', () => {
    expect(() => parse('0 0 * * 7', 'crontab')).not.toThrow();
  });

  test('crontab takes a range ending on SUN', () => {
    expect(() => parse('0 0 * * MON-SUN', 'crontab')).not.toThrow();
  });

  test('crontab rejects a step after a single value', () => {
    expectRejected('5/10 * * * *', 'crontab', CronSyntaxFeature.StepFromSingleValue, 'minute', '5/10');
  });

  test('crontab rejects the question mark', () => {
    expectRejected('0 0 ? * 1', 'crontab', CronSyntaxFeature.QuestionMark, 'dayOfMonth', '?');
  });

  test('crontab rejects the last day', () => {
    expectRejected('0 0 L * *', 'crontab', CronSyntaxFeature.LastDay, 'dayOfMonth', 'L');
  });

  test('crontab rejects the nth weekday', () => {
    expectRejected('0 0 * * 1#2', 'crontab', CronSyntaxFeature.NthWeekday, 'dayOfWeek', '1#2');
  });

  test('crontab rejects a hash', () => {
    expectRejected('H * * * *', 'crontab', CronSyntaxFeature.HashedValues, 'minute', 'H');
  });

  test('crontab keeps errors the parser already gives', () => {
    expect(() => parse('0 0 * * 0,7', 'crontab')).toThrow('CronDayOfWeek Validation error, duplicate values found: 0');
  });

  test('posix takes lists and ranges', () => {
    expect(() => parse('0 0 1,15 * 1-5', 'posix')).not.toThrow();
  });

  test('posix rejects a step', () => {
    expectRejected('*/5 * * * *', 'posix', CronSyntaxFeature.StepValues, 'minute', '*/5');
  });

  test('posix rejects Sunday as 7', () => {
    expectRejected('0 0 * * 7', 'posix', CronSyntaxFeature.SundayAsSeven, 'dayOfWeek', '7');
  });

  test('all takes a hash, LW and a last weekday in one expression', () => {
    expect(() => parse('H 0 LW * 5L', 'all')).not.toThrow();
  });
});
