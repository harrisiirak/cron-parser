import { describe, expect, it, test } from 'vitest';
import CronDate from '../src/CronDate.js';
import { CronExpression, CronExpressionOptions, TIME_SPAN_OUT_OF_BOUNDS_ERROR_MESSAGE } from '../src/CronExpression.js';
import { CronExpressionParser } from '../src/CronExpressionParser.js';
import { CronFieldCollection } from '../src/CronFieldCollection.js';
import { CronSyntaxFeature, type CronSyntaxOption } from '../src/CronSyntax.js';
import { CronSyntaxError } from '../src/CronSyntaxError.js';
import { CronDayOfMonth, MonthRange } from '../src/fields/index.js';

describe('CronExpressionParser', () => {
  describe('invalid expression', () => {
    test('value out of the range', () => {
      expect(() => CronExpressionParser.parse('61 * * * * *')).toThrow(
        'Constraint error, got value 61 expected range 0-59',
      );
    });

    test('second value out of the range', () => {
      expect(() => CronExpressionParser.parse('-1 * * * * *')).toThrow(
        'Constraint error, got range NaN-1 expected range 0-59',
      );
    });

    test('range order is invalid', () => {
      expect(() => CronExpressionParser.parse('30-20 * * * * *')).toThrow('Invalid range: 30-20, min(30) > max(20)');
    });

    test('invalid range', () => {
      expect(() => CronExpressionParser.parse('- * * * * *')).toThrow(
        'Constraint error, got range NaN-NaN expected range 0-59',
      );
    });

    test.each([
      ['1-5-9 * * * * *', '1-5-9'],
      ['* 1-5-9 * * * *', '1-5-9'],
      ['* * 1-5- * * *', '1-5-'],
      ['* * * 1-5-9 * *', '1-5-9'],
      ['* * * * 1-3-5 *', '1-3-5'],
      ['* * * * * 1-3-5', '1-3-5'],
      ['* 10-20-30/5 * * * *', '10-20-30'],
    ])('range with more than two parts - %s', (expression, range) => {
      expect(() => CronExpressionParser.parse(expression)).toThrow(`Invalid range: ${range}`);
    });

    test.each([
      ['0 0 0 5-7L * *', 'Constraint error, got range 5-NaN expected range 1-31'],
      ['0 0 0 L-3 * *', 'Constraint error, got range NaN-3 expected range 1-31'],
      ['0 0 0 L/2 * *', 'Constraint error, got range NaN-31 expected range 1-31'],
      ['0 0 0 5/2L * *', 'Constraint error, cannot repeat at every NaN time.'],
      ['0 0 0 */2L * *', 'Constraint error, cannot repeat at every NaN time.'],
      ['0 0 0 * * 1-3L', 'Constraint error, got range 1-NaN expected range 0-7'],
      ['0 0 0 * * 1L-3L', 'Constraint error, got range NaN-NaN expected range 0-7'],
      ['0 0 0 * * 1L/2', 'Constraint error, got range NaN-7 expected range 0-7'],
      ['0 0 0 * * */2L', 'Constraint error, cannot repeat at every NaN time.'],
    ])('range or step with an L - %s', (expression, message) => {
      expect(() => CronExpressionParser.parse(expression)).toThrow(message);
    });

    test.each([
      ['3* * * * *', '3*'],
      ['0* 0 1,5 * *', '0*'],
      ['5*/5 * * * *', '5*/5'],
      ['5,10* * * * *', '5,10*'],
      ['* 1* * * *', '1*'],
      ['* 0*/2 * * *', '0*/2'],
      ['0 0 3* * *', '3*'],
      ['0 0 * 1* *', '1*'],
      ['0 0 * * 0*', '0*'],
      ['0 0 * * SUN*', '0*'],
      ['0 0 5? * *', '5?'],
      ['*3 * * * *', '*3'],
      ['* * *3 * *', '*3'],
      ['*-5 * * * *', '*-5'],
      ['1-* * * * *', '1-*'],
      ['** * * * *', '**'],
      ['*/5* * * * *', '*/5*'],
      ['*/*  * * * *', '*/*'],
    ])('wildcard inside a value - %s', (expression, value) => {
      expect(() => CronExpressionParser.parse(expression)).toThrow(`Invalid wildcard, got value: ${value}`);
    });

    test.each([
      ['*/15 * * * *', '*/15 * * * *'],
      ['5,*/20 * * * *', '0,5,20,40 * * * *'],
      ['* * ? * *', '* * ? * *'],
      ['0 0 ?/2 * *', '0 0 */2 * *'],
      ['0 0 * * ?/2', '0 0 * * */2'],
      ['0 0 */5,L * *', '0 0 1,6,11,16,21,26,31,L * *'],
    ])('wildcard as a whole item still parses - %s', (expression, expected) => {
      expect(CronExpressionParser.parse(expression).stringify()).toBe(expected);
    });

    test('minute value out of the range', () => {
      expect(() => CronExpressionParser.parse('* 32,72 * * * *')).toThrow(
        'Constraint error, got value 72 expected range 0-59',
      );
    });

    test('hour value out of the range', () => {
      expect(() => CronExpressionParser.parse('* * 12-36 * * *')).toThrow(
        'Constraint error, got range 12-36 expected range 0-23',
      );
    });

    test('day of the month value out of the range', () => {
      expect(() => CronExpressionParser.parse('* * * 10-15,40 * *')).toThrow(
        'Constraint error, got value 40 expected range 1-31',
      );
    });

    test('month value out of the range', () => {
      expect(() => CronExpressionParser.parse('* * * * */10,12-13 *')).toThrow(
        'Constraint error, got range 12-13 expected range 1-12',
      );
    });

    test('day of the week value out of the range', () => {
      expect(() => CronExpressionParser.parse('* * * * * 9')).toThrow(
        'Constraint error, got value 9 expected range 0-7',
      );
    });

    test('invalid expression that contains too many fields', () => {
      expect(() => CronExpressionParser.parse('* * * * * * * *ASD')).toThrow('Invalid cron expression');
    });

    test.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])(
      'expression named after an Object.prototype member %s is rejected as an unknown alias',
      (expression) => {
        expect(() => CronExpressionParser.parse(expression)).toThrow('Validation error, cannot resolve alias');
      },
    );

    test.each(['  @daily  ', '@daily\n', '\t@hourly\t'])(
      'predefined expression %j with surrounding whitespace is resolved',
      (expression) => {
        const expected = CronExpressionParser.parse(expression.trim()).stringify(true);
        expect(CronExpressionParser.parse(expression).stringify(true)).toEqual(expected);
      },
    );

    test('predefined expression followed by another token is still rejected', () => {
      expect(() => CronExpressionParser.parse('@daily foo')).toThrow();
    });

    test('invalid expression that is too long', () => {
      const field = 'H'.repeat(2048);
      expect(() => CronExpressionParser.parse(`${field} * * * * *`)).toThrow(
        'Invalid cron expression, too long, expected at most 2048 characters',
      );
    });

    test('invalid explicit day of month definition', () => {
      expect(() => {
        const iter = CronExpressionParser.parse('0 0 31 4 *');
        iter.next();
      }).toThrow('Invalid explicit day of month definition');
    });

    test('invalid explicit day of month definition across several months', () => {
      // None of these months has the day, so the expression can never fire.
      for (const expression of ['0 0 31 4,6,9,11 *', '0 0 31 2,4 *', '0 0 31 4-6/2 *', '0 0 31 2-4/2 *']) {
        expect(() => CronExpressionParser.parse(expression)).toThrow('Invalid explicit day of month definition');
      }
    });

    test('explicit day of month valid in at least one of several months', () => {
      const options = { currentDate: new Date('2026-01-15T00:00:00Z'), tz: 'UTC' };
      expect(CronExpressionParser.parse('0 0 31 2,3 *', options).next().toISOString()).toEqual(
        '2026-03-31T00:00:00.000Z',
      );
      expect(CronExpressionParser.parse('0 0 30,31 2,4 *', options).next().toISOString()).toEqual(
        '2026-04-30T00:00:00.000Z',
      );
      expect(CronExpressionParser.parse('0 0 29 2,4 *', options).next().toISOString()).toEqual(
        '2026-04-29T00:00:00.000Z',
      );
    });

    test('explicit day of month rescued by a restricted day of week', () => {
      // Day of month and day of week combine with OR, so an out-of-range day of
      // month is valid when the day of week is restricted: it fires on the
      // matching weekdays.
      const iter = CronExpressionParser.parse('0 0 31 2 1-5');
      const next = iter.next();
      expect(next.getMonth()).toEqual(1); // February
      expect(next.getDay()).toBeGreaterThanOrEqual(1);
      expect(next.getDay()).toBeLessThanOrEqual(5);
    });

    test('invalid characters test - symbol', () => {
      expect(() => CronExpressionParser.parse('10 ! 12 8 0')).toThrow('Invalid characters, got value: !');
    });

    test('invalid characters test - letter', () => {
      expect(() => CronExpressionParser.parse('10 x 12 8 0')).toThrow('Invalid characters, got value: x');
    });

    test('invalid characters test - parentheses', () => {
      expect(() => CronExpressionParser.parse('10 ) 12 8 0')).toThrow('Invalid characters, got value: )');
    });

    test('rejects a fractional step listed after an H token', () => {
      expect(() => CronExpressionParser.parse('H/60,1-59/1e-17 * * * *')).toThrow(
        'Invalid characters, got value: H/60,1-59/1e-17',
      );
    });

    test('interval with invalid characters test', () => {
      expect(() => CronExpressionParser.parse('10 */A 12 8 0')).toThrow('Invalid characters, got value: */A');
    });

    test('range with invalid characters test', () => {
      expect(() => CronExpressionParser.parse('10 0-z 12 8 0')).toThrow('Invalid characters, got value: 0-z');
    });

    test('group with invalid characters test', () => {
      expect(() => CronExpressionParser.parse('10 0,1,z 12 8 0')).toThrow('Invalid characters, got value: 0,1,z');
    });

    test('invalid expression which has repeat 0 times', () => {
      expect(() => CronExpressionParser.parse('0 */0 * * *')).toThrow(
        'Constraint error, cannot repeat at every 0 time.',
      );
    });

    test('invalid expression which has repeat negative number times', () => {
      expect(() => CronExpressionParser.parse('0 */-5 * * *')).toThrow(
        'Constraint error, cannot repeat at every -5 time.',
      );
    });

    test('invalid expression which has multiple combined repeat cycles', () => {
      expect(() => CronExpressionParser.parse('0 5/5/5 * * *')).toThrow('Invalid repeat: 5/5/5');
    });

    test('invalid days of week strings - wrong alias', () => {
      expect(() => CronExpressionParser.parse('15 10 * * MON-TUR')).toThrow(
        'Validation error, cannot resolve alias "tur"',
      );
    });

    test.each([
      ['0 0 1 mon *', 'mon'],
      ['0 0 1 jan-fri *', 'fri'],
      ['0 0 * * jan', 'jan'],
      ['0 0 * * mon-dec', 'dec'],
      ['0 0 * * sat,jul', 'jul'],
    ])('alias of another field is not resolved - %s', (expression, alias) => {
      expect(() => CronExpressionParser.parse(expression)).toThrow(`Validation error, cannot resolve alias "${alias}"`);
    });

    test('aliases of the field itself are resolved', () => {
      const fields = CronExpressionParser.parse('0 0 1 jan-mar,DEC mon-wed,SAT').fields;
      expect(fields.month.values).toEqual([1, 2, 3, 12]);
      expect(fields.dayOfWeek.values).toEqual([1, 2, 3, 6]);
    });

    test('sunday at the end of a named range is day 7', () => {
      const values = (expression: string) => CronExpressionParser.parse(expression).fields.dayOfWeek.values;
      expect(values('0 0 * * MON-SUN')).toEqual(values('0 0 * * 1-7'));
      expect(values('0 0 * * FRI-SUN')).toEqual(values('0 0 * * 5-7'));
      expect(values('0 0 * * sat-sun')).toEqual(values('0 0 * * 6-7'));
      expect(values('0 0 * * 6-SUN')).toEqual(values('0 0 * * 6-7'));
      expect(values('0 0 * * MON-SUN/2')).toEqual(values('0 0 * * 1-7/2'));
      // A range starting on Sunday still means Sunday only
      expect(values('0 0 * * SUN-SUN')).toEqual([0]);
      expect(values('0 0 * * 0-SUN')).toEqual([0]);
      expect(values('0 0 * * SUN-TUE')).toEqual([0, 1, 2]);
    });

    test.each([
      ['05-SUN', '5-7'],
      ['2,05-sun/2', '2,5-7/2'],
      ['7-SUN', '7-7'],
      ['00-SUN', '0-0'],
    ])('parses %s like %s when a numeric weekday range ends in Sunday', (range, numeric) => {
      const values = (day: string) => CronExpressionParser.parse(`0 0 * * ${day}`).fields.dayOfWeek.values;
      expect(values(range)).toEqual(values(numeric));
    });

    test.each([
      ['0 12 * * SUN6', 'SUN6'],
      ['0 12 * * 6SUN', '6SUN'],
      ['0 12 * * 0SUN', '0SUN'],
      ['0 0 * * 0MON-FRI', '0MON-FRI'],
      ['0 0 * * MON-0FRI', 'MON-0FRI'],
      ['0 0 * * MON/FRI', 'MON/FRI'],
      ['0 0 * * */FRI', '*/FRI'],
      ['0 0 * * SUNMON', 'SUNMON'],
      ['0 0 * * SUN,MON6', 'SUN,MON6'],
      ['0 0 * * FRIL1', 'FRIL1'],
      ['0 0 1 JAN2,JUL *', 'JAN2,JUL'],
      ['0 0 1 0JAN,JUL *', '0JAN,JUL'],
      ['0 0 1 JAN,0JUL *', 'JAN,0JUL'],
      ['0 0 1 JAN/JUL *', 'JAN/JUL'],
      ['0 0 1 JANFEB *', 'JANFEB'],
      ['0 0 1 JAN-FEB3 *', 'JAN-FEB3'],
    ])('month or day of week name that is not on its own - %s', (expression, value) => {
      expect(() => CronExpressionParser.parse(expression)).toThrow(`Invalid alias, got value: ${value}`);
    });

    test.each([
      '0 0 * * SUN',
      '0 0 * * SUN,MON',
      '0 0 * * mon-fri',
      '0 0 * * MON-FRI/2',
      '0 0 * * SUN#2',
      '0 0 * * SUN-TUE,FRI',
      '0 0 1 JAN *',
      '0 0 1 JAN-MAR/2 *',
      '0 0 1 JAN,MAR,DEC *',
      '0 0 1 jan-mar,DEC *',
    ])('month or day of week name on its own still parses - %s', (expression) => {
      expect(() => CronExpressionParser.parse(expression)).not.toThrow();
    });

    test('last weekday written with a name still parses', () => {
      const named = CronExpressionParser.parse('0 0 * * FRIL').fields.dayOfWeek.values;
      expect(named).toEqual(CronExpressionParser.parse('0 0 * * 5L').fields.dayOfWeek.values);
    });

    test('invalid list value without value', () => {
      expect(() => {
        CronExpressionParser.parse('*/10 * * * * ,');
      }).toThrow(new Error('Invalid list value format'));
    });

    test('invalid list value with right-side value', () => {
      expect(() => {
        CronExpressionParser.parse('*/10 * * * * ,2');
      }).toThrow(new Error('Invalid list value format'));
    });
    // The Quartz documentation says that if the # character is used then no other expression can be used in the dayOfWeek term:
    // http://www.quartz-scheduler.org/api/2.3.0/index.html
    test('cannot combine `-` range and # occurrence special characters', () => {
      const expression = '0 0 0 ? * 2-4#2';
      expect(() => CronExpressionParser.parse(expression)).toThrow(
        'Constraint error, invalid dayOfWeek `#` and `-` special characters are incompatible',
      );
    });

    test('cannot combine `/` repeat interval and # occurrence special characters', () => {
      const expression = '0 0 0 ? * 1/2#3';
      expect(() => CronExpressionParser.parse(expression)).toThrow(
        'Constraint error, invalid dayOfWeek `#` and `/` special characters are incompatible',
      );
    });

    test('cannot combine `,` list and # occurrence special characters', () => {
      const expression = '0 0 0 ? * 0,6#4';
      expect(() => CronExpressionParser.parse(expression)).toThrow(
        'Constraint error, invalid dayOfWeek `#` and `,` special characters are incompatible',
      );
    });

    test.each(['5L#2', '1L#1', 'L#2'])(
      'cannot combine `L` last occurrence and # occurrence special characters - %s',
      (value) => {
        expect(() => CronExpressionParser.parse(`0 0 0 ? * ${value}`)).toThrow(
          'Constraint error, invalid dayOfWeek `#` and `L` special characters are incompatible',
        );
      },
    );

    test('invalid characters test - dot', () => {
      const expression = '0 0 0 ? * 1.2#2';
      expect(() => CronExpressionParser.parse(expression)).toThrow('Invalid characters, got value: 1.2');
    });

    test('invalid occurrence value', () => {
      const expressions = ['0 0 0 ? * 1#', '0 0 0 ? * 1#0', '0 0 0 ? * 4#6', '0 0 0 ? * 0##4'];
      for (const expression of expressions) {
        expect(() => CronExpressionParser.parse(expression)).toThrow(
          'Constraint error, invalid dayOfWeek occurrence number (#)',
        );
      }
    });

    test.each(['1#1.5', 'MON#0x2', 'MON#2e0', 'MON#+2', 'MON#2.0'])(
      'rejects occurrence numbers with non-digit characters - %s',
      (value) => {
        expect(() => CronExpressionParser.parse(`0 0 0 ? * ${value}`)).toThrow(
          'Constraint error, invalid dayOfWeek occurrence number (#)',
        );
      },
    );

    test('accepts a leading zero in the occurrence number', () => {
      const interval = CronExpressionParser.parse('0 0 0 ? * 1#02', { currentDate: '2026-01-01T00:00:00Z', tz: 'UTC' });
      expect(interval.fields.dayOfWeek.nthDay).toBe(2);
      expect(interval.next().toISOString()).toBe('2026-01-12T00:00:00.000Z');
    });

    test('both dayOfMonth and dayOfWeek used together in strict mode', () => {
      const expression = '0 0 12 1-31 * 1';
      expect(() => CronExpressionParser.parse(expression, { strict: true })).toThrow();
    });

    test.each([
      ['0 0 12 ? * 1', '2022-09-19T12:00:00.000Z'],
      ['0 0 12 15 * ?', '2022-09-15T12:00:00.000Z'],
      ['0 0 12 ? * ?', '2022-09-13T12:00:00.000Z'],
    ])('%s leaves dayOfMonth or dayOfWeek unrestricted in strict mode', (expression, expected) => {
      const options = { currentDate: new Date('2022-09-12T14:00:00Z'), tz: 'UTC', strict: true };
      expect(CronExpressionParser.parse(expression, options).next().toISOString()).toBe(expected);
    });

    test('missing fields when in strict mode', () => {
      const expression = '20 15 * *';
      expect(() => CronExpressionParser.parse(expression, { strict: true })).toThrow();
    });

    test('empty expression in strict mode', () => {
      expect(() => CronExpressionParser.parse('', { strict: true })).toThrow();
    });

    describe('strict mode with a syntax', () => {
      const thrownBy = (expression: string, options: CronExpressionOptions): unknown => {
        try {
          CronExpressionParser.parse(expression, options);
        } catch (err) {
          return err;
        }
        throw new Error(`${expression} was accepted`);
      };

      test('five fields are taken when the syntax has no seconds field', () => {
        expect(() => CronExpressionParser.parse('0 0 * * 1', { strict: true, syntax: 'crontab' })).not.toThrow();
      });

      test('a sixth field is left to the syntax check', () => {
        const error = thrownBy('0 0 0 * * 1', { strict: true, syntax: 'crontab' });
        expect(error).toBeInstanceOf(CronSyntaxError);
        expect((error as CronSyntaxError).feature).toBe(CronSyntaxFeature.SecondsField);
      });

      test('four fields are rejected when the syntax has no seconds field', () => {
        expect(() => CronExpressionParser.parse('0 0 * *', { strict: true, syntax: 'crontab' })).toThrow(
          /^Invalid cron expression, expected 5 fields$/,
        );
      });

      test('an invalid field is reached when the field count passes', () => {
        expect(() => CronExpressionParser.parse('0 0 * * X', { strict: true, syntax: 'crontab' })).toThrow(
          /^Invalid characters, got value: X$/,
        );
      });

      test('five fields are rejected in strict mode without a syntax', () => {
        expect(() => CronExpressionParser.parse('0 0 * * 1', { strict: true })).toThrow(
          /^Invalid cron expression, expected 6 fields$/,
        );
      });

      test('five fields are rejected when the syntax has seconds', () => {
        expect(() =>
          CronExpressionParser.parse('0 0 * * 1', {
            strict: true,
            syntax: { extends: 'crontab', allow: ['secondsField'] },
          }),
        ).toThrow(/^Invalid cron expression, expected 6 fields$/);
      });

      test('five fields are rejected with the default syntax', () => {
        expect(() => CronExpressionParser.parse('0 0 * * 1', { strict: true, syntax: 'default' })).toThrow(
          /^Invalid cron expression, expected 6 fields$/,
        );
      });

      test('a predefined expression parses with a syntax that has no seconds field', () => {
        expect(() => CronExpressionParser.parse('@daily', { strict: true, syntax: 'crontab' })).not.toThrow();
      });

      test('an empty expression is rejected with a syntax that has no seconds field', () => {
        expect(() => CronExpressionParser.parse('', { strict: true, syntax: 'crontab' })).toThrow(
          /^Invalid cron expression$/,
        );
      });

      test('both day fields are rejected with a syntax that has no seconds field', () => {
        expect(() => CronExpressionParser.parse('0 0 1 * 1', { strict: true, syntax: 'posix' })).toThrow(
          /^Cannot use both dayOfMonth and dayOfWeek together in strict mode!$/,
        );
      });
    });

    test('duplicated zero values are rejected', () => {
      expect(() => CronExpressionParser.parse('0,0 0 0 1 1 0')).toThrow(
        'CronSecond Validation error, duplicate values found: 0',
      );
      expect(() => CronExpressionParser.parse('0,0 * * * *')).toThrow(
        'CronMinute Validation error, duplicate values found: 0',
      );
      expect(() => CronExpressionParser.parse('0 0,0 * * *')).toThrow(
        'CronHour Validation error, duplicate values found: 0',
      );
      expect(() => CronExpressionParser.parse('0 0 * * 0,0')).toThrow(
        'CronDayOfWeek Validation error, duplicate values found: 0',
      );
    });

    test('listing both sunday spellings is rejected as a duplicate', () => {
      expect(() => CronExpressionParser.parse('0 0 * * 0,7')).toThrow(
        'CronDayOfWeek Validation error, duplicate values found: 0',
      );
      expect(() => CronExpressionParser.parse('0 0 * * 7,0')).toThrow(
        'CronDayOfWeek Validation error, duplicate values found: 0',
      );
    });

    test('lists that contain a single zero are accepted', () => {
      expect(() => CronExpressionParser.parse('0,30 * * * *')).not.toThrow();
      expect(() => CronExpressionParser.parse('0-5 * * * *')).not.toThrow();
    });

    test('expressions with duplicated zero values fail at parse instead of crashing stringify', () => {
      expect(() => CronExpressionParser.parse('0,0,0 * * * *')).toThrow(
        'CronMinute Validation error, duplicate values found: 0',
      );
      expect(() => CronExpressionParser.parse('0 0 * * 0,0,0')).toThrow(
        'CronDayOfWeek Validation error, duplicate values found: 0',
      );
    });

    test('a long list of repeated wildcards is rejected in every field', () => {
      const field = '*,'.repeat(300) + '*';
      expect(() => CronExpressionParser.parse(`${field} * * * * *`)).toThrow('too many values in Second field');
      expect(() => CronExpressionParser.parse(`* ${field} * * * *`)).toThrow('too many values in Minute field');
      expect(() => CronExpressionParser.parse(`* * ${field} * * *`)).toThrow('too many values in Hour field');
      expect(() => CronExpressionParser.parse(`* * * ${field} * *`)).toThrow('too many values in DayOfMonth field');
      expect(() => CronExpressionParser.parse(`* * * * ${field} *`)).toThrow('too many values in Month field');
      expect(() => CronExpressionParser.parse(`* * * * * ${field}`)).toThrow('too many values in DayOfWeek field');
    });

    test('a list of hashed steps is rejected once it expands past the value cap', () => {
      const field = 'H/1,'.repeat(40) + 'H/1';
      expect(() => CronExpressionParser.parse(`${field} * * * * *`)).toThrow('too many values in Second field');
      expect(() => CronExpressionParser.parse(`* * * * * ${field}`)).toThrow('too many values in DayOfWeek field');
    });
  });

  describe('take multiple dates', () => {
    test('step', () => {
      const options = {
        currentDate: new CronDate('Wed, 26 Dec 2012 14:38:53'),
      };
      const interval = CronExpressionParser.parse('6/23 * * * *', options);

      let next = interval.next();
      expect(next.getMinutes()).toEqual(52);
      next = interval.next();
      expect(next.getMinutes()).toEqual(6);
      next = interval.next();
      expect(next.getMinutes()).toEqual(29);
      next = interval.next();
      expect(next.getMinutes()).toEqual(52);
    });

    test('range', () => {
      const interval = CronExpressionParser.parse('10-30 2 12 8 0');
      const intervals = interval.take(20);

      for (let i = 0, c = intervals.length; i < c; i++) {
        const next = intervals[i];
        expect(next.getDay() === 0 || next.getDate() === 12).toBeTruthy();
        expect(next.getMonth()).toEqual(7);
        expect(next.getHours()).toEqual(2);
        expect(next.getMinutes()).toEqual(10 + i);
      }
    });

    test('incremental range with step', () => {
      const interval = CronExpressionParser.parse('10-30/2 2 12 8 0');
      const intervals = interval.take(10);

      for (let i = 0, c = intervals.length; i < c; i++) {
        const next = intervals[i];
        expect(next).toBeTruthy();
        expect(next.getDay() === 0 || next.getDate() === 12).toBeTruthy();
        expect(next.getMonth()).toEqual(7);
        expect(next.getHours()).toEqual(2);
        expect(next.getMinutes()).toEqual(10 + i * 2);
      }
    });

    test('limited with start and end date', () => {
      const options = <CronExpressionOptions>{
        currentDate: new CronDate('Wed, 26 Dec 2012 14:38:53'),
        startDate: new CronDate('Wed, 26 Dec 2012 12:40:00'),
        endDate: new CronDate('Wed, 26 Dec 2012 16:40:00'),
        tz: 'UTC',
      };

      const interval = CronExpressionParser.parse('*/20 * * * *', options);
      const expected = [
        '2012-12-26T14:40:00.000Z',
        '2012-12-26T15:00:00.000Z',
        '2012-12-26T15:20:00.000Z',
        '2012-12-26T15:40:00.000Z',
        '2012-12-26T16:00:00.000Z',
      ];

      for (const date of interval.take(5)) {
        expect(date.toISOString()).toEqual(expected.shift());
      }
    });
  });

  test('valid ES6 iterator should be returned', () => {
    const options = {
      currentDate: new CronDate('Wed, 26 Dec 2012 14:38:53'),
      endDate: new CronDate('Wed, 26 Dec 2012 15:40:00'),
    };

    const interval = CronExpressionParser.parse('*/25 * * * *', options);
    const iterator = interval[Symbol.iterator]();

    let val: IteratorResult<CronDate> = iterator.next();
    expect(val).not.toBeNull();
    expect(val.value).toBeTruthy();
    expect(val.done).toBeFalsy();

    val = iterator.next();
    expect(val).not.toBeNull();
    expect(val.value).toBeTruthy();
    expect(val.done).toBeFalsy();

    val = iterator.next();
    expect(val).not.toBeNull();
    expect(val.value).toBeTruthy();
    expect(val.done).toBeFalsy();

    val = iterator.next();
    expect(val).not.toBeNull();
    expect(val.value).toBeUndefined();
    expect(val.done).toBeTruthy();
  });

  test('valid ES6 iterator works with for..of loop', () => {
    const options = {
      currentDate: new CronDate('Wed, 26 Dec 2012 14:38:53'),
      endDate: new CronDate('Wed, 26 Dec 2012 15:40:00'),
    };
    const interval = CronExpressionParser.parse('*/25 * * * *', options);

    const dates = [];
    for (const date of interval) {
      dates.push(date);
    }

    expect(dates.length).toEqual(3);
  });

  test('empty expression', () => {
    const interval = CronExpressionParser.parse('');
    const date = new CronDate();
    date.addMinute();

    const next = interval.next();
    expect(next).toBeInstanceOf(CronDate);
    expect(date.getMinutes()).toEqual(date.getMinutes());
  });

  test('default expression', () => {
    const interval = CronExpressionParser.parse('* * * * *');
    const date = new CronDate();
    date.addMinute();

    const next = interval.next();
    expect(next).toBeInstanceOf(CronDate);
    expect(date.getMinutes()).toEqual(date.getMinutes());
  });

  test('default expression (tab as field separator)', () => {
    const interval = CronExpressionParser.parse('*	*	*	*	*');
    const date = new CronDate();
    date.addMinute();

    const next = interval.next();
    expect(next).toBeInstanceOf(CronDate);
    expect(date.getMinutes()).toEqual(date.getMinutes());
  });

  test('default expression (mixed tab and space usage)', () => {
    const interval = CronExpressionParser.parse('* \t    *\t \t  *   *  \t \t  *');
    const date = new CronDate();
    date.addMinute();

    const next = interval.next();
    expect(next).toBeInstanceOf(CronDate);
    expect(date.getMinutes()).toEqual(date.getMinutes());
  });

  test('incremental minutes expression test', () => {
    const interval = CronExpressionParser.parse('*/3 * * * *');
    const next = interval.next();
    expect(next).toBeInstanceOf(CronDate);
    expect(next.getMinutes() % 3).toEqual(0);
  });

  test('fixed expression test', () => {
    const interval = CronExpressionParser.parse('10 2 12 8 0');
    const next = interval.next();
    expect(next).toBeInstanceOf(CronDate);
    expect(next.getDay() === 0 || next.getDate() === 12).toBeTruthy();
    expect(next.getMonth()).toEqual(7);
    expect(next.getHours()).toEqual(2);
    expect(next.getMinutes()).toEqual(10);
  });

  test('range test with non-standard value and repeat (second)', () => {
    const options = {
      currentDate: new CronDate('Wed, 26 Dec 2012 14:38:53'),
    };
    const interval = CronExpressionParser.parse('0/30 * * * * ?', options);

    let next = interval.next();
    expect(next.getSeconds()).toEqual(0);

    next = interval.next();
    expect(next.getSeconds()).toEqual(30);

    next = interval.next();
    expect(next.getSeconds()).toEqual(0);
  });

  test('range test with non-standard value and repeat (second)', () => {
    const options = {
      currentDate: new CronDate('Wed, 26 Dec 2012 14:38:00'),
    };
    const interval = CronExpressionParser.parse('1/2 * * * * ?', options);

    let next = interval.next();
    expect(next.getSeconds()).toEqual(1);

    next = interval.next();
    expect(next.getSeconds()).toEqual(3);

    next = interval.next();
    expect(next.getSeconds()).toEqual(5);
  });

  test('range with the same start and end value', () => {
    const interval = CronExpressionParser.parse('*/10 2-2 * * *');
    expect(interval).toBeTruthy();
  });

  test('predefined expression', () => {
    const interval = CronExpressionParser.parse('@yearly');
    const date = new CronDate();
    date.addYear();

    const next = interval.next();
    expect(next.getFullYear()).toEqual(date.getFullYear());
  });

  test('@midnight is resolved like @daily', () => {
    const options = { currentDate: new Date('2026-01-01T12:00:00Z'), tz: 'UTC' };
    const expression = CronExpressionParser.parse('@midnight', options);
    expect(expression.stringify(true)).toEqual('0 0 0 * * *');
    expect(expression.next().toISOString()).toEqual('2026-01-02T00:00:00.000Z');
  });

  test('limited with start and end date in forward direction', () => {
    const options = <CronExpressionOptions>{
      currentDate: new CronDate('Wed, 26 Dec 2012 14:38:53'),
      startDate: new CronDate('Wed, 26 Dec 2012 12:40:00'),
      endDate: new CronDate('Wed, 26 Dec 2012 16:40:00'),
    };

    const interval = CronExpressionParser.parse('*/20 * * * *', options);

    const dates1 = interval.take(10);
    expect(dates1.length).toEqual(7); // 'Dates count matches for positive iteration'

    interval.reset();

    const dates2 = interval.take(-10);
    expect(dates2.length).toEqual(6); // 'Dates count matches for negative iteration'

    interval.reset();

    // Forward iteration
    let next = interval.next();
    expect(next.getHours()).toEqual(14);
    expect(next.getMinutes()).toEqual(40);
    next = interval.next();
    expect(next.getHours()).toEqual(15);
    expect(next.getMinutes()).toEqual(0);
    next = interval.next();
    expect(next.getHours()).toEqual(15);
    expect(next.getMinutes()).toEqual(20);
    next = interval.next();
    expect(next.getHours()).toEqual(15);
    expect(next.getMinutes()).toEqual(40);
    next = interval.next();
    expect(next.getHours()).toEqual(16);
    expect(next.getMinutes()).toEqual(0);
    next = interval.next();
    expect(next.getHours()).toEqual(16);
    expect(next.getMinutes()).toEqual(20);
    next = interval.next();
    expect(next.getHours()).toEqual(16);
    expect(next.getMinutes()).toEqual(40);
    expect(() => interval.next()).toThrow(); // 'Should fail'

    next = interval.prev();
    expect(next.getHours()).toEqual(16);
    expect(next.getMinutes()).toEqual(20);
  });

  test('limited with start and end date in backwards direction', () => {
    const options = <CronExpressionOptions>{
      currentDate: new CronDate('Wed, 26 Dec 2012 14:38:53'),
      startDate: new CronDate('Wed, 26 Dec 2012 12:40:00'),
      endDate: new CronDate('Wed, 26 Dec 2012 16:40:00'),
    };

    const interval = CronExpressionParser.parse('*/20 * * * *', options);

    // Backward iteration
    let prev = interval.prev();
    expect(prev.getHours()).toEqual(14);
    expect(prev.getMinutes()).toEqual(20);
    prev = interval.prev();
    expect(prev.getHours()).toEqual(14);
    expect(prev.getMinutes()).toEqual(0);
    prev = interval.prev();
    expect(prev.getHours()).toEqual(13);
    expect(prev.getMinutes()).toEqual(40);
    prev = interval.prev();
    expect(prev.getHours()).toEqual(13);
    expect(prev.getMinutes()).toEqual(20);
    prev = interval.prev();
    expect(prev.getHours()).toEqual(13);
    expect(prev.getMinutes()).toEqual(0);
    expect(interval.hasPrev()).toBe(true);
    prev = interval.prev();
    expect(prev.getHours()).toEqual(12);
    expect(prev.getMinutes()).toEqual(40);
    expect(interval.hasPrev()).toBe(false);
    expect(() => interval.prev()).toThrow(); // 'Should fail'
  });

  test('reset to given date', () => {
    const options = {
      currentDate: new CronDate('Wed, 26 Dec 2012 14:38:53'),
    };
    const interval = CronExpressionParser.parse('*/20 * * * *', options);

    // Forward iteration
    let next = interval.next();
    expect(next.getHours()).toEqual(14);
    expect(next.getMinutes()).toEqual(40);

    interval.reset(); // defaults to initial currentDate

    next = interval.next();
    expect(next.getHours()).toEqual(14);
    expect(next.getMinutes()).toEqual(40);

    interval.reset(new CronDate('Wed, 26 Dec 2012 17:23:53'));

    next = interval.next();
    expect(next.getHours()).toEqual(17);
    expect(next.getMinutes()).toEqual(40);

    next = interval.next();
    expect(next.getHours()).toEqual(18);
    expect(next.getMinutes()).toEqual(0);

    interval.reset(new Date('2019-06-18T08:18:36.000'));

    next = interval.prev();
    expect(next.getDate()).toEqual(18);
    expect(next.getHours()).toEqual(8);
    expect(next.getMinutes()).toEqual(0);

    next = interval.prev();
    expect(next.getDate()).toEqual(18);
    expect(next.getHours()).toEqual(7);
    expect(next.getMinutes()).toEqual(40);
  });

  test('using day of week string', () => {
    const interval = CronExpressionParser.parse('15 10 * * SUN');
    const intervals = interval.take(8);
    for (const next of intervals) {
      const day = next.getDay();
      expect(day === 0).toBeTruthy();
      expect(next.getHours()).toEqual(10);
      expect(next.getMinutes()).toEqual(15);
    }
  });

  test('using days of week strings', () => {
    const interval = CronExpressionParser.parse('15 10 * * MON-TUE');
    const intervals = interval.take(8);
    for (const next of intervals) {
      const day = next.getDay();
      expect(day === 1 || day === 2).toBeTruthy();
      expect(next.getHours()).toEqual(10);
      expect(next.getMinutes()).toEqual(15);
    }
  });

  test('using mixed days of week strings', () => {
    const options = {
      currentDate: new CronDate('Wed, 26 Dec 2012 14:38:53'),
    };

    const interval = CronExpressionParser.parse('15 10 * jAn-FeB mOn-tUE', options);
    const intervals = interval.take(8);
    for (const next of intervals) {
      const day = next.getDay();
      const month = next.getMonth();
      expect(month === 0 || month === 1).toBeTruthy();
      expect(day === 1 || day === 2).toBeTruthy();
      expect(next.getHours()).toEqual(10);
      expect(next.getMinutes()).toEqual(15);
    }
  });

  test('using non-standard second field (wildcard)', () => {
    const options = {
      currentDate: new CronDate('Wed, 26 Dec 2012 14:38:00'),
      endDate: new CronDate('Wed, 26 Dec 2012 15:40:00'),
    };

    const interval = CronExpressionParser.parse('* * * * * *', options);
    const intervals = interval.take(10);
    for (const [index, next] of intervals.entries()) {
      expect(next.getSeconds()).toEqual(index);
    }
  });

  test('using non-standard second field (step)', () => {
    const options = {
      currentDate: new CronDate('Wed, 26 Dec 2012 14:38:00'),
      endDate: new CronDate('Wed, 26 Dec 2012 15:40:00'),
    };

    const interval = CronExpressionParser.parse('*/20 * * * * *', options);
    const intervals = interval.take(3);
    expect(intervals[0].getSeconds()).toEqual(0);
    expect(intervals[1].getSeconds()).toEqual(20);
    expect(intervals[2].getSeconds()).toEqual(40);
  });

  test('using non-standard second field (range)', () => {
    const options = {
      currentDate: new CronDate('Wed, 26 Dec 2012 14:38:00'),
      endDate: new CronDate('Wed, 26 Dec 2012 15:40:00'),
    };

    const interval = CronExpressionParser.parse('20-40/10 * * * * *', options);
    const intervals = interval.take(3);
    for (const [index, next] of intervals.entries()) {
      expect(next.getSeconds()).toEqual(20 + index * 10);
    }
  });

  test('pads a four field expression with a zero second and a wildcard minute', () => {
    const interval = CronExpressionParser.parse('20 15 * *');
    expect(interval.stringify(true)).toEqual('0 * 20 15 * *');
  });

  test('pads a three field expression with a zero second and wildcard minutes and hours', () => {
    const interval = CronExpressionParser.parse('15 * *');
    expect(interval.stringify(true)).toEqual('0 * * 15 * *');
  });

  test('keeps five field expressions unchanged when padding', () => {
    const interval = CronExpressionParser.parse('20 15 * * *');
    expect(interval.stringify(true)).toEqual('0 20 15 * * *');
  });

  test('advances occurrences one minute apart for a four field expression', () => {
    const options = {
      currentDate: new CronDate('Wed, 26 Dec 2012 14:38:00'),
    };

    const interval = CronExpressionParser.parse('20 15 * *', options);
    const first = interval.next();
    const second = interval.next();
    expect(second.getTime() - first.getTime()).toEqual(60000);
  });

  test('using explicit month definition and */5 day of month step', () => {
    const firstIterator = CronExpressionParser.parse('0 12 */5 6 *', {
      currentDate: '2019-06-01T11:00:00.000',
    });
    const firstExpectedDates = [
      new CronDate('2019-06-01T12:00:00.000'),
      new CronDate('2019-06-06T12:00:00.000'),
      new CronDate('2019-06-11T12:00:00.000'),
      new CronDate('2019-06-16T12:00:00.000'),
      new CronDate('2019-06-21T12:00:00.000'),
      new CronDate('2019-06-26T12:00:00.000'),
      new CronDate('2020-06-01T12:00:00.000'),
    ];
    for (const expectedDate of firstExpectedDates) {
      expect(expectedDate.toISOString()).toEqual(firstIterator.next().toISOString());
    }

    const secondIterator = CronExpressionParser.parse('0 15 */5 5 *', {
      currentDate: '2019-05-01T11:00:00.000',
    });
    const secondExpectedDates = [
      new CronDate('2019-05-01T15:00:00.000'),
      new CronDate('2019-05-06T15:00:00.000'),
      new CronDate('2019-05-11T15:00:00.000'),
      new CronDate('2019-05-16T15:00:00.000'),
      new CronDate('2019-05-21T15:00:00.000'),
      new CronDate('2019-05-26T15:00:00.000'),
      new CronDate('2019-05-31T15:00:00.000'),
      new CronDate('2020-05-01T15:00:00.000'),
    ];
    for (const expectedDate of secondExpectedDates) {
      expect(expectedDate.toISOString()).toEqual(secondIterator.next().toISOString());
    }
  });

  test('drops day of month values that the month cannot contain', () => {
    const interval = CronExpressionParser.parse('0 0 16,31 6 *');
    expect(interval.fields.dayOfMonth.values).toEqual([16]);
  });

  test('drops day of month values outside the month from a stepped range', () => {
    const interval = CronExpressionParser.parse('0 0 16/5 6 *');
    expect(interval.fields.dayOfMonth.values).toEqual([16, 21, 26]);
  });

  test('limits a wildcard day of month to the length of the month', () => {
    const interval = CronExpressionParser.parse('0 0 * 2 *');
    expect(interval.fields.dayOfMonth.values).toHaveLength(29);
    expect(interval.fields.dayOfMonth.isWildcard).toEqual(true);
  });

  test('keeps day of month values when more than one month is given', () => {
    const interval = CronExpressionParser.parse('0 0 31 1,6 *');
    expect(interval.fields.dayOfMonth.values).toEqual([31]);
  });

  test('keeps the last day of month character when a single month is given', () => {
    const interval = CronExpressionParser.parse('0 0 L 2 *');
    expect(interval.fields.dayOfMonth.values).toEqual(['L']);
  });

  test('renders a stepped day of month in a single month to a stable expression', () => {
    const rendered = CronExpressionParser.parse('* * 9-20/3 16-26/5 jun *').stringify(true);
    expect(rendered).toEqual('* * 9-18/3 16-26/5 6 *');
    expect(CronExpressionParser.parse(rendered).stringify(true)).toEqual(rendered);
  });

  test('day of month and week are both set', () => {
    const interval = CronExpressionParser.parse('10 2 12 8 0');
    let next = interval.next();
    expect(next.getDay() === 0 || next.getDate() === 12).toBeTruthy();
    expect(next.getMonth()).toEqual(7);

    next = interval.next();
    expect(next.getDay() === 0 || next.getDate() === 12).toBeTruthy();
    expect(next.getMonth()).toEqual(7);

    next = interval.next();
    expect(next.getDay() === 0 || next.getDate() === 12).toBeTruthy();
    expect(next.getMonth()).toEqual(7);

    next = interval.next();
    expect(next.getDay() === 0 || next.getDate() === 12).toBeTruthy();
    expect(next.getMonth()).toEqual(7);
  });

  test('day of month combined with nth day of week (OR)', () => {
    // Day of month 8 OR the 3rd Friday of the month; the two combine with OR.
    const expectedDates = [
      '2024-01-08T00:00:00.000Z',
      '2024-01-19T00:00:00.000Z',
      '2024-02-08T00:00:00.000Z',
      '2024-02-16T00:00:00.000Z',
      '2024-03-08T00:00:00.000Z',
      '2024-03-15T00:00:00.000Z',
    ];
    const interval = CronExpressionParser.parse('0 0 0 8 * 5#3', {
      currentDate: '2024-01-01T00:00:00.000Z',
      tz: 'UTC',
    });
    for (const expectedDate of expectedDates) {
      expect(interval.next().toISOString()).toEqual(expectedDate);
    }
  });

  test('day of month is unspecified', () => {
    // At 02:10:00am, on every Wednesday, every month
    const expectedDates = [
      '2023-05-03T02:10:00.000Z',
      '2023-05-10T02:10:00.000Z',
      '2023-05-17T02:10:00.000Z',
      '2023-05-24T02:10:00.000Z',
      '2023-05-31T02:10:00.000Z',
      '2023-06-07T02:10:00.000Z',
      '2023-06-14T02:10:00.000Z',
      '2023-06-21T02:10:00.000Z',
      '2023-06-28T02:10:00.000Z',
      '2023-07-05T02:10:00.000Z',
    ];

    const options = {
      currentDate: '2023-04-29T00:00:00.000',
      tz: 'UTC',
    };
    const interval = CronExpressionParser.parse('10 2 ? * 3', options);
    for (const expectedDate of expectedDates) {
      expect(interval.next().toISOString()).toEqual(expectedDate);
    }
  });

  test('day of week is unspecified', () => {
    const interval = CronExpressionParser.parse('10 2 3,6 * ?');
    let next = interval.next();
    expect(next.getDate() === 3 || next.getDate() === 6).toBeTruthy();

    let prevDate = next.getDate();
    next = interval.next();
    expect((next.getDate() === 3 || next.getDate() === 6) && next.getDate() !== prevDate).toBeTruthy();
    prevDate = next.getDate();

    next = interval.next();
    expect(next).toBeTruthy();
    expect((next.getDate() === 3 || next.getDate() === 6) && next.getDate() !== prevDate).toBeTruthy();
    prevDate = next.getDate();

    next = interval.next();
    expect(next).toBeTruthy();
    expect((next.getDate() === 3 || next.getDate() === 6) && next.getDate() !== prevDate).toBeTruthy();
  });

  test('day of month and week are both set and dow is 7', () => {
    const interval = CronExpressionParser.parse('10 2 12 8 7');

    let next = interval.next();
    expect(next.getDay() === 0 || next.getDate() === 12).toBeTruthy();
    expect(next.getMonth()).toEqual(7);

    next = interval.next();
    expect(next.getDay() === 0 || next.getDate() === 12).toBeTruthy();
    expect(next.getMonth()).toEqual(7);

    next = interval.next();
    expect(next.getDay() === 0 || next.getDate() === 12).toBeTruthy();
    expect(next.getMonth()).toEqual(7);

    next = interval.next();
    expect(next.getDay() === 0 || next.getDate() === 12).toBeTruthy();
    expect(next.getMonth()).toEqual(7);
  });

  test('day of month is wildcard, month and day of week are both set', () => {
    const options = {
      currentDate: new CronDate('Mon, 31 May 2021 12:00:00'),
    };
    const interval = CronExpressionParser.parse('0 0 * 6 2', options);
    const expectedDayMatches = [1, 8, 15, 22, 29];

    for (const dayOfMonth of expectedDayMatches) {
      const next = interval.next();
      expect(next.getDay()).toEqual(2);
      expect(next.getDate()).toEqual(dayOfMonth);
      expect(next.getMonth()).toEqual(5);
    }
  });

  test('day of month contains multiple ranges and day of week is wildcard', () => {
    const options = {
      currentDate: new CronDate('Sat, 1 Dec 2012 14:38:53'),
    };
    const interval = CronExpressionParser.parse('0 0 0 2-4,7-31 * *', options);

    let next = interval.next();
    expect(next.getDate()).toEqual(2);
    expect(next.getMonth()).toEqual(11);

    next = interval.next();
    expect(next.getDate()).toEqual(3);
    expect(next.getMonth()).toEqual(11);

    next = interval.next();
    expect(next.getDate()).toEqual(4);
    expect(next.getMonth()).toEqual(11);

    next = interval.next();
    expect(next.getDate()).toEqual(7);
    expect(next.getMonth()).toEqual(11);

    next = interval.next();
    expect(next.getDate()).toEqual(8);
    expect(next.getMonth()).toEqual(11);
    expect(() => interval.next()).not.toThrow();
  });

  test('day of month and week are both set and dow is 6,0', () => {
    const options = {
      currentDate: new CronDate('Wed, 26 Dec 2012 14:38:53'),
    };
    const interval = CronExpressionParser.parse('10 2 12 8 6,0', options);

    let next = interval.next();
    expect(next.getDay() === 6 || next.getDate() === 12).toBeTruthy();
    expect(next.getMonth()).toEqual(7);

    next = interval.next();
    expect(next.getDay() === 0 || next.getDate() === 12).toBeTruthy();
    expect(next.getMonth()).toEqual(7);

    next = interval.next();
    expect(next.getDay() === 6 || next.getDate() === 12).toBeTruthy();
    expect(next.getMonth()).toEqual(7);

    next = interval.next();
    expect(next.getDay() === 0 || next.getDate() === 12).toBeTruthy();
    expect(next.getMonth()).toEqual(7);
  });

  test('day of month and week are both set and dow is 6-7', () => {
    // if both "day of month" (field 3) and "day of week" (field 5) are restricted (not contain "*"), then one or both must match the current day.
    // At 02:10 AM, on day 12 of the month, Saturday through Sunday, only in August
    const expectedDates = [
      '2013-08-03T02:10:00.000Z', // - Saturday
      '2013-08-04T02:10:00.000Z', // - Sunday
      '2013-08-10T02:10:00.000Z', // - Saturday
      '2013-08-11T02:10:00.000Z', // - Sunday
      '2013-08-12T02:10:00.000Z', // - Monday - 12th of month
      '2013-08-17T02:10:00.000Z', // - Saturday
      '2013-08-18T02:10:00.000Z', // - Sunday
      '2013-08-24T02:10:00.000Z', // - Saturday
      '2013-08-25T02:10:00.000Z', // - Sunday
      '2013-08-31T02:10:00.000Z', // - Saturday
      '2014-08-02T02:10:00.000Z', // - Saturday
      '2014-08-03T02:10:00.000Z', // - Sunday
      '2014-08-09T02:10:00.000Z', // - Saturday
      '2014-08-10T02:10:00.000Z', // - Sunday
      '2014-08-12T02:10:00.000Z', // - Tuesday - 12th of month
    ];

    const options = {
      currentDate: new CronDate('Wed, 26 Dec 2012 14:38:53'),
      tz: 'UTC',
    };
    const interval = CronExpressionParser.parse('10 2 12 8 6-7', options);

    let next = interval.next();
    for (const expectedDate of expectedDates) {
      expect(next.toISOString()).toEqual(expectedDate);
      next = interval.next();
    }
  });

  test('day of month validation should be ignored when day of month is wildcard and month is set', () => {
    const options = {
      currentDate: new CronDate('2020-05-01T15:00:00.000'),
    };
    const interval = CronExpressionParser.parse('* * * * 2 *', options);
    const next = interval.next();
    expect(next.getHours()).toEqual(0);
    expect(next.getDate()).toEqual(1);
    expect(next.getMonth() + 1).toEqual(2);
  });

  test('day and date in week should match', () => {
    const interval = CronExpressionParser.parse('0 1 1 1 * 1');

    let next = interval.next();
    expect(next.getHours()).toEqual(1);
    expect(next.getDay() === 1 || next.getDate() === 1).toBeTruthy();

    next = interval.next();
    expect(next.getHours()).toEqual(1);
    expect(next.getDay() === 1 || next.getDate() === 1).toBeTruthy();

    next = interval.next();
    expect(next.getHours()).toEqual(1);
    expect(next.getDay() === 1 || next.getDate() === 1).toBeTruthy();
  });

  test('should sort ranges and values in ascending order', () => {
    const options = {
      currentDate: new CronDate('Wed, 26 Dec 2012 14:38:53'),
    };
    const interval = CronExpressionParser.parse('0 12,13,10,1-3 * * *', options);
    const expectedHours = [1, 2, 3, 10, 12, 13];
    for (const expectedHour of expectedHours) {
      const next = interval.next();
      expect(next.getHours()).toEqual(expectedHour);
    }
  });

  test('dow 6,7 6,0 0,6 7,6 should be equivalent', () => {
    const options = {
      currentDate: new CronDate('Wed, 26 Dec 2012 14:38:53'),
    };

    const expressions = ['30 16 * * 6,7', '30 16 * * 6,0', '30 16 * * 0,6', '30 16 * * 7,6'];
    for (const expression of expressions) {
      const interval = CronExpressionParser.parse(expression, options);
      let next = interval.next();
      expect(next.getDay() === 6).toBeTruthy();

      next = interval.next();
      expect(next.getDay() === 0).toBeTruthy();

      next = interval.next();
      expect(next.getDay() === 6).toBeTruthy();
    }
  });

  test('hour 0 9,11,1 * * * and 0 1,9,11 * * * should be equivalent', () => {
    const options = {
      currentDate: new CronDate('Wed, 26 Dec 2012 00:00:00'),
    };
    const expressions = ['0 9,11,1 * * *', '0 1,9,11 * * *'];
    for (const expression of expressions) {
      const interval = CronExpressionParser.parse(expression, options);
      let next = interval.next();
      expect(next.getHours()).toEqual(1);

      next = interval.next();
      expect(next.getHours()).toEqual(9);

      next = interval.next();
      expect(next.getHours()).toEqual(11);

      next = interval.next();
      expect(next.getHours()).toEqual(1);

      next = interval.next();
      expect(next.getHours()).toEqual(9);

      next = interval.next();
      expect(next.getHours()).toEqual(11);
    }
  });

  test('it will work with #139 issue case', () => {
    const options = {
      currentDate: new Date('2018-11-15T16:15:33.522Z'),
      tz: 'Europe/Madrid',
    };
    const interval = CronExpressionParser.parse('0 0 0 1,2 * *', options);
    const next = interval.next();
    expect(next.getFullYear()).toEqual(2018);
    expect(next.getDate()).toEqual(1);
    expect(next.getMonth()).toEqual(11);
  });

  test('should work for valid first/second/third/fourth/fifth occurrence dayOfWeek (# char)', () => {
    const options = {
      currentDate: new CronDate('2019-04-30'),
    };

    const expectedFirstDates = [
      new CronDate('2019-05-05'),
      new CronDate('2019-06-02'),
      new CronDate('2019-07-07'),
      new CronDate('2019-08-04'),
    ];
    const expectedSecondDates = [
      new CronDate('2019-05-12'),
      new CronDate('2019-06-09'),
      new CronDate('2019-07-14'),
      new CronDate('2019-08-11'),
    ];
    const expectedThirdDates = [
      new CronDate('2019-05-19'),
      new CronDate('2019-06-16'),
      new CronDate('2019-07-21'),
      new CronDate('2019-08-18'),
    ];
    const expectedFourthDates = [
      new CronDate('2019-05-26'),
      new CronDate('2019-06-23'),
      new CronDate('2019-07-28'),
      new CronDate('2019-08-25'),
    ];
    const expectedFifthDates = [
      new CronDate('2019-06-30'),
      new CronDate('2019-09-29'),
      new CronDate('2019-12-29'),
      new CronDate('2020-03-29'),
    ];

    const allExpectedDates = [
      expectedFirstDates,
      expectedSecondDates,
      expectedThirdDates,
      expectedFourthDates,
      expectedFifthDates,
    ];
    const expressions = ['0 0 0 ? * 0#1', '0 0 0 ? * 0#2', '0 0 0 ? * 0#3', '0 0 0 ? * 0#4', '0 0 0 ? * 0#5'];
    for (const [index, expression] of expressions.entries()) {
      const interval = CronExpressionParser.parse(expression, options);
      const expectedDates = allExpectedDates[index];

      for (const expectedDate of expectedDates) {
        const date = interval.next();
        expect(date.toISOString()).toEqual(expectedDate.toISOString());
      }

      expectedDates
        .slice(0, expectedDates.length - 1)
        .reverse()
        .forEach((expected) => {
          const date = interval.prev();
          expect(date.toISOString()).toEqual(expected.toISOString());
        });
    }
  });

  test('should work for valid second sunday in May', () => {
    const options = {
      currentDate: new CronDate('2023-05-06T00:00:00.000Z'),
      tz: 'UTC',
    };
    const expectedDates = [
      new CronDate('2023-05-14T00:00:00.000Z'),
      new CronDate('2024-05-12T00:00:00.000Z'),
      new CronDate('2025-05-11T00:00:00.000Z'),
      new CronDate('2026-05-10T00:00:00.000Z'),
      new CronDate('2027-05-09T00:00:00.000Z'),
      new CronDate('2028-05-14T00:00:00.000Z'),
    ];

    const interval = CronExpressionParser.parse('0 0 0 ? MAY 0#2', options);
    for (const expectedDate of expectedDates) {
      const next = interval.next();
      expect(next.toISOString()).toEqual(expectedDate.toISOString());
    }
    expectedDates
      .slice(0, expectedDates.length - 1)
      .reverse()
      .forEach((expected) => {
        const next = interval.prev();
        expect(next.toISOString()).toEqual(expected.toISOString());
      });
  });

  test('should work for valid second sunday at noon in May', () => {
    const options = {
      currentDate: new CronDate('2019-05-12T11:59:00.000'),
    };
    const expected = new CronDate('2019-05-12T12:00:00.000');
    const interval = CronExpressionParser.parse('0 0 12 ? MAY 0#2', options);
    const next = interval.next();
    expect(next.toISOString()).toEqual(expected.toISOString());
  });

  test('should work for valid second sunday at noon in May (UTC+3)', () => {
    const options = {
      currentDate: new CronDate('2019-05-12T11:59:00.000', 'Europe/Sofia'),
    };
    const expected = new CronDate('2019-05-12T12:00:00.000', 'Europe/Sofia');
    const interval = CronExpressionParser.parse('0 0 12 ? MAY 0#2', options);
    const next = interval.next();
    expect(next.toISOString()).toEqual(expected.toISOString());
  });

  test('should work with both dayOfMonth and nth occurrence of dayOfWeek', () => {
    const options = {
      currentDate: new CronDate('2019-04-01'),
    };

    const expectedDates = [
      new CronDate('2019-04-16'),
      new CronDate('2019-04-17'),
      new CronDate('2019-04-18'),
      new CronDate('2019-05-15'),
      new CronDate('2019-05-16'),
      new CronDate('2019-05-18'),
    ];

    const interval = CronExpressionParser.parse('0 0 0 16,18 * 3#3', options);
    for (const expectedDate of expectedDates) {
      const next = interval.next();
      expect(next.toISOString()).toEqual(expectedDate.toISOString());
    }
    expectedDates
      .slice(0, expectedDates.length - 1)
      .reverse()
      .forEach((expected) => {
        const next = interval.prev();
        expect(next.toISOString()).toEqual(expected.toISOString());
      });
  });

  test('should correctly determine if a given expression includes a CronDate (#153 and #299)', () => {
    const expression = '* * 1-6 ? * *'; // 1am to 6am every day
    const goodDate = new CronDate('2019-01-01T01:00:00.000');
    const badDateBefore = new CronDate('2019-01-01T00:00:00.000');
    const badDateAfter = new CronDate('2019-01-01T07:00:00.000');
    const interval = CronExpressionParser.parse(expression);
    expect(interval.includesDate(goodDate)).toBe(true);
    expect(interval.includesDate(badDateBefore)).toBe(false);
    expect(interval.includesDate(badDateAfter)).toBe(false);
    expect(() => interval.includesDate(new Date('invalid'))).toThrow();
  });

  test('correctly handle 0 12 1-31 * 1 (#284)', () => {
    // At 12:00 on Monday.
    const options = {
      currentDate: new CronDate('Sun, 30 Oct 2022 14:00:00', 'UTC'),
    };
    const expression = '0 12 1-31 * 1';
    const interval = CronExpressionParser.parse(expression, options);
    const expectedDates = [31, 1, 2, 3, 4, 5, 6, 7];
    for (const expectedDate of expectedDates) {
      expect(interval.next().getUTCDate()).toEqual(expectedDate);
    }
    expect(interval.toString()).toEqual(expression);
  });

  test('toString() gives the expression a predefined name stands for', () => {
    expect(CronExpressionParser.parse('@daily').toString()).toBe('0 0 0 * * *');
  });

  test('toString() gives the expression an empty one stands for', () => {
    expect(CronExpressionParser.parse('').toString()).toBe('0 * * * * *');
  });

  test('fields are accessible', () => {
    const interval = CronExpressionParser.parse('0 1 2 3 * 1-3,5');
    expect(interval).toBeTruthy();
    expect(interval.fields['dummy' as keyof CronFieldCollection]).toBeUndefined();
    expect(interval.fields.second.values).toEqual([0]);
    expect(interval.fields.minute.values).toEqual([1]);
    expect(interval.fields.hour.values).toEqual([2]);
    expect(interval.fields.dayOfMonth.values).toEqual([3]);
    expect(interval.fields.month.values).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(interval.fields.dayOfWeek.values).toEqual([1, 2, 3, 5]);
  });

  test('day-of-week step does not add Sunday when the step never reaches 7', () => {
    const dow = (expr: string) => CronExpressionParser.parse(expr).fields.dayOfWeek.values;
    expect(dow('0 0 * * 2/2')).toEqual([2, 4, 6]);
    expect(dow('0 0 * * 2-7/2')).toEqual([2, 4, 6]);
    expect(dow('0 0 * * 4/2')).toEqual([4, 6]);
    expect(dow('0 0 * * 1/2')).toEqual([0, 1, 3, 5, 7]);
    expect(dow('0 0 * * 6/1')).toEqual([0, 6, 7]);
    expect(dow('0 0 * * 0/2')).toEqual([0, 2, 4, 6]);
  });

  describe('Leap Year', () => {
    test('handle leap year with starting date 0 0 29 2 *', () => {
      const options = {
        currentDate: new Date(2020, 0, 1),
      };
      const interval = CronExpressionParser.parse('0 0 29 2 *', options);
      for (let i = 0; i < 20; ++i) {
        expect(interval.next().getDate()).toEqual(29);
      }
    });
    test('handle leap year without starting date 0 0 29 2 *', () => {
      const interval = CronExpressionParser.parse('0 0 29 2 *');
      for (let i = 0; i < 20; ++i) {
        expect(interval.next().getDate()).toEqual(29);
      }
    });
    test('handle leap year when day of month is set to 31', () => {
      const interval = CronExpressionParser.parse('* * 31 * *');
      for (let i = 0; i < 20; ++i) {
        expect(interval.next().getDate()).not.toBeNull();
      }
    });
  });

  describe('the Unix epoch as a date option', () => {
    const DAY = 24 * 60 * 60 * 1000;

    test('currentDate: 0 starts from the epoch instead of the system time', () => {
      const interval = CronExpressionParser.parse('0 0 * * *', { currentDate: 0, tz: 'UTC' });

      expect(interval.next().toISOString()).toBe('1970-01-01T00:00:00.000Z');
    });

    test('startDate: 0 is applied as the lower bound', () => {
      const interval = CronExpressionParser.parse('0 0 * * *', { startDate: 0, currentDate: -2 * DAY, tz: 'UTC' });

      expect(interval.next().toISOString()).toBe('1970-01-01T00:00:00.000Z');
    });

    test('startDate: 0 is used as currentDate when none is given', () => {
      const interval = CronExpressionParser.parse('0 0 * * *', { startDate: 0, tz: 'UTC' });

      expect(interval.next().toISOString()).toBe('1970-01-01T00:00:00.000Z');
    });

    test('endDate: 0 is applied as the upper bound', () => {
      const interval = CronExpressionParser.parse('0 0 * * *', { endDate: 0, currentDate: DAY, tz: 'UTC' });

      expect(() => interval.next()).toThrow(TIME_SPAN_OUT_OF_BOUNDS_ERROR_MESSAGE);
    });
  });

  test('throws on an invalid timezone when no date is given', () => {
    expect(() => CronExpressionParser.parse('0 0 * * *', { tz: 'Europe/Londn' })).toThrow(
      'CronDate: invalid timezone: Europe/Londn',
    );
  });

  describe('prev date', () => {
    test('prev should match correctly (issue #98) when milliseconds are greater than 0', () => {
      const options = {
        currentDate: new Date('2017-06-13T18:21:25.002Z'),
      };

      const interval = CronExpressionParser.parse('*/5 * * * * *', options);
      const prev = interval.prev();
      expect(prev.getSeconds()).toEqual(25);
    });

    test('prev should match correctly (issue #98) when milliseconds are equal to 0', () => {
      const interval = CronExpressionParser.parse('59 59 23 * * *', {
        currentDate: new Date('2012-12-26 14:38:53'),
      });

      for (const date of [25, 24, 23, 22]) {
        const prev = interval.prev();
        expect(prev.getFullYear()).toEqual(2012);
        expect(prev.getMonth()).toEqual(11);
        expect(prev.getDate()).toEqual(date);
        expect(prev.getHours()).toEqual(23);
        expect(prev.getMinutes()).toEqual(59);
        expect(prev.getSeconds()).toEqual(59);
      }
    });
  });

  describe('timezones and DST tests', () => {
    test('It works on DST start', () => {
      const options: CronExpressionOptions = {
        currentDate: '2016-03-27 02:00:01',
        endDate: undefined,
        tz: 'Europe/Athens',
      };

      let interval: CronExpression;
      let next: CronDate;

      interval = CronExpressionParser.parse('0 * * * *', options);
      expect(interval).toBeTruthy();

      next = interval.next();
      expect(next.getMinutes()).toEqual(0); // 0 Minutes
      expect(next.getHours()).toEqual(4); // Due to DST start in Athens, 3 is skipped
      expect(next.getDate()).toEqual(27); // on the 27th

      next = interval.next();
      expect(next.getMinutes()).toEqual(0); // 0 Minutes
      expect(next.getHours()).toEqual(5); // 5 AM
      expect(next.getDate()).toEqual(27); // on the 27th

      interval = CronExpressionParser.parse('30 2 * * *', options);
      expect(interval).toBeTruthy();

      next = interval.next();
      expect(next.getMinutes()).toEqual(30); // 30 Minutes
      expect(next.getHours()).toEqual(2); // 2 AM
      expect(next.getDate()).toEqual(27); // on the 27th

      next = interval.next();
      expect(next.getMinutes()).toEqual(30); // 30 Minutes
      expect(next.getHours()).toEqual(2); // 2 AM
      expect(next.getDate()).toEqual(28); // on the 28th

      interval = CronExpressionParser.parse('0 3 * * *', options);
      expect(interval).toBeTruthy();

      next = interval.next();
      expect(next.getMinutes()).toEqual(0); // 0 Minutes
      expect(next.getHours()).toEqual(4); // Due to DST start in Athens, 3 is skipped
      expect(next.getDate()).toEqual(27); // on the 27th

      next = interval.next();
      expect(next.getMinutes()).toEqual(0); // 0 Minutes
      expect(next.getHours()).toEqual(3); // 3 on the 28th
      expect(next.getDate()).toEqual(28); // on the 28th

      interval = CronExpressionParser.parse('*/20 3 * * *', options);
      expect(interval).toBeTruthy();

      next = interval.next();
      expect(next.getMinutes()).toEqual(0); // 0 Minutes
      expect(next.getHours()).toEqual(4); // Due to DST start in Athens, 3 is skipped
      expect(next.getDate()).toEqual(27); // on the 27th

      next = interval.next();
      expect(next.getMinutes()).toEqual(20); // 20 Minutes
      expect(next.getHours()).toEqual(4); // Due to DST start in Athens, 3 is skipped
      expect(next.getDate()).toEqual(27); // on the 27th

      next = interval.next();
      expect(next.getMinutes()).toEqual(40); // 20 Minutes
      expect(next.getHours()).toEqual(4); // Due to DST start in Athens, 3 is skipped
      expect(next.getDate()).toEqual(27); // on the 27th

      next = interval.next();
      expect(next.getMinutes()).toEqual(0); // 0 Minutes
      expect(next.getHours()).toEqual(3); // 3 AM
      expect(next.getDate()).toEqual(28); // on the 28th

      options.currentDate = '2016-03-27 00:00:01';

      interval = CronExpressionParser.parse('0 * 27 * *', options);
      expect(interval).toBeTruthy();

      next = interval.next();
      expect(next.getMinutes()).toEqual(0); // 0 Minutes
      expect(next.getHours()).toEqual(1); // 1 AM
      expect(next.getDate()).toEqual(27); // on the 27th

      next = interval.next();
      expect(next.getMinutes()).toEqual(0); // 0 Minutes
      expect(next.getHours()).toEqual(2); // 2 AM
      expect(next.getDate()).toEqual(27); // on the 27th

      next = interval.next();
      expect(next.getMinutes()).toEqual(0); // 0 Minutes
      expect(next.getHours()).toEqual(4); // 4 AM
      expect(next.getDate()).toEqual(27); // on the 27th

      next = interval.next();
      expect(next.getMinutes()).toEqual(0); // 0 Minutes
      expect(next.getHours()).toEqual(5); // 5 AM
      expect(next.getDate()).toEqual(27); // on the 27th

      options.currentDate = '2016-03-27 00:00:01';
      options.endDate = '2016-03-27 03:00:01';

      interval = CronExpressionParser.parse('0 * * * *', options);
      expect(interval).toBeTruthy();

      next = interval.next();
      expect(next.getMinutes()).toEqual(0); // 0 Minutes
      expect(next.getHours()).toEqual(1); // 1 AM
      expect(next.getDate()).toEqual(27); // on the 27th

      next = interval.next();
      expect(next.getMinutes()).toEqual(0); // 0 Minutes
      expect(next.getHours()).toEqual(2); // 2 AM
      expect(next.getDate()).toEqual(27); // on the 27th

      next = interval.next();
      expect(next.getMinutes()).toEqual(0); // 0 Minutes
      expect(next.getHours()).toEqual(4); // 4 AM
      expect(next.getDate()).toEqual(27); // on the 27th

      expect(() => interval.next()).toThrow(TIME_SPAN_OUT_OF_BOUNDS_ERROR_MESSAGE);
    });

    test('It works on DST end 2016-10-30 02:00:01 - 0 * * * *', () => {
      const options: CronExpressionOptions = {
        currentDate: '2016-10-30 02:00:01',
        endDate: undefined,
        tz: 'Europe/Athens',
      };

      const interval: CronExpression = CronExpressionParser.parse('0 * * * *', options);
      let next: CronDate;
      expect(interval).toBeTruthy();

      next = interval.next();
      expect(next.getHours()).toEqual(3);
      expect(next.getDate()).toEqual(30);

      next = interval.next();
      expect(next.getHours()).toEqual(3); // Due to DST end in Athens (4-->3)
      expect(next.getDate()).toEqual(30);

      next = interval.next();
      expect(next.getHours()).toEqual(4);
      expect(next.getDate()).toEqual(30);
    });

    test('works on DST end 2016-10-30 02:00:01 - 0 3 * * *', () => {
      const options: CronExpressionOptions = {
        currentDate: '2016-10-30 02:00:01',
        endDate: undefined,
        tz: 'Europe/Athens',
      };

      const interval: CronExpression = CronExpressionParser.parse('0 3 * * *', options);
      let next: CronDate;

      expect(interval).toBeTruthy();

      next = interval.next();
      expect(next.getHours()).toEqual(3);
      expect(next.getDate()).toEqual(30);

      next = interval.next();
      expect(next.getHours()).toEqual(3);
      expect(next.getDate()).toEqual(31);
    });

    test('works on DST end 2016-10-30 02:00:01 - */20 3 * * *', () => {
      const options: CronExpressionOptions = {
        currentDate: '2016-10-30 02:00:01',
        endDate: undefined,
        tz: 'Europe/Athens',
      };

      const interval: CronExpression = CronExpressionParser.parse('*/20 3 * * *', options);
      let next: CronDate;

      expect(interval).toBeTruthy();

      next = interval.next();
      expect(next.getMinutes()).toEqual(0);
      expect(next.getHours()).toEqual(3);
      expect(next.getDate()).toEqual(30);

      next = interval.next();
      expect(next.getMinutes()).toEqual(20);
      expect(next.getHours()).toEqual(3);
      expect(next.getDate()).toEqual(30);

      next = interval.next();
      expect(next.getMinutes()).toEqual(40);
      expect(next.getHours()).toEqual(3);
      expect(next.getDate()).toEqual(30);

      next = interval.next();
      expect(next.getMinutes()).toEqual(0);
      expect(next.getHours()).toEqual(3);
      expect(next.getDate()).toEqual(31);
    });

    test.each([
      ['Europe/Berlin', '0 10 2 * * *', '2025-10-26T02:05:00+01:00', '2025-10-26T00:10:00.000Z'],
      ['Australia/Lord_Howe', '0 45 1 * * *', '2025-04-06T01:35:00+10:30', '2025-04-05T14:45:00.000Z'],
      ['Antarctica/Troll', '0 30 2 * * *', '2025-10-26T02:05:00Z', '2025-10-26T00:30:00.000Z'],
      ['Antarctica/Troll', '0 30 1 * * *', '2025-10-26T01:05:00Z', '2025-10-25T23:30:00.000Z'],
      ['Europe/Berlin', '59 59 2 * * *', '2025-10-26T02:00:00+01:00', '2025-10-26T00:59:59.000Z'],
      ['Europe/Berlin', '59 59 1 * * *', '2025-10-26T02:05:00+01:00', '2025-10-25T23:59:59.000Z'],
      ['America/Havana', '0 10 0 * * *', '2025-11-02T05:05:00Z', '2025-11-02T04:10:00.000Z'],
      ['Atlantic/Azores', '0 10 0 * * *', '2025-10-26T01:05:00Z', '2025-10-26T00:10:00.000Z'],
    ])(
      'prev() searches the entire earlier copy when starting inside repeated time - %s, %s, %s',
      (tz, expression, currentDate, expected) => {
        const interval = CronExpressionParser.parse(expression, { tz, currentDate });

        expect(interval.prev().toISOString()).toEqual(expected);
        expect(interval.includesDate(new Date(expected))).toBeTruthy();
        expect(interval.prev().getTime()).toBeLessThan(new Date(expected).getTime());
      },
    );

    test('prev() rechecks startDate after skipping the later copy of repeated time', () => {
      const interval = CronExpressionParser.parse('59 59 2 * * *', {
        tz: 'Europe/Berlin',
        currentDate: '2025-10-26T02:05:00+01:00',
        startDate: '2025-10-26T01:00:00Z',
      });

      expect(() => interval.prev()).toThrow('Out of the time span range');
    });

    test('prev() does not return the later copy when startDate excludes the earlier one', () => {
      const interval = CronExpressionParser.parse('0 30 2 * * *', {
        tz: 'Europe/Berlin',
        currentDate: '2025-10-26T03:00:00+01:00',
        startDate: '2025-10-26T01:00:00Z',
      });

      expect(() => interval.prev()).toThrow('Out of the time span range');
    });

    test('prev() skips the later copy for a zoned currentDate without a tz option', () => {
      const interval = CronExpressionParser.parse('0 30 1 * * *', {
        currentDate: new CronDate('2025-10-26T02:00:00Z', 'Europe/London'),
      });

      expect(interval.prev().toISOString()).toEqual('2025-10-26T00:30:00.000Z');
    });

    test.each([
      [
        'Europe/Berlin',
        '0 0,30 * * * *',
        '2025-10-26T02:05:00+01:00',
        '2025-10-26T01:00:00.000Z',
        '2025-10-26T00:30:00.000Z',
      ],
      [
        'Australia/Lord_Howe',
        '0 0,30 * * * *',
        '2025-04-06T01:35:00+10:30',
        '2025-04-05T15:00:00.000Z',
        '2025-04-05T14:30:00.000Z',
      ],
      [
        'Antarctica/Troll',
        '0 0,30 * * * *',
        '2025-10-26T01:05:00Z',
        '2025-10-26T01:00:00.000Z',
        '2025-10-26T00:30:00.000Z',
      ],
      [
        'Australia/Lord_Howe',
        '0 45 * * * *',
        '2025-04-05T16:00:00Z',
        '2025-04-05T15:15:00.000Z',
        '2025-04-05T14:45:00.000Z',
      ],
      [
        'Australia/Lord_Howe',
        '0 20,59 * * * *',
        '2025-04-05T15:29:30Z',
        '2025-04-05T15:29:00.000Z',
        '2025-04-05T14:59:00.000Z',
      ],
    ])(
      'prev() preserves repeated times with a wildcard hour - %s, %s',
      (tz, expression, currentDate, first, second) => {
        const interval = CronExpressionParser.parse(expression, { tz, currentDate });

        expect(interval.prev().toISOString()).toEqual(first);
        expect(interval.prev().toISOString()).toEqual(second);
      },
    );

    test.each([
      ['America/Havana', '2025-11-02T12:00:00Z', '2025-11-02T04:10:00.000Z', '2025-11-01T04:10:00.000Z'],
      ['Atlantic/Azores', '2025-10-26T12:00:00Z', '2025-10-26T00:10:00.000Z', '2025-10-25T00:10:00.000Z'],
    ])('prev() returns a repeated midnight once - %s', (tz, currentDate, first, second) => {
      const interval = CronExpressionParser.parse('0 10 0 * * *', { tz, currentDate });

      expect(interval.prev().toISOString()).toEqual(first);
      expect(interval.prev().toISOString()).toEqual(second);
    });

    test.each([
      ['Africa/Cairo', '2023-04-27T22:05:00Z', '2023-04-26T22:10:00.000Z'],
      ['America/Havana', '2025-03-09T05:05:00Z', '2025-03-08T05:10:00.000Z'],
    ])('prev() crosses a day that starts with a spring-forward gap - %s', (tz, currentDate, expected) => {
      const interval = CronExpressionParser.parse('0 10 0 * * *', { tz, currentDate });

      expect(interval.prev().toISOString()).toEqual(expected);
    });

    test('prev() steps back by a 30 minute fall-back - Australia/Lord_Howe', () => {
      const interval = CronExpressionParser.parse('0 45 1 * * *', {
        currentDate: '2025-04-06T02:00:00+10:30',
        tz: 'Australia/Lord_Howe',
      });

      expect(interval.prev().toISOString()).toEqual('2025-04-05T14:45:00.000Z');
      expect(interval.prev().toISOString()).toEqual('2025-04-04T14:45:00.000Z');
    });

    test('prev() returns times repeated by a 2 hour fall-back once - Antarctica/Troll', () => {
      const interval = CronExpressionParser.parse('0 30 1,2 * * *', {
        currentDate: '2025-10-26T06:00:00Z',
        tz: 'Antarctica/Troll',
      });

      expect(interval.prev().toISOString()).toEqual('2025-10-26T00:30:00.000Z');
      expect(interval.prev().toISOString()).toEqual('2025-10-25T23:30:00.000Z');
      expect(interval.prev().toISOString()).toEqual('2025-10-25T00:30:00.000Z');
    });

    test.each([
      ['America/Toronto', '0 10 1 * * *', '2020-11-01T06:05:00Z', '2020-11-02T06:10:00.000Z'],
      ['Europe/Berlin', '0 30 2 * * *', '2025-10-26T01:05:00Z', '2025-10-27T01:30:00.000Z'],
      ['America/Havana', '0 10 0 * * *', '2025-11-02T05:00:00Z', '2025-11-03T05:10:00.000Z'],
      ['Australia/Lord_Howe', '0 45 1 * * *', '2025-04-05T15:00:00Z', '2025-04-06T15:15:00.000Z'],
      ['Antarctica/Troll', '0 30 2 * * *', '2025-10-26T02:05:00Z', '2025-10-27T02:30:00.000Z'],
    ])(
      'next() skips the later copy of repeated time when starting inside it - %s, %s, %s',
      (tz, expression, currentDate, expected) => {
        const interval = CronExpressionParser.parse(expression, { tz, currentDate });

        expect(interval.next().toISOString()).toEqual(expected);
        expect(interval.includesDate(new Date(expected))).toBeTruthy();
      },
    );

    test.each(['2020-11-01T05:55:00.000Z', '2020-11-01T06:00:00.000Z'])(
      'next() skips the repeated hour when the search starts inside it (#273) - %s',
      (currentDate) => {
        const limited = CronExpressionParser.parse('* 10 1 * * 0', {
          currentDate,
          endDate: '2020-11-01T06:30:00.000Z',
          tz: 'America/Toronto',
        });
        expect(() => limited.next()).toThrow(TIME_SPAN_OUT_OF_BOUNDS_ERROR_MESSAGE);

        const interval = CronExpressionParser.parse('0 10 1 * * *', {
          currentDate,
          tz: 'America/Toronto',
        });
        expect(interval.next().toISOString()).toEqual('2020-11-02T06:10:00.000Z');
      },
    );

    test('works on DST end 2016-10-30 00:00:01 - 0 * 30 * *', () => {
      const options: CronExpressionOptions = {
        currentDate: '2016-10-30 00:00:01',
        endDate: undefined,
        tz: 'Europe/Athens',
      };

      const interval: CronExpression = CronExpressionParser.parse('0 * 30 * *', options);
      let next: CronDate;

      expect(interval).toBeTruthy();

      next = interval.next();
      expect(next.getHours()).toEqual(1); // 1 AM
      expect(next.getDate()).toEqual(30); // on the 30th

      next = interval.next();
      expect(next.getHours()).toEqual(2); // 2 AM
      expect(next.getDate()).toEqual(30); // on the 30th

      next = interval.next();
      expect(next.getHours()).toEqual(3); // 3 AM
      expect(next.getDate()).toEqual(30); // on the 30th

      next = interval.next();
      expect(next.getHours()).toEqual(3); // 3 AM (DST end)
      expect(next.getDate()).toEqual(30); // on the 30th

      next = interval.next();
      expect(next.getHours()).toEqual(4); // 4 AM
      expect(next.getDate()).toEqual(30); // on the 30th
    });

    test('works on DST end 2016-10-30 00:00:01 - 0 * * * *  DST offset via ISO 8601 format', () => {
      // specify the DST offset via ISO 8601 format, as 3am is repeated
      const options: CronExpressionOptions = {
        currentDate: '2016-10-30 00:00:01',
        endDate: '2016-10-30T03:00:01+03',
        tz: 'Europe/Athens',
      };

      let interval: CronExpression = CronExpressionParser.parse('0 * * * *', options);
      let next: CronDate;
      expect(interval).toBeTruthy();

      next = interval.next();
      expect(next.getHours()).toEqual(1); // 1 AM
      expect(next.getDate()).toEqual(30); // on the 30th

      next = interval.next();
      expect(next.getHours()).toEqual(2); // 2 AM
      expect(next.getDate()).toEqual(30); // on the 30th

      next = interval.next();
      expect(next.getHours()).toEqual(3); // 3 AM
      expect(next.getDate()).toEqual(30); // on the 30th

      expect(() => interval.next()).toThrow(TIME_SPAN_OUT_OF_BOUNDS_ERROR_MESSAGE);

      options.endDate = '2016-10-30 04:00:01';

      interval = CronExpressionParser.parse('0 * * * *', options);
      expect(interval).toBeTruthy();

      next = interval.next();
      expect(next.getHours()).toEqual(1); // 1 AM
      expect(next.getDate()).toEqual(30); // on the 30th

      next = interval.next();
      expect(next.getHours()).toEqual(2); // 2 AM
      expect(next.getDate()).toEqual(30); // on the 30th

      next = interval.next();
      expect(next.getHours()).toEqual(3); // 3 AM
      expect(next.getDate()).toEqual(30); // on the 30th

      next = interval.next();
      expect(next.getHours()).toEqual(3); // 3 AM (DST end)
      expect(next.getDate()).toEqual(30); // on the 30th

      next = interval.next();
      expect(next.getHours()).toEqual(4); // 4 AM
      expect(next.getDate()).toEqual(30); // on the 30th

      expect(() => interval.next()).toThrow(TIME_SPAN_OUT_OF_BOUNDS_ERROR_MESSAGE);

      options.currentDate = new Date('Sun Oct 29 2016 01:00:00 GMT+0200');
      options.endDate = undefined;
      // options.tz = undefined;

      interval = CronExpressionParser.parse('0 12 * * *', options);
      expect(interval).toBeTruthy();

      next = interval.next();
      expect(next.getHours()).toEqual(12); // 12 PM
      expect(next.getDate()).toEqual(29); // on the 29th

      next = interval.next();
      expect(next.getHours()).toEqual(12); // 12 PM
      expect(next.getDate()).toEqual(30); // on the 30th

      next = interval.next();
      expect(next.getHours()).toEqual(12); // 12 PM
      expect(next.getDate()).toEqual(31); // on the 31st

      options.currentDate = new Date('Sun Oct 29 2016 02:59:00 GMT+0200');

      interval = CronExpressionParser.parse('0 12 * * *', options);
      // t.ok(interval, 'Interval parsed');
      expect(interval).toBeTruthy();

      next = interval.next();
      expect(next.getHours()).toEqual(12); // 12 PM
      expect(next.getDate()).toEqual(29); // on the 29th

      next = interval.next();
      expect(next.getHours()).toEqual(12); // 12 PM
      expect(next.getDate()).toEqual(30); // on the 30th

      next = interval.next();
      expect(next.getHours()).toEqual(12); // 12 PM
      expect(next.getDate()).toEqual(31); // on the 31st

      options.currentDate = new Date('Sun Oct 29 2016 02:59:59 GMT+0200');

      interval = CronExpressionParser.parse('0 12 * * *', options);
      expect(interval).toBeTruthy();

      next = interval.next();
      expect(next.getHours()).toEqual(12); // 12 PM
      expect(next.getDate()).toEqual(29); // on the 29th

      next = interval.next();
      expect(next.getHours()).toEqual(12); // 12 PM
      expect(next.getDate()).toEqual(30); // on the 30th

      next = interval.next();
      expect(next.getHours()).toEqual(12); // 12 PM
      expect(next.getDate()).toEqual(31); // on the 31st

      options.currentDate = new Date('Sun Oct 30 2016 01:00:00 GMT+0200');

      interval = CronExpressionParser.parse('0 12 * * *', options);
      expect(interval).toBeTruthy();

      next = interval.next();
      expect(next.getHours()).toEqual(12); // 12 PM
      expect(next.getDate()).toEqual(30); // on the 30th

      next = interval.next();
      expect(next.getHours()).toEqual(12); // 12 PM
      expect(next.getDate()).toEqual(31); // on the 31st

      options.currentDate = new Date('Sun Oct 30 2016 01:59:00 GMT+0200');

      interval = CronExpressionParser.parse('0 12 * * *', options);
      expect(interval).toBeTruthy();

      next = interval.next();
      expect(next.getHours()).toEqual(12); // 12 PM
      expect(next.getDate()).toEqual(30); // on the 30th

      next = interval.next();
      expect(next.getHours()).toEqual(12); // 12 PM
      expect(next.getDate()).toEqual(31); // on the 31st

      options.currentDate = new Date('Sun Oct 30 2016 01:59:59 GMT+0200');

      interval = CronExpressionParser.parse('0 12 * * *', options);
      expect(interval).toBeTruthy();

      next = interval.next();
      expect(next.getHours()).toEqual(12); // 12 PM
      expect(next.getDate()).toEqual(30); // on the 30th

      next = interval.next();
      expect(next.getHours()).toEqual(12); // 12 PM
      expect(next.getDate()).toEqual(31); // on the 31st

      options.currentDate = new Date('Sun Oct 30 2016 02:59:00 GMT+0200');

      interval = CronExpressionParser.parse('0 12 * * *', options);
      expect(interval).toBeTruthy();

      next = interval.next();
      expect(next.getHours()).toEqual(12); // 12 PM
      expect(next.getDate()).toEqual(30); // on the 30th

      next = interval.next();
      expect(next.getHours()).toEqual(12); // 12 PM
      expect(next.getDate()).toEqual(31); // on the 31st
    });

    test('it will work with #131 issue case', () => {
      const options: CronExpressionOptions = {
        tz: 'America/Sao_Paulo',
        currentDate: new Date('Sun Oct 30 2018 02:59:00 GMT+0200'),
        endDate: undefined,
      };

      const interval = CronExpressionParser.parse('0 9 1 1 *', options);
      let next = interval.next();
      expect(next.getFullYear()).toEqual(2019);
      expect(next.getDate()).toEqual(1);
      expect(next.getMonth()).toEqual(0);

      next = interval.prev();
      expect(next.getFullYear()).toEqual(2018);
      expect(next.getDate()).toEqual(1);
      expect(next.getMonth()).toEqual(0);

      next = interval.prev();
      expect(next.getFullYear()).toEqual(2017);
      expect(next.getDate()).toEqual(1);
      expect(next.getMonth()).toEqual(0);
    });

    test('works with #137 issue case', () => {
      const options: CronExpressionOptions = {
        tz: 'America/New_York',
        currentDate: new Date('10/28/2018'),
        endDate: undefined,
      };

      const interval = CronExpressionParser.parse('0 12 * * 3', options);
      const date = interval.next();
      expect(date.getFullYear()).toEqual(2018);
      expect(date.getDate()).toEqual(31);
      expect(date.getMonth()).toEqual(9);
    });

    test('handles DST transition day with hour jump using step-by-step method', () => {
      const options: CronExpressionOptions = {
        tz: 'Europe/Athens',
        currentDate: '2016-03-27 01:30:00',
        endDate: undefined,
      };

      const interval = CronExpressionParser.parse('0 4,5 * * *', options);

      const next = interval.next();
      expect(next).toBeInstanceOf(CronDate);
      expect([4, 5]).toContain(next.getHours());
      expect(next.getMinutes()).toEqual(0);
    });

    test('handles DST transition day with reverse hour jump using step-by-step method', () => {
      const options: CronExpressionOptions = {
        tz: 'Europe/Athens',
        currentDate: '2016-10-30 05:00:00',
        endDate: undefined,
      };

      const interval = CronExpressionParser.parse('0 2,3 * * *', options);

      const prev = interval.prev();
      expect(prev).toBeInstanceOf(CronDate);
      expect([2, 3]).toContain(prev.getHours());
      expect(prev.getMinutes()).toEqual(0);
    });

    test('does not overshoot target hour on spring-forward DST day (forward)', () => {
      const options: CronExpressionOptions = {
        tz: 'America/Chicago',
        currentDate: new Date('2026-03-08T05:45:00.000Z'), // 11:45 PM CST Sat Mar 7
      };

      const interval = CronExpressionParser.parse('0 8 * * 0', options);
      const next = interval.next();

      expect(next).toBeInstanceOf(CronDate);
      expect(next.toISOString()).toEqual('2026-03-08T13:00:00.000Z'); // 8am CDT Sun Mar 8
    });

    test('does not overshoot target hour on spring-forward DST day (reverse)', () => {
      const options: CronExpressionOptions = {
        tz: 'America/Chicago',
        currentDate: new Date('2026-03-08T23:00:00.000Z'), // 6pm CDT Sun Mar 8
      };

      const interval = CronExpressionParser.parse('0 8 * * 0', options);
      const prev = interval.prev();

      expect(prev).toBeInstanceOf(CronDate);
      expect(prev.toISOString()).toEqual('2026-03-08T13:00:00.000Z'); // 8am CDT Sun Mar 8
    });

    // Antarctica/Troll advances two hours on 2026-03-29, 00:00 -> 03:00, so
    // both 01:00 and 02:00 are skipped. A schedule inside that window used to
    // be dropped for the day rather than moved to the far side of the gap.
    describe('transitions wider than one hour', () => {
      test('compensates a schedule inside a two-hour gap instead of skipping the day', () => {
        const options: CronExpressionOptions = {
          currentDate: new Date('2026-03-27T12:00:00.000Z'),
          tz: 'Antarctica/Troll',
        };

        const interval = CronExpressionParser.parse('30 1 * * *', options);

        expect(interval.next().toISOString()).toEqual('2026-03-28T01:30:00.000Z'); // 01:30 at UTC+00

        // Troll goes 01:00 -> 03:00 on the 29th, so 01:30 does not exist.
        expect(interval.next().toISOString()).toEqual('2026-03-29T01:30:00.000Z'); // 03:30 local

        expect(interval.next().toISOString()).toEqual('2026-03-29T23:30:00.000Z'); // 01:30 at UTC+02
      });

      test('compensates the second skipped hour of a two-hour gap', () => {
        const options: CronExpressionOptions = {
          currentDate: new Date('2026-03-28T12:00:00.000Z'),
          tz: 'Antarctica/Troll',
        };

        // 02:00 is the second of the two hours the transition removes.
        const interval = CronExpressionParser.parse('30 2 * * *', options);

        expect(interval.next().toISOString()).toEqual('2026-03-29T01:30:00.000Z'); // 03:30 local
        expect(interval.next().toISOString()).toEqual('2026-03-30T00:30:00.000Z'); // 02:30 local
      });

      test('does not repeat the compensated occurrence on later hours', () => {
        const options: CronExpressionOptions = {
          currentDate: new Date('2026-03-28T12:00:00.000Z'),
          tz: 'Antarctica/Troll',
        };

        const interval = CronExpressionParser.parse('30 1 * * *', options);

        // Matching has to stop once the search leaves the window.
        expect(interval.take(3).map((date) => date.toISOString())).toEqual([
          '2026-03-29T01:30:00.000Z', // 03:30 local, compensated
          '2026-03-29T23:30:00.000Z', // 01:30 local on the 30th
          '2026-03-30T23:30:00.000Z', // 01:30 local on the 31st
        ]);
      });

      test('does not repeat the compensated occurrence when the minute rolls the hour', () => {
        // The window is left by a minute step rather than an hour step.
        const options: CronExpressionOptions = {
          currentDate: new Date('2026-03-07T12:00:00.000Z'),
          tz: 'America/New_York',
        };

        const interval = CronExpressionParser.parse('30 59 2 * * *', options);

        expect(interval.take(3).map((date) => date.toISOString())).toEqual([
          '2026-03-08T07:59:30.000Z', // 03:59:30 EDT, compensated
          '2026-03-09T06:59:30.000Z', // 02:59:30 EDT
          '2026-03-10T06:59:30.000Z',
        ]);
      });

      test('leaves a sub-hour transition alone', () => {
        // Lord Howe moves by 30 minutes, removing no whole wall-clock hour.
        const options: CronExpressionOptions = {
          currentDate: new Date('2026-10-03T05:00:00.000Z'),
          tz: 'Australia/Lord_Howe',
        };

        const interval = CronExpressionParser.parse('30 2 * * *', options);

        expect(interval.next().toISOString()).toEqual('2026-10-03T15:30:00.000Z');
        expect(interval.next().toISOString()).toEqual('2026-10-04T15:30:00.000Z');
      });

      test('keeps every occurrence when a sub-hour transition is crossed by an hour step', () => {
        // Same 30-minute shift, reached hour by hour rather than by a day jump.
        const options: CronExpressionOptions = {
          currentDate: new Date('2026-10-03T12:00:00.000Z'),
          tz: 'Australia/Lord_Howe',
        };

        const interval = CronExpressionParser.parse('30 1,2 * * *', options);

        // The second value pins master's behaviour, not the correct answer:
        // 02:30 exists on the transition day and is what was asked for, but the
        // hour step from 01:30 crosses the shift and lands past it. Known
        // limitation, unrelated to the gap logic this block covers.
        expect(interval.take(3).map((date) => date.toISOString())).toEqual([
          '2026-10-03T15:00:00.000Z', // 01:30 at UTC+10:30
          '2026-10-03T16:30:00.000Z', // 03:30, where 02:30 was scheduled
          '2026-10-04T14:30:00.000Z', // 01:30 on the 5th
        ]);
      });

      test('does not compensate when stepping backward over a fall-back', () => {
        // Santiago falls back on 5 April, and stepping back over it raises the
        // UTC offset just as a spring-forward does.
        const options: CronExpressionOptions = {
          currentDate: new Date('2026-04-05T12:00:00.000Z'),
          tz: 'America/Santiago',
        };

        const interval = CronExpressionParser.parse('30 22 * * *', options);

        expect(interval.prev().toISOString()).toEqual('2026-04-05T01:30:00.000Z'); // 22:30 on the 4th
      });

      test('compensates a gap that ends after midnight', () => {
        // Nuuk transitions at 01:00 UTC, which on UTC-2 skips 23:00 local and
        // lands on 00:00 the next day.
        const options: CronExpressionOptions = {
          currentDate: new Date('2024-03-30T00:00:00.000Z'),
          tz: 'America/Nuuk',
        };

        const interval = CronExpressionParser.parse('0 22,23 * * *', options);

        expect(interval.take(5).map((date) => date.toISOString())).toEqual([
          '2024-03-30T00:00:00.000Z', // 22:00 on the 29th
          '2024-03-30T01:00:00.000Z', // 23:00 on the 29th
          '2024-03-31T00:00:00.000Z', // 22:00 on the 30th
          '2024-03-31T01:00:00.000Z', // 00:00 on the 31st, for the skipped 23:00
          '2024-03-31T23:00:00.000Z', // 22:00 on the 31st
        ]);
      });

      test('compensates a skipped midnight hour', () => {
        // Chile transitions at 24:00, so 00:00 is the hour that disappears.
        const options: CronExpressionOptions = {
          currentDate: new Date('2026-09-05T02:00:00.000Z'),
          tz: 'America/Santiago',
        };

        const interval = CronExpressionParser.parse('0 23,0 * * *', options);

        expect(interval.take(4).map((date) => date.toISOString())).toEqual([
          '2026-09-05T03:00:00.000Z', // 23:00 on the 4th
          '2026-09-05T04:00:00.000Z', // 00:00 on the 5th
          '2026-09-06T03:00:00.000Z', // 23:00 on the 5th
          '2026-09-06T04:00:00.000Z', // 01:00 on the 6th, for the skipped 00:00
        ]);
      });

      test('compensates a skipped midnight hour that is the only scheduled hour', () => {
        const options: CronExpressionOptions = {
          currentDate: new Date('2026-09-05T12:00:00.000Z'),
          tz: 'America/Santiago',
        };

        const interval = CronExpressionParser.parse('30 0 * * *', options);

        expect(interval.take(3).map((date) => date.toISOString())).toEqual([
          '2026-09-06T04:30:00.000Z', // 01:30 on the 6th, for the skipped 00:30
          '2026-09-07T03:30:00.000Z', // 00:30 on the 7th
          '2026-09-08T03:30:00.000Z',
        ]);
      });

      test('runs the day after a skipped midnight hour once when that day was not scheduled', () => {
        // The 6th, the day midnight disappears, is a Sunday and not scheduled, so the Monday after it runs at 00:30 only.
        const options: CronExpressionOptions = {
          currentDate: new Date('2026-09-04T12:00:00.000Z'),
          tz: 'America/Santiago',
        };

        const weekly = CronExpressionParser.parse('30 0 * * 1', options);

        expect(weekly.take(3).map((date) => date.toISOString())).toEqual([
          '2026-09-07T03:30:00.000Z', // 00:30 on the 7th
          '2026-09-14T03:30:00.000Z',
          '2026-09-21T03:30:00.000Z',
        ]);

        const monthly = CronExpressionParser.parse('30 0 8 9,10 *', options);

        expect(monthly.take(2).map((date) => date.toISOString())).toEqual([
          '2026-09-08T03:30:00.000Z', // 00:30 on the 8th
          '2026-10-08T03:30:00.000Z',
        ]);
      });

      test('compensates a skipped midnight hour on the first day of a month', () => {
        // Paraguay moved from 00:00 to 01:00 on 1 October 2023, found by stepping to the month.
        const options: CronExpressionOptions = {
          currentDate: new Date('2023-09-15T12:00:00.000Z'),
          tz: 'America/Asuncion',
        };

        const interval = CronExpressionParser.parse('0 0 1 10 *', options);

        expect(interval.next().toISOString()).toEqual('2023-10-01T04:00:00.000Z'); // 01:00, for the skipped 00:00
      });

      test('leaves a skipped calendar day alone', () => {
        // Apia crossed the date line and lost 30 December entirely, moving the
        // offset by a full day while removing no wall-clock hour.
        const options: CronExpressionOptions = {
          currentDate: new Date('2011-12-28T00:00:00.000Z'),
          tz: 'Pacific/Apia',
        };

        const interval = CronExpressionParser.parse('0 12 * * *', options);

        expect(interval.take(4).map((date) => date.toISOString())).toEqual([
          '2011-12-28T22:00:00.000Z', // 12:00 on the 28th
          '2011-12-29T22:00:00.000Z', // 12:00 on the 29th
          '2011-12-30T22:00:00.000Z', // 12:00 on the 31st, the 30th never happened
          '2011-12-31T22:00:00.000Z', // 12:00 on 1 January
        ]);
      });
    });
  });

  describe('test expressions with "L" last of flag', () => {
    const testCasesLastWeekdayOfMonth = [
      { expression: '0 0 0 * * 1L', expectedDate: 27 },
      { expression: '0 0 0 * * 2L', expectedDate: 28 },
      { expression: '0 0 0 * * 3L', expectedDate: 29 },
      { expression: '0 0 0 * * 4L', expectedDate: 30 },
      { expression: '0 0 0 * * 5L', expectedDate: 24 },
      { expression: '0 0 0 * * 6L', expectedDate: 25 },
      { expression: '0 0 0 * * 0L', expectedDate: 26 },
      { expression: '0 0 0 * * 7L', expectedDate: 26 },
    ];

    testCasesLastWeekdayOfMonth.forEach(({ expression, expectedDate }) => {
      const options = {
        currentDate: new Date(2021, 8, 1),
        endDate: new Date(2021, 11, 1),
      };

      test(`parses cron with last weekday of the month: ${expression}`, () => {
        const interval = CronExpressionParser.parse(expression, options);
        expect(interval.next().getDate()).toBe(expectedDate);
      });
    });

    test.each(['8L', '9L', '10L', '55L', '99L', '01L'])('rejects %s in the day of week field', (value) => {
      expect(() => CronExpressionParser.parse(`0 0 0 * * ${value}`)).toThrow(
        `CronDayOfWeek Validation error, got value ${value} expected range 0-7 or chars L`,
      );
    });

    test.each(['1L', '5L', '15L', '31L'])('rejects %s in the day of month field', (value) => {
      expect(() => CronExpressionParser.parse(`0 0 0 ${value} * *`)).toThrow(
        `CronDayOfMonth Validation error, got value ${value} expected range 1-31 or chars L, LW`,
      );
    });

    test('parses cron with last day in a month (wildcard month)', () => {
      const options = {
        currentDate: new Date(2014, 0, 1),
        endDate: new Date(2014, 10, 1),
      };

      const interval = CronExpressionParser.parse('0 0 L * *', options);
      expect(interval.next().getDate()).toBe(31);
      expect(interval.next().getDate()).toBe(28);
      expect(interval.next().getDate()).toBe(31);
      expect(interval.next().getDate()).toBe(30);
      expect(interval.next().getDate()).toBe(31);
      expect(interval.next().getDate()).toBe(30);
      expect(interval.next().getDate()).toBe(31);
      expect(interval.next().getDate()).toBe(31);
      expect(interval.next().getDate()).toBe(30);
      expect(interval.next().getDate()).toBe(31);
    });

    test('parses cron with last day in a month (explicit month)', () => {
      const options = {
        currentDate: new Date(2014, 0, 1),
        endDate: new Date(2016, 10, 1),
      };

      const interval = CronExpressionParser.parse('0 0 L 10 *', options);

      let date = interval.next();
      expect(date.getDate()).toBe(31);
      expect(date.getMonth()).toBe(9);
      expect(date.getFullYear()).toBe(2014);

      date = interval.next();
      expect(date.getDate()).toBe(31);
      expect(date.getMonth()).toBe(9);
      expect(date.getFullYear()).toBe(2015);

      date = interval.next();
      expect(date.getDate()).toBe(31);
      expect(date.getMonth()).toBe(9);
      expect(date.getFullYear()).toBe(2016);
    });

    test('parses cron with last day in feb', () => {
      const options = {
        currentDate: new Date(2014, 0, 1),
        endDate: new Date(2018, 10, 1),
      };

      const interval = CronExpressionParser.parse('0 0 L 2 *', options);

      let date = interval.next();
      expect(date.getDate()).toBe(28);
      expect(date.getMonth()).toBe(1);
      expect(date.getFullYear()).toBe(2014);

      date = interval.next();
      expect(date.getDate()).toBe(28);
      expect(date.getMonth()).toBe(1);
      expect(date.getFullYear()).toBe(2015);

      date = interval.next();
      expect(date.getDate()).toBe(29);
      expect(date.getMonth()).toBe(1);
      expect(date.getFullYear()).toBe(2016);
    });

    test('parses cron with mix of sequence and range and last day in feb', () => {
      const options = {
        currentDate: new Date(2014, 0, 1),
        endDate: new Date(2014, 10, 1),
      };

      const interval = CronExpressionParser.parse('0 0 1,3,6-8,L 2 *', options);

      expect(interval.next().getDate()).toBe(1);
      expect(interval.next().getDate()).toBe(3);
      expect(interval.next().getDate()).toBe(6);
      expect(interval.next().getDate()).toBe(7);
      expect(interval.next().getDate()).toBe(8);
      expect(interval.next().getDate()).toBe(28);
    });

    test('parses cron with last weekday of the month (LW)', () => {
      const options = {
        currentDate: new Date(2014, 0, 1),
        endDate: new Date(2014, 10, 1),
      };

      const interval = CronExpressionParser.parse('0 0 LW * *', options);
      expect(interval.fields.dayOfMonth.values).toEqual(['LW']);
      // Jan 31 Fri, Feb 28 Fri, Mar 31 Mon, Apr 30 Wed, May 30 Fri (31st is Sat),
      // Jun 30 Mon, Jul 31 Thu, Aug 29 Fri (31st is Sun), Sep 30 Tue, Oct 31 Fri
      expect(interval.next().getDate()).toBe(31);
      expect(interval.next().getDate()).toBe(28);
      expect(interval.next().getDate()).toBe(31);
      expect(interval.next().getDate()).toBe(30);
      expect(interval.next().getDate()).toBe(30);
      expect(interval.next().getDate()).toBe(30);
      expect(interval.next().getDate()).toBe(31);
      expect(interval.next().getDate()).toBe(29);
      expect(interval.next().getDate()).toBe(30);
      expect(interval.next().getDate()).toBe(31);
    });

    test('LW does not also match the last day of the month', () => {
      const options = {
        currentDate: new Date(2014, 4, 30, 12),
        endDate: new Date(2014, 6, 1),
      };

      // May 31 2014 is a Saturday, so the next LW is Jun 30, not May 31
      const interval = CronExpressionParser.parse('0 0 LW * *', options);
      const date = interval.next();
      expect(date.getDate()).toBe(30);
      expect(date.getMonth()).toBe(5);
    });

    test('parses cron with LW combined with other days and stringifies it back', () => {
      const options = {
        currentDate: new Date(2014, 3, 30),
        endDate: new Date(2014, 5, 1),
      };

      const interval = CronExpressionParser.parse('0 0 1,LW * *', options);
      expect(interval.next().getDate()).toBe(30);
      expect(interval.next().getDate()).toBe(1);
      expect(interval.next().getDate()).toBe(30);
      expect(interval.stringify()).toBe('0 0 1,LW * *');
      expect(CronExpressionParser.parse('0 0 LW * *').stringify()).toBe('0 0 LW * *');
    });

    test('LW in February of leap and non-leap years', () => {
      // 2024-02-29 is a Thursday, so it is the last weekday.
      const leap = CronExpressionParser.parse('0 0 LW 2 *', {
        currentDate: new Date(2024, 1, 1),
      });
      expect(leap.next().getDate()).toBe(29);
      // 2020-02-29 is a Saturday, so the last weekday is Friday the 28th.
      const leapWeekend = CronExpressionParser.parse('0 0 LW 2 *', {
        currentDate: new Date(2020, 1, 1),
      });
      expect(leapWeekend.next().getDate()).toBe(28);
    });

    test('LW works with prev() and combined with L', () => {
      const interval = CronExpressionParser.parse('0 0 LW * *', {
        currentDate: new Date(2014, 5, 15),
      });
      // May 2014: the 31st is a Saturday, so the last weekday is Fri 30th.
      const prev = interval.prev();
      expect(prev.getDate()).toBe(30);
      expect(prev.getMonth()).toBe(4);

      const combined = CronExpressionParser.parse('0 0 L,LW * *', {
        currentDate: new Date(2014, 4, 1),
        endDate: new Date(2014, 5, 1),
      });
      expect(combined.next().getDate()).toBe(30);
      expect(combined.next().getDate()).toBe(31);
      expect(combined.stringify()).toBe('0 0 L,LW * *');
    });

    test.each(['W', '15W', 'WL', 'LW/2'])('rejects %s in the day of month field', (value) => {
      expect(() => CronExpressionParser.parse(`0 0 0 ${value} * *`)).toThrow();
    });

    test('parses expression that runs on both last monday and friday of the month', () => {
      const options = {
        currentDate: new Date(2021, 8, 1),
        endDate: new Date(2021, 11, 1),
      };
      const interval = CronExpressionParser.parse('0 0 0 * * 1L,5L', options);
      expect(interval.next().getDate()).toBe(24);
      expect(interval.next().getDate()).toBe(27);
    });

    test('parses expression that runs on both every monday and last friday of month', () => {
      const options = {
        currentDate: new Date(2021, 8, 1),
        endDate: new Date(2021, 8, 30),
      };
      const interval = CronExpressionParser.parse('0 0 0 * * 1,5L', options);
      expect(interval.next().getDate()).toBe(6);
      expect(interval.next().getDate()).toBe(13);
      expect(interval.next().getDate()).toBe(20);
      expect(interval.next().getDate()).toBe(24);
      expect(interval.next().getDate()).toBe(27);
    });

    test('throws when parsing a standalone last weekday of the month marker', () => {
      expect(() => CronExpressionParser.parse('0 0 0 * * L')).toThrow(
        'CronDayOfWeek Validation error, unexpected standalone L',
      );
    });

    test('throws when parsing a standalone last weekday of the month marker in a list', () => {
      expect(() => CronExpressionParser.parse('0 0 0 * * 1,L')).toThrow(
        'CronDayOfWeek Validation error, unexpected standalone L',
      );
    });
  });

  describe('test expressions using hashed extension syntax', () => {
    test('an empty hash seed gives the same schedule on repeated parses', () => {
      const schedules = Array.from({ length: 10 }, () =>
        CronExpressionParser.parse('H H H * * *', { hashSeed: '' }).stringify(true),
      );

      expect(new Set(schedules).size).toBe(1);
    });

    describe('pattern validation', () => {
      // Test invalid step value for H/step pattern
      test('throws error for invalid step in H/step pattern', () => {
        expect(() => CronExpressionParser.parse('H/0 * * * *')).toThrow('Invalid step: 0, must be positive');
      });

      // Test invalid range for H(range) pattern
      test('throws error for invalid range in H(range) pattern', () => {
        expect(() => CronExpressionParser.parse('H(10-5) * * * *')).toThrow('Invalid range: 10-5, min > max');
      });

      // Test invalid range for H(range)/step pattern
      test('throws error for invalid range in H(range)/step pattern', () => {
        expect(() => CronExpressionParser.parse('H(10-5)/2 * * * *')).toThrow('Invalid range: 10-5, min > max');
      });

      // Test invalid step for H(range)/step pattern
      test('throws error for invalid step in H(range)/step pattern', () => {
        expect(() => CronExpressionParser.parse('H(1-10)/0 * * * *')).toThrow('Invalid step: 0, must be positive');
      });

      test('does not duplicate the Sunday alias for a full-range H step in the day of week field', () => {
        const options = { hashSeed: 'F00D' };

        for (const expression of ['0 0 0 * * H/1', '0 0 0 * * H(0-7)/1']) {
          const interval = CronExpressionParser.parse(expression, options);
          expect(interval.fields.dayOfWeek.values).toEqual([0, 1, 2, 3, 4, 5, 6]);
          expect(interval.stringify(true)).toBe('0 0 0 * * 0-6');
        }
      });

      test.each([
        ['0H * * * *', '0H'],
        ['1H * * * *', '1H'],
        ['H0 * * * *', 'H0'],
        ['0H/15 * * * *', '0H/15'],
        ['0H(0-5) * * * *', '0H(0-5)'],
        ['H(0-5)0 * * * *', 'H(0-5)0'],
        ['5,10H * * * *', '5,10H'],
        ['* 1H * * *', '1H'],
        ['0 0 0H * *', '0H'],
        ['0 0 * 0H *', '0H'],
        ['0 0 * * 0H', '0H'],
        ['0 0 * * HL', 'HL'],
        ['0 0 * * SUN-H', '0-H'],
        ['H-30 * * * *', 'H-30'],
        ['1-H * * * *', '1-H'],
        ['HH * * * *', 'HH'],
        ['H/5/2 * * * *', 'H/5/2'],
      ])('hashed token inside a value - %s', (expression, value) => {
        expect(() => CronExpressionParser.parse(expression)).toThrow(`Invalid hashed value, got value: ${value}`);
      });

      test.each([
        ['H(0-10),H(30-40) * * * *', '6,36 * * * *'],
        ['0,H(10-20),45 * * * *', '0,16,45 * * * *'],
      ])('hashed token as list items still parses - %s', (expression, expected) => {
        expect(CronExpressionParser.parse(expression, { hashSeed: 'F00D' }).stringify()).toBe(expected);
      });
    });

    describe('a hashed range or step the field cannot satisfy', () => {
      test('parses without a seed every time', () => {
        for (let i = 0; i < 20; i++) {
          expect(() => CronExpressionParser.parse('H(1-5)/10 * * * *')).not.toThrow();
          expect(() => CronExpressionParser.parse('0 0 H(0-5) * *')).not.toThrow();
        }
      });

      test('is rejected without a seed in strict mode', () => {
        expect(() => CronExpressionParser.parse('0 H(1-5)/10 * * * *', { strict: true })).toThrow(
          'Invalid step: 10, wider than the 1-5 range of the minute field',
        );
      });

      test('H(range) always yields a value inside the field constraints', () => {
        for (let seed = 0; seed < 20; seed++) {
          const options = { hashSeed: `seed-${seed}` };
          const daysOfMonth = CronExpressionParser.parse('0 0 H(0-5) * *', options).fields.dayOfMonth
            .values as number[];

          expect(daysOfMonth).toHaveLength(1);
          expect(daysOfMonth[0]).toBeGreaterThanOrEqual(1);
          expect(daysOfMonth[0]).toBeLessThanOrEqual(5);
        }
      });

      test('H(range)/step always yields a value inside the range', () => {
        for (let seed = 0; seed < 20; seed++) {
          const options = { hashSeed: `seed-${seed}` };
          const minutes = CronExpressionParser.parse('H(1-5)/10 * * * *', options).fields.minute.values as number[];

          expect(minutes).toHaveLength(1);
          expect(minutes[0]).toBeGreaterThanOrEqual(1);
          expect(minutes[0]).toBeLessThanOrEqual(5);
        }
      });

      test('H/step always yields a value inside the field constraints', () => {
        for (let seed = 0; seed < 20; seed++) {
          const options = { hashSeed: `seed-${seed}` };
          const daysOfMonth = CronExpressionParser.parse('0 0 H/40 * *', options).fields.dayOfMonth.values as number[];
          const months = CronExpressionParser.parse('0 0 * H/60 *', options).fields.month.values as number[];

          expect(daysOfMonth).toHaveLength(1);
          expect(daysOfMonth[0]).toBeGreaterThanOrEqual(1);
          expect(daysOfMonth[0]).toBeLessThanOrEqual(31);

          expect(months).toHaveLength(1);
          expect(months[0]).toBeGreaterThanOrEqual(1);
          expect(months[0]).toBeLessThanOrEqual(12);
        }
      });

      test('a range wider than the field is narrowed before the step is applied', () => {
        for (let seed = 0; seed < 20; seed++) {
          const options = { hashSeed: `seed-${seed}` };
          const minutes = CronExpressionParser.parse('H(50-100)/60 * * * *', options).fields.minute.values as number[];

          expect(minutes).toHaveLength(1);
          expect(minutes[0]).toBeGreaterThanOrEqual(50);
          expect(minutes[0]).toBeLessThanOrEqual(59);
        }
      });

      test('a range with no value inside the field is rejected', () => {
        expect(() => CronExpressionParser.parse('0 0 H(0-0)/40 * *')).toThrow(
          'Invalid range: 0-0, no usable value in the dayOfMonth field',
        );
      });

      test('keeps the same seed returning the same value', () => {
        const options = { hashSeed: 'F00D' };

        expect(CronExpressionParser.parse('H(1-5)/10 * * * *', options).stringify(true)).toBe(
          CronExpressionParser.parse('H(1-5)/10 * * * *', options).stringify(true),
        );
      });

      test('leaves a step that fits inside the range untouched', () => {
        const options = { hashSeed: 'F00D' };

        expect(CronExpressionParser.parse('H(5-10)/3 * * * * *', options).stringify(true)).toBe('6,9 * * * * *');
      });

      describe('in strict mode', () => {
        test('rejects H(range)/step', () => {
          const options = { strict: true, hashSeed: 'F00D' };

          expect(() => CronExpressionParser.parse('H(1-5)/10 * * * * *', options)).toThrow(
            'Invalid step: 10, wider than the 1-5 range of the second field',
          );
        });

        test('rejects H/step', () => {
          const options = { strict: true, hashSeed: 'F00D' };

          expect(() => CronExpressionParser.parse('0 0 0 * H/60 *', options)).toThrow(
            'Invalid step: 60, wider than the 1-12 range of the month field',
          );
        });

        test('rejects a range reaching outside the field, quoting the range as written', () => {
          const options = { strict: true, hashSeed: 'F00D' };

          expect(() => CronExpressionParser.parse('0 0 0 H(0-5) * *', options)).toThrow(
            'Invalid range: 0-5, outside the 1-31 range of the dayOfMonth field',
          );
          expect(() => CronExpressionParser.parse('0 0 0 H(0-5)/50 * *', options)).toThrow(
            'Invalid range: 0-5, outside the 1-31 range of the dayOfMonth field',
          );
        });

        test('accepts a step that fits inside the range', () => {
          const options = { hashSeed: 'F00D' };

          expect(CronExpressionParser.parse('0 H(0-29)/10 * * * *', { ...options, strict: true }).stringify(true)).toBe(
            CronExpressionParser.parse('0 H(0-29)/10 * * * *', options).stringify(true),
          );
        });
      });
    });

    // Not having a seed is making tests less useful
    describe('without a custom seed', () => {
      test('parses expressions using H on all fields', () => {
        const options = {
          currentDate: new Date(2025, 0, 1),
        };

        const expressions = [
          'H * * * * *',
          '* H * * * *',
          '* * H * * *',
          '* * * H * *',
          '* * * * H *',
          '* * * * * H',
          'H H * * * *',
          '* H H * * *',
          '* * H H * *',
          '* * * * H H',
          'H/5 * * * * *',
          '* * * * * H#1',
        ];

        for (const expression of expressions) {
          const interval = CronExpressionParser.parse(expression, options);

          for (var i = 0; i < 3; i++) {
            let date = interval.next();

            expect(date.getSeconds()).toBeGreaterThanOrEqual(0);
            expect(date.getSeconds()).toBeLessThanOrEqual(59);
            expect(date.getMinutes()).toBeGreaterThanOrEqual(0);
            expect(date.getMinutes()).toBeLessThanOrEqual(59);
            expect(date.getHours()).toBeGreaterThanOrEqual(0);
            expect(date.getHours()).toBeLessThanOrEqual(23);
            expect(date.getDate()).toBeGreaterThanOrEqual(1);
            expect(date.getDate()).toBeLessThanOrEqual(31);
            expect(date.getMonth()).toBeGreaterThanOrEqual(0);
            expect(date.getMonth()).toBeLessThanOrEqual(11);
            expect(date.getDay()).toBeGreaterThanOrEqual(0);
            expect(date.getDay()).toBeLessThanOrEqual(7);
            expect(date.getFullYear()).toBe(2025);
          }
        }
      });
    });

    describe('with a custom seed', () => {
      test('parses expressions using H on all fields', () => {
        const options = {
          currentDate: new Date(2025, 0, 1),
          hashSeed: 'F00D',
        };

        const expressions = [
          { expression: 'H * * * * *', expected: '5 * * * * *' },
          { expression: '* H * * * *', expected: '* 34 * * * *' },
          { expression: '* * H * * *', expected: '* * 15 * * *' },
          { expression: '* * * H * *', expected: '* * * 12 * *' },
          { expression: '* * * * H *', expected: '* * * * 8 *' },
          { expression: '* * * * * H', expected: '* * * * * 2' },
          { expression: 'H H * * * *', expected: '5 34 * * * *' },
          { expression: '* H H * * *', expected: '* 34 15 * * *' },
          { expression: '* * H H * *', expected: '* * 15 12 * *' },
          { expression: '* * * H H *', expected: '* * * 12 8 *' },
          { expression: '* * * * H H', expected: '* * * * 8 2' },
          { expression: 'H H H H H H', expected: '5 34 15 12 8 2' },
          { expression: 'H/5 * * * * *', expected: '*/5 * * * * *' },
          { expression: 'H(10-20) * * * *', expected: '0 16 * * * *' },
          { expression: 'H(0-29)/10 * * * *', expected: '0 5,15,25 * * * *' },
          { expression: 'H(5-10)/3 * * * * *', expected: '6,9 * * * * *' },
          { expression: '0 0 0 H/2 * *', expected: '0 0 0 2-30/2 * *' },
          { expression: '* H H(9-20)/3 * * 1-5', expected: '* 34 10-19/3 * * 1-5' },
          { expression: '* * * * * H#1', expected: '* * * * * 2#1' },
        ];

        for (const { expression, expected } of expressions) {
          expect(CronExpressionParser.parse(expression, options).stringify(true)).toBe(expected);
        }
      });

      test('bounds plain H in dayOfMonth to 28 for February', () => {
        for (let i = 0; i < 400; i++) {
          const days = CronExpressionParser.parse('0 0 H 2 *', { hashSeed: `job-${i}` }).fields.dayOfMonth
            .values as number[];
          expect(days).toHaveLength(1);
          expect(days[0]).toBeGreaterThanOrEqual(1);
          expect(days[0]).toBeLessThanOrEqual(28);
        }

        for (const hashSeed of ['backup-8', 'backup-9', 'job-27']) {
          const days = CronExpressionParser.parse('0 0 H 2 *', { hashSeed }).fields.dayOfMonth.values as number[];
          expect(days[0]).toBeGreaterThanOrEqual(1);
          expect(days[0]).toBeLessThanOrEqual(28);
        }
      });

      test('bounds plain H in dayOfMonth to 30 for 30-day months', () => {
        for (let i = 0; i < 400; i++) {
          const days = CronExpressionParser.parse('0 0 H 4,6 *', { hashSeed: `job-${i}` }).fields.dayOfMonth
            .values as number[];
          expect(days).toHaveLength(1);
          expect(days[0]).toBeGreaterThanOrEqual(1);
          expect(days[0]).toBeLessThanOrEqual(30);
        }
      });

      test('bounds plain H in dayOfMonth for 0 0 H H *', () => {
        for (let i = 0; i < 400; i++) {
          const parsed = CronExpressionParser.parse('0 0 H H *', { hashSeed: `job-${i}` });
          const days = parsed.fields.dayOfMonth.values as number[];
          const months = parsed.fields.month.values as MonthRange[];
          expect(days).toHaveLength(1);
          expect(months).toHaveLength(1);
          expect(days[0]).toBeGreaterThanOrEqual(1);
          expect(days[0]).toBeLessThanOrEqual(CronDayOfMonth.hashMax(months));
        }
      });

      test('keeps the same day for 0 0 H * * as before', () => {
        const parsed = CronExpressionParser.parse('0 0 H * *', { hashSeed: 'F00D' });
        expect(parsed.fields.dayOfMonth.values).toEqual([12]);
        expect(parsed.stringify()).toBe('0 0 12 * *');
      });

      test.each(['0 0 * * H', '0 0 * * H(0-7)', '0 0 * * H#1'])(
        'picks every day of the week equally often for %s',
        (expression) => {
          const counts = new Array(7).fill(0);
          for (let i = 0; i < 7000; i++) {
            const { values } = CronExpressionParser.parse(expression, { hashSeed: `job-${i}` }).fields.dayOfWeek;
            counts[values[0] as number]++;
          }
          for (const count of counts) {
            expect(count).toBeGreaterThan(850);
            expect(count).toBeLessThan(1150);
          }
        },
      );

      test.each([
        ['job-1', 0],
        ['job-6', 1],
        ['job-7', 2],
        ['job-0', 3],
        ['job-3', 4],
        ['job-25', 5],
        ['job-9', 6],
      ])('keeps the same day of the week for 0 0 * * H as before with seed %s', (hashSeed, expected) => {
        expect(CronExpressionParser.parse('0 0 * * H', { hashSeed }).fields.dayOfWeek.values).toEqual([expected]);
      });

      test('still picks Sunday for a hashed range that reaches it only as 7', () => {
        const days = new Set<unknown>();
        for (let i = 0; i < 100; i++) {
          const { values } = CronExpressionParser.parse('0 0 * * H(5-7)', { hashSeed: `job-${i}` }).fields.dayOfWeek;
          days.add(values[0]);
        }
        expect(days).toEqual(new Set([0, 5, 6]));
      });
    });
  });

  describe('year field', () => {
    const withYear: CronSyntaxOption = { extends: 'default', allow: ['yearField'] };
    const TOO_MANY = /^Invalid cron expression, too many fields$/;

    test('a year is refused without the option', () => {
      expect(() => CronExpressionParser.parse('0 0 12 25 12 * 2027')).toThrow(
        'Syntax error, a year field is not allowed in the year field, got value: 2027',
      );
    });

    test('an invalid year is refused the same way without the option', () => {
      expect(() => CronExpressionParser.parse('0 0 12 25 12 * foo')).toThrow(
        'Syntax error, a year field is not allowed in the year field, got value: foo',
      );
    });

    test('one year is parsed into the year field', () => {
      const parsed = CronExpressionParser.parse('0 0 12 25 12 * 2027', { syntax: withYear });
      expect(parsed.fields.year?.values).toEqual([2027]);
    });

    test('a list of years is parsed into the year field', () => {
      const parsed = CronExpressionParser.parse('0 0 12 25 12 * 2027,2029', { syntax: withYear });
      expect(parsed.fields.year?.values).toEqual([2027, 2029]);
    });

    test('a range of years is expanded into the year field', () => {
      const parsed = CronExpressionParser.parse('0 0 12 25 12 * 2027-2030', { syntax: withYear });
      expect(parsed.fields.year?.values).toEqual([2027, 2028, 2029, 2030]);
    });

    test('a step from the first year counts from 1970', () => {
      const parsed = CronExpressionParser.parse('0 0 12 25 12 * */100', { syntax: withYear });
      expect(parsed.fields.year?.values).toEqual([1970, 2070, 2170]);
    });

    test('a step from one year runs to the last year', () => {
      const parsed = CronExpressionParser.parse('0 0 12 25 12 * 2027/100', { syntax: withYear });
      expect(parsed.fields.year?.values).toEqual([2027, 2127]);
    });

    test('a wildcard year is a wildcard', () => {
      const parsed = CronExpressionParser.parse('0 0 12 25 12 * *', { syntax: withYear });
      expect(parsed.fields.year?.isWildcard).toBe(true);
    });

    test('six fields start with seconds and have no year', () => {
      const parsed = CronExpressionParser.parse('0 0 12 25 12 *', { syntax: withYear });
      expect(parsed.fields.hour.values).toEqual([12]);
      expect(parsed.fields.year).toBeUndefined();
    });

    test('five fields still work', () => {
      const parsed = CronExpressionParser.parse('0 12 25 12 *', { syntax: withYear });
      expect(parsed.fields.hour.values).toEqual([12]);
      expect(parsed.fields.year).toBeUndefined();
    });

    test('eight fields are refused', () => {
      expect(() => CronExpressionParser.parse('0 0 12 25 12 * 2027 1', { syntax: withYear })).toThrow(TOO_MANY);
    });

    test('a year below 1970 is refused', () => {
      expect(() => CronExpressionParser.parse('0 0 12 25 12 * 1969', { syntax: withYear })).toThrow(
        'Constraint error, got value 1969 expected range 1970-2199',
      );
    });

    test('a year above 2199 is refused', () => {
      expect(() => CronExpressionParser.parse('0 0 12 25 12 * 2200', { syntax: withYear })).toThrow(
        'Constraint error, got value 2200 expected range 1970-2199',
      );
    });

    test('a question mark is refused in the year field', () => {
      expect(() => CronExpressionParser.parse('0 0 12 25 12 * ?', { syntax: withYear })).toThrow(
        'Invalid characters, got value: ?',
      );
    });

    test('a hash is refused in the year field', () => {
      expect(() => CronExpressionParser.parse('0 0 12 25 12 * H', { syntax: withYear })).toThrow(
        'Invalid characters, got value: H',
      );
    });

    test('strict mode takes seven fields', () => {
      expect(() => CronExpressionParser.parse('0 0 12 25 12 * 2027', { syntax: withYear, strict: true })).not.toThrow();
    });

    test('a year does not change the hashed values of the other fields', () => {
      const plain = CronExpressionParser.parse('H H H * * *', { hashSeed: 'seed' }).fields;
      const yearly = CronExpressionParser.parse('H H H * * * 2027', { hashSeed: 'seed', syntax: withYear }).fields;
      expect(yearly.second.values).toEqual(plain.second.values);
      expect(yearly.minute.values).toEqual(plain.minute.values);
      expect(yearly.hour.values).toEqual(plain.hour.values);
    });

    test('a list of all 230 years is accepted', () => {
      const years = Array.from({ length: 230 }, (_, index) => 1970 + index).join(',');
      const parsed = CronExpressionParser.parse(`0 0 12 25 12 * ${years}`, { syntax: withYear });
      expect(parsed.fields.year?.values).toHaveLength(230);
    });
  });
});
