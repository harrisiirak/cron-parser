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

const parse = (expression: string, syntax: CronSyntaxOption) =>
  CronExpressionParser.parse(expression, { syntax, hashSeed: 'seed' });

const rejection = (expression: string, syntax: CronSyntaxOption): CronSyntaxError => {
  try {
    parse(expression, syntax);
  } catch (err) {
    return err as CronSyntaxError;
  }
  throw new Error(`${expression} was accepted`);
};

test('crontab allows predefined expressions, names, steps and Sunday as 7', () => {
  expect(allowed('crontab')).toEqual([
    CronSyntaxFeature.PredefinedExpressions,
    CronSyntaxFeature.MonthAndWeekdayNames,
    CronSyntaxFeature.StepValues,
    CronSyntaxFeature.SundayAsSeven,
  ]);
});

test('a deny list without extends is a wrong option', () => {
  expect(() => CronSyntax.from({ deny: ['secondsField'] } as never)).toThrow(
    'Invalid syntax option, "deny" needs "extends"',
  );
});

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

  test('an unknown key is a wrong option', () => {
    expect(() => CronSyntax.from({ only: [] } as never)).toThrow('Invalid syntax option, unknown key: only');
  });

  test('an unknown key set to undefined is a wrong option', () => {
    expect(() => CronSyntax.from({ allow: [], typo: undefined } as never)).toThrow(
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

  test('a feature name every object has is an unknown feature', () => {
    expect(() => CronSyntax.from({ allow: ['toString'] } as never)).toThrow(
      'Invalid syntax option, unknown feature: toString',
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
