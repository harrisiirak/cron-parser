import { beforeEach, describe, expect, test } from 'vitest';
import { CronFieldCollection } from '../src/CronFieldCollection.js';
import { CronExpression } from '../src/CronExpression.js';
import { CronExpressionParser } from '../src/CronExpressionParser.js';
import {
  CronSecond,
  CronMinute,
  CronHour,
  CronDayOfMonth,
  CronMonth,
  CronDayOfWeek,
  DayOfWeekRange,
  MonthRange,
  DayOfMonthRange,
  HourRange,
  SixtyRange,
  CronYear,
} from '../src/fields/index.js';

describe('CronFieldCollection', () => {
  describe('nth weekdays', () => {
    const options = { currentDate: '2026-01-01T00:00:00Z', tz: 'UTC' };

    test.each<DayOfWeekRange[]>([
      [0, 3, 6],
      [1, 3],
      [1, 2, 3],
      [0, 1, 2, 3, 4, 5, '6L' as unknown as DayOfWeekRange],
    ])('should reject a partial set of weekdays with an nth occurrence (%j)', (...days) => {
      const base = CronExpressionParser.parse('0 0 * * *').fields;
      const fields = CronFieldCollection.from(base, {
        dayOfWeek: new CronDayOfWeek(days, { nthDayOfWeek: 2 }),
      });
      const before = fields.serialize();

      expect(() => fields.stringify()).toThrow('Cannot stringify multiple weekdays with nthDayOfWeek');
      expect(fields.serialize()).toEqual(before);
    });

    test.each([1, 2, 3, 4, 5])('should preserve wildcard nth weekday #%i', (nthDay) => {
      const expression = CronExpressionParser.parse(`0 0 * * *#${nthDay}`, options);
      const stringified = expression.stringify();
      expect(stringified).toBe(`0 0 * * *#${nthDay}`);
      const reparsed = CronExpressionParser.parse(stringified, options);

      for (let index = 0; index < 14; index++) {
        expect(reparsed.next().toISOString()).toBe(expression.next().toISOString());
      }
    });

    test.each<DayOfWeekRange[]>([
      [0, 1, 2, 3, 4, 5, 6],
      [0, 1, 2, 3, 4, 5, 6, 7],
    ])('should stringify a whole week with an nth occurrence as a wildcard (%j)', (...days) => {
      const base = CronExpressionParser.parse('0 0 * * *').fields;
      const fields = CronFieldCollection.from(base, {
        dayOfWeek: new CronDayOfWeek(days, { nthDayOfWeek: 2, wildcard: false }),
      });
      expect(fields.stringify()).toBe('0 0 * * *#2');
      expect(fields.stringify(true)).toBe('0 0 0 * * *#2');

      const expression = CronExpression.fieldsToExpression(fields, options);
      const reparsed = CronExpressionParser.parse(fields.stringify(), options);
      for (let index = 0; index < 14; index++) {
        expect(reparsed.next().toISOString()).toBe(expression.next().toISOString());
      }
    });

    test('should apply the nth occurrence when reusing all weekday values', () => {
      const base = CronExpressionParser.parse('0 0 * * *').fields;
      const fields = CronFieldCollection.from(base, {
        dayOfWeek: new CronDayOfWeek(base.dayOfWeek.values, { nthDayOfWeek: 2 }),
      });
      const expression = CronExpression.fieldsToExpression(fields, options);

      expect(fields.stringify()).toBe('0 0 * * *#2');
      expect(expression.next().toISOString()).toBe('2026-01-08T00:00:00.000Z');
      expect(expression.includesDate(new Date('2026-01-07T00:00:00Z'))).toBe(false);
      expect(expression.includesDate(new Date('2026-01-14T00:00:00Z'))).toBe(true);
      expect(expression.includesDate(new Date('2026-01-15T00:00:00Z'))).toBe(false);
      expect(expression.prev().toISOString()).toBe('2025-12-14T00:00:00.000Z');
    });

    test('should match either an explicit day of month or the nth occurrence of any weekday', () => {
      const base = CronExpressionParser.parse('0 0 20 * *').fields;
      const fields = CronFieldCollection.from(base, {
        dayOfWeek: new CronDayOfWeek(base.dayOfWeek.values, { nthDayOfWeek: 2 }),
      });
      const expression = CronExpression.fieldsToExpression(fields, options);

      expect(expression.includesDate(new Date('2026-01-08T00:00:00Z'))).toBe(true);
      expect(expression.includesDate(new Date('2026-01-20T00:00:00Z'))).toBe(true);
      expect(expression.includesDate(new Date('2026-01-21T00:00:00Z'))).toBe(false);
    });

    test('should treat 0 and 7 as the same Sunday with an nth occurrence', () => {
      const base = CronExpressionParser.parse('0 0 * * *').fields;
      const fields = CronFieldCollection.from(base, {
        dayOfWeek: new CronDayOfWeek([0, 7], { nthDayOfWeek: 2 }),
      });
      expect(fields.stringify()).toBe('0 0 * * 0#2');
    });
  });

  describe('stringifyField', () => {
    test.each([
      ['MON-FRI', '1-5'],
      ['MON#2', '1#2'],
      ['FRIL', '5L'],
      ['SUN', '0'],
    ])('formats the supplied weekday field (%s) independently of the collection', (input, expected) => {
      const fields = CronExpressionParser.parse('0 0 * * *').fields;
      const weekday = CronExpressionParser.parse(`0 0 * * ${input}`).fields.dayOfWeek;

      expect(fields.stringifyField(weekday)).toBe(expected);
    });
  });

  describe('getters', () => {
    test('should access fields and assert correct types', () => {
      const cronFields = new CronFieldCollection({
        second: new CronSecond([0]),
        minute: new CronMinute([0, 30]),
        hour: new CronHour([9]),
        dayOfMonth: new CronDayOfMonth([15]),
        month: new CronMonth([1]),
        dayOfWeek: new CronDayOfWeek([1, 2, 3, 4, 5]),
      });

      expect(cronFields.second).toBeInstanceOf(CronSecond);
      expect(cronFields.minute).toBeInstanceOf(CronMinute);
      expect(cronFields.hour).toBeInstanceOf(CronHour);
      expect(cronFields.dayOfMonth).toBeInstanceOf(CronDayOfMonth);
      expect(cronFields.month).toBeInstanceOf(CronMonth);
      expect(cronFields.dayOfWeek).toBeInstanceOf(CronDayOfWeek);
    });
  });

  describe('serialize', () => {
    test('should serialize collection', () => {
      const expected = {
        second: {
          wildcard: true,
          values: Array.from(Array(60).keys()),
        },
        minute: {
          wildcard: false,
          values: [0, 30],
        },
        hour: {
          wildcard: false,
          values: [9, 11, 13, 15, 17],
        },
        dayOfMonth: {
          wildcard: false,
          values: [1, 15],
        },
        month: {
          wildcard: false,
          values: [1, 3, 5, 7, 9, 11],
        },
        dayOfWeek: {
          wildcard: false,
          values: [1, 2, 3, 4, 5],
        },
      };
      const cronFields = new CronFieldCollection({
        second: new CronSecond(<SixtyRange[]>expected.second.values),
        minute: new CronMinute(<SixtyRange[]>expected.minute.values),
        hour: new CronHour(<HourRange[]>expected.hour.values),
        dayOfMonth: new CronDayOfMonth(<DayOfMonthRange[]>expected.dayOfMonth.values),
        month: new CronMonth(<MonthRange[]>expected.month.values),
        dayOfWeek: new CronDayOfWeek(<DayOfWeekRange[]>expected.dayOfWeek.values),
      });

      expect(cronFields.stringify()).toEqual('* 0,30 9-17/2 1,15 */2 1-5');
      expect(cronFields.stringify(true)).toEqual('* 0,30 9-17/2 1,15 */2 1-5');
      expect(cronFields.stringify(false)).toEqual('0,30 9-17/2 1,15 */2 1-5');
      expect(cronFields.serialize()).toEqual(expected);
    });

    test('should serialize fields to an object', () => {
      const cronFields = new CronFieldCollection({
        second: new CronSecond([0]),
        minute: new CronMinute([0, 30]),
        hour: new CronHour([9]),
        dayOfMonth: new CronDayOfMonth([15]),
        month: new CronMonth([1]),
        dayOfWeek: new CronDayOfWeek([1, 2, 3, 4, 5]),
      });

      expect(cronFields.dayOfMonth.serialize()).toEqual({
        values: [15],
        wildcard: false,
      });
    });

    test('should serialize the year only when there is one', () => {
      const { fields } = CronExpressionParser.parse('0 0 12 25 12 *');

      expect(fields.serialize()).not.toHaveProperty('year');
      expect(CronFieldCollection.from(fields, { year: [2027] }).serialize().year).toEqual({
        wildcard: false,
        values: [2027],
      });
    });
  });

  describe('constructor validation', () => {
    test('should throw error when second field is missing', () => {
      expect(
        () =>
          new CronFieldCollection({
            minute: new CronMinute([0]),
            hour: new CronHour([12]),
            dayOfMonth: new CronDayOfMonth([1]),
            month: new CronMonth([1]),
            dayOfWeek: new CronDayOfWeek([1]),
          } as any),
      ).toThrow('Validation error, Field second is missing');
    });

    test('should throw error when minute field is missing', () => {
      expect(
        () =>
          new CronFieldCollection({
            second: new CronSecond([0]),
            hour: new CronHour([12]),
            dayOfMonth: new CronDayOfMonth([1]),
            month: new CronMonth([1]),
            dayOfWeek: new CronDayOfWeek([1]),
          } as any),
      ).toThrow('Validation error, Field minute is missing');
    });

    test('should throw error when hour field is missing', () => {
      expect(
        () =>
          new CronFieldCollection({
            second: new CronSecond([0]),
            minute: new CronMinute([0]),
            dayOfMonth: new CronDayOfMonth([1]),
            month: new CronMonth([1]),
            dayOfWeek: new CronDayOfWeek([1]),
          } as any),
      ).toThrow('Validation error, Field hour is missing');
    });

    test('should throw error when dayOfMonth field is missing', () => {
      expect(
        () =>
          new CronFieldCollection({
            second: new CronSecond([0]),
            minute: new CronMinute([0]),
            hour: new CronHour([12]),
            month: new CronMonth([1]),
            dayOfWeek: new CronDayOfWeek([1]),
          } as any),
      ).toThrow('Validation error, Field dayOfMonth is missing');
    });

    test('should throw error when month field is missing', () => {
      expect(
        () =>
          new CronFieldCollection({
            second: new CronSecond([0]),
            minute: new CronMinute([0]),
            hour: new CronHour([12]),
            dayOfMonth: new CronDayOfMonth([1]),
            dayOfWeek: new CronDayOfWeek([1]),
          } as any),
      ).toThrow('Validation error, Field month is missing');
    });

    test('should throw error when dayOfWeek field is missing', () => {
      expect(
        () =>
          new CronFieldCollection({
            second: new CronSecond([0]),
            minute: new CronMinute([0]),
            hour: new CronHour([12]),
            dayOfMonth: new CronDayOfMonth([1]),
            month: new CronMonth([1]),
          } as any),
      ).toThrow('Validation error, Field dayOfWeek is missing');
    });

    test('should throw error for invalid day of month definition', () => {
      expect(
        () =>
          new CronFieldCollection({
            second: new CronSecond([0]),
            minute: new CronMinute([0]),
            hour: new CronHour([12]),
            dayOfMonth: new CronDayOfMonth([31]), // February only has 28/29 days
            month: new CronMonth([2]), // February
            dayOfWeek: new CronDayOfWeek([0, 1, 2, 3, 4, 5, 6], { wildcard: true }), // '*', no day-of-week rescue
          }),
      ).toThrow('Invalid explicit day of month definition');
    });

    test('should throw error for a day of month that none of several months have', () => {
      expect(
        () =>
          new CronFieldCollection({
            second: new CronSecond([0]),
            minute: new CronMinute([0]),
            hour: new CronHour([12]),
            dayOfMonth: new CronDayOfMonth([31]),
            month: new CronMonth([4, 6, 9, 11]), // 30-day months
            dayOfWeek: new CronDayOfWeek([0, 1, 2, 3, 4, 5, 6], { wildcard: true }),
          }),
      ).toThrow('Invalid explicit day of month definition');
    });

    test('should not throw when one of several months has the day of month', () => {
      expect(
        () =>
          new CronFieldCollection({
            second: new CronSecond([0]),
            minute: new CronMinute([0]),
            hour: new CronHour([12]),
            dayOfMonth: new CronDayOfMonth([31]),
            month: new CronMonth([2, 4, 5]), // May has 31 days
            dayOfWeek: new CronDayOfWeek([0, 1, 2, 3, 4, 5, 6], { wildcard: true }),
          }),
      ).not.toThrow();
    });

    test('should not throw when an out-of-range day of month is rescued by the day of week', () => {
      // Day of month and day of week combine with OR, so 31 February with a
      // restricted day of week is valid: it fires on those weekdays.
      expect(
        () =>
          new CronFieldCollection({
            second: new CronSecond([0]),
            minute: new CronMinute([0]),
            hour: new CronHour([12]),
            dayOfMonth: new CronDayOfMonth([31]),
            month: new CronMonth([2]),
            dayOfWeek: new CronDayOfWeek([1]), // Monday
          }),
      ).not.toThrow();
    });
  });

  describe('CronFieldCollection.compactField', () => {
    test('empty array', () => {
      const result = CronFieldCollection.compactField([]);
      expect(result).toEqual([]);
    });

    test('single element array', () => {
      const result = CronFieldCollection.compactField([1]);
      expect(result).toEqual([{ start: 1, count: 1 }]);
    });

    test('2 elements array', () => {
      const result = CronFieldCollection.compactField([1, 2]);
      expect(result).toEqual([
        { start: 1, count: 1 },
        { start: 2, count: 1 },
      ]);
    });

    test('2 elements array big step', () => {
      const result = CronFieldCollection.compactField([1, 5]);
      expect(result).toEqual([
        { start: 1, count: 1 },
        { start: 5, count: 1 },
      ]);
    });

    test('3 elements array 1 step', () => {
      const result = CronFieldCollection.compactField([1, 2, 3]);
      expect(result).toEqual([{ start: 1, end: 3, count: 3, step: 1 }]);
    });

    test('3 elements array 1 step, dangling extra at end', () => {
      const result = CronFieldCollection.compactField([1, 2, 3, 5]);
      expect(result).toEqual([
        { start: 1, end: 3, count: 3, step: 1 },
        { start: 5, count: 1 },
      ]);
    });

    test('3 elements array 1 step, dangling extra at end and beginning', () => {
      const result = CronFieldCollection.compactField([1, 4, 5, 6, 9]);
      expect(result).toEqual([
        { start: 1, count: 1 },
        { start: 4, end: 6, count: 3, step: 1 },
        { start: 9, count: 1 },
      ]);
    });

    test('2 ranges with dangling in the middle', () => {
      const result = CronFieldCollection.compactField([1, 2, 3, 6, 9, 11, 13]);
      expect(result).toEqual([
        { start: 1, end: 3, count: 3, step: 1 },
        { start: 6, count: 1 },
        { start: 9, end: 13, count: 3, step: 2 },
      ]);
    });

    test('with chars', () => {
      const result = CronFieldCollection.compactField(['L', 'W']);
      expect(result).toEqual([
        { start: 'L', count: 1 },
        { start: 'W', count: 1 },
      ]);
    });

    test('with chars and range', () => {
      const result = CronFieldCollection.compactField([1, 'L', 'W']);
      expect(result).toEqual([
        { start: 1, count: 1 },
        { start: 'L', count: 1 },
        { start: 'W', count: 1 },
      ]);
    });

    test('with chars and range (v2)', () => {
      const result = CronFieldCollection.compactField([1, 2, 'L', 'W']);
      expect(result).toEqual([
        { start: 1, count: 1 },
        { start: 2, count: 1 },
        { start: 'L', count: 1 },
        { start: 'W', count: 1 },
      ]);
    });

    test('with a last-weekday value', () => {
      const result = CronFieldCollection.compactField([1, 2, 3, '5L']);
      expect(result).toEqual([
        { start: 1, end: 3, count: 3, step: 1 },
        { start: '5L', count: 1 },
      ]);
    });

    test('with a last-weekday value after a pair', () => {
      const result = CronFieldCollection.compactField([0, 1, '5L']);
      expect(result).toEqual([
        { start: 0, count: 1 },
        { start: 1, count: 1 },
        { start: '5L', count: 1 },
      ]);
    });

    test('with a pair before a plain L', () => {
      const result = CronFieldCollection.compactField([0, 1, 'L']);
      expect(result).toEqual([
        { start: 0, end: 1, count: 2, step: 1 },
        { start: 'L', count: 1 },
      ]);
    });

    test('with chars and range (v3)', () => {
      const result = CronFieldCollection.compactField([1, 2, 3, 'L', 'W']);
      expect(result).toEqual([
        { start: 1, end: 3, count: 3, step: 1 },
        { start: 'L', count: 1 },
        { start: 'W', count: 1 },
      ]);
    });
  });

  describe('from', () => {
    let base: CronFieldCollection;

    beforeEach(() => {
      base = new CronFieldCollection({
        second: new CronSecond([0]),
        minute: new CronMinute([0]),
        hour: new CronHour([12]),
        dayOfMonth: new CronDayOfMonth([1]),
        month: new CronMonth([1]),
        dayOfWeek: new CronDayOfWeek([1]),
      });
    });

    test('should return same fields when no overrides provided', () => {
      const result = CronFieldCollection.from(base, {});

      expect(result.second).toBe(base.second);
      expect(result.minute).toBe(base.minute);
      expect(result.hour).toBe(base.hour);
      expect(result.dayOfMonth).toBe(base.dayOfMonth);
      expect(result.month).toBe(base.month);
      expect(result.dayOfWeek).toBe(base.dayOfWeek);
    });

    test.each(['*', '?'])('should keep %s unrestricted when replacing February with March', (wildcard) => {
      const february = CronExpressionParser.parse(`0 0 ${wildcard} 2 *`).fields;
      const march = CronFieldCollection.from(february, { month: [3] });
      const schedule = CronExpression.fieldsToExpression(march, { currentDate: '2024-03-29T00:00:00Z', tz: 'UTC' });

      expect(schedule.next().toISOString()).toBe('2024-03-29T00:00:00.000Z');
      expect(schedule.next().toISOString()).toBe('2024-03-30T00:00:00.000Z');
      expect(schedule.next().toISOString()).toBe('2024-03-31T00:00:00.000Z');
      expect(march.stringify()).toBe(`0 0 ${wildcard} 3 *`);
      expect(february.dayOfMonth.values).toHaveLength(29);
    });

    test.each(['*', '?'])('should expand a February %s day override to all of March', (wildcard) => {
      const march = CronExpressionParser.parse('0 8 1 3 *').fields;
      const { dayOfMonth } = CronExpressionParser.parse(`0 8 ${wildcard} 2 *`).fields;
      const fields = CronFieldCollection.from(march, { dayOfMonth });
      const schedule = CronExpression.fieldsToExpression(fields, { currentDate: '2026-03-29T00:00:00Z', tz: 'UTC' });

      expect(schedule.next().toISOString()).toBe('2026-03-29T08:00:00.000Z');
      expect(schedule.next().toISOString()).toBe('2026-03-30T08:00:00.000Z');
      expect(schedule.next().toISOString()).toBe('2026-03-31T08:00:00.000Z');
      expect(schedule.includesDate(new Date('2026-03-30T08:00:00Z'))).toBe(true);
      expect(fields.stringify()).toBe(`0 8 ${wildcard} 3 *`);
      expect(dayOfMonth.values).toHaveLength(29);
    });

    test('should preserve an explicit February day range supplied to March', () => {
      const march = CronExpressionParser.parse('0 8 1 3 *').fields;
      const { dayOfMonth } = CronExpressionParser.parse('0 8 1-29 2 *').fields;

      expect(CronFieldCollection.from(march, { dayOfMonth }).stringify()).toBe('0 8 1-29 3 *');
    });

    test('should limit wildcard days to the new month unless days are supplied', () => {
      const march = CronExpressionParser.parse('0 0 * 3 *').fields;
      const month = new CronMonth([2]);

      expect(CronFieldCollection.from(march, { month }).dayOfMonth.values).toHaveLength(29);
      expect(CronFieldCollection.from(march, { month, dayOfMonth: [20] }).stringify()).toBe('0 0 20 2 *');
    });

    test('should keep an explicit day range when replacing the month', () => {
      const february = CronExpressionParser.parse('0 0 1-29 2 *').fields;
      const march = CronFieldCollection.from(february, { month: [3] });

      expect(march.stringify()).toBe('0 0 1-29 3 *');
    });

    test('should use provided CronField instances', () => {
      const newHour = new CronHour([15]);
      const newMinute = new CronMinute([30]);

      const result = CronFieldCollection.from(base, {
        hour: newHour,
        minute: newMinute,
      });

      expect(result.hour).toBe(newHour);
      expect(result.minute).toBe(newMinute);
      expect(result.second).toBe(base.second);
    });

    test('should create new fields from raw values', () => {
      const result = CronFieldCollection.from(base, {
        hour: [15],
        minute: [30],
      });

      expect(result.hour).not.toBe(base.hour);
      expect(result.hour.values).toEqual([15]);
      expect(result.minute).not.toBe(base.minute);
      expect(result.minute.values).toEqual([30]);
    });

    test('should handle special characters (L)', () => {
      const dayOfWeek: DayOfWeekRange[] = ['5L'];
      const result = CronFieldCollection.from(base, {
        dayOfMonth: ['L'],
        dayOfWeek,
      });
      expect(result.dayOfMonth).not.toBe(base.dayOfMonth);
      expect(result.dayOfMonth.values).toEqual(['L']);
      expect(result.dayOfWeek).not.toBe(base.dayOfWeek);
      expect(result.dayOfWeek.values).toEqual(['5L']);
      expect(result.stringify(true)).toEqual('0 0 12 L 1 5L');
    });

    test('should treat a 7 on its own as Sunday', () => {
      const options = { currentDate: '2024-03-09T00:00:00Z', tz: 'UTC' };
      const weekly = CronExpressionParser.parse('0 9 * * 1', options);
      const result = CronFieldCollection.from(weekly.fields, { dayOfWeek: [7] });
      expect(result.dayOfWeek.values).toEqual([0]);
      expect(result.stringify(true)).toEqual('0 0 9 * * 0');

      const sunday = '2024-03-10T09:00:00.000Z';
      expect(CronExpression.fieldsToExpression(result, options).next().toISOString()).toEqual(sunday);
      expect(CronExpressionParser.parse(result.stringify(true), options).next().toISOString()).toEqual(sunday);
    });

    test('should treat a 7 next to other days as Sunday, and not as a second one', () => {
      const values = (dayOfWeek: (number | string)[]) => new CronDayOfWeek(dayOfWeek as DayOfWeekRange[]).values;
      expect(values([1, 7])).toEqual([0, 1]);
      expect(values([1, 7, '3L'])).toEqual([0, 1, '3L']);
      expect(values([0, 7])).toEqual([0, 7]);
      expect(values([0, 1, 2, 3, 4, 5, 6, 7])).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);

      const options = { currentDate: '2024-03-09T00:00:00Z', tz: 'UTC' };
      const weekly = CronExpressionParser.parse('0 9 * * 1', options);
      const result = CronFieldCollection.from(weekly.fields, { dayOfWeek: [1, 7] });
      const runs = CronExpression.fieldsToExpression(result, options).take(3);
      expect(runs.map((run) => run.toISOString()?.slice(0, 10))).toEqual(['2024-03-10', '2024-03-11', '2024-03-17']);
    });

    test('should reject a typed array input', () => {
      expect(() => new CronDayOfWeek(new Uint8Array([7]) as unknown as DayOfWeekRange[])).toThrow(
        'CronDayOfWeek Validation error, values is not an array',
      );
      expect(() => new CronDayOfWeek(new Uint8Array([0]) as unknown as DayOfWeekRange[])).toThrow(
        'CronDayOfWeek Validation error, values is not an array',
      );
    });

    test('should throw when day of week is a standalone L', () => {
      expect(() => CronFieldCollection.from(base, { dayOfWeek: ['L'] as unknown as DayOfWeekRange[] })).toThrow(
        'CronDayOfWeek Validation error, unexpected standalone L',
      );
    });

    test('should handle mix of CronField instances and raw values', () => {
      const newHour = new CronHour([15]);

      const result = CronFieldCollection.from(base, {
        hour: newHour,
        minute: [30],
      });

      expect(result.hour).toBe(newHour);
      expect(result.minute).not.toBe(base.minute);
      expect(result.minute.values).toEqual([30]);
    });

    test('should handle multiple values in raw array', () => {
      const result = CronFieldCollection.from(base, {
        hour: [12, 15, 18],
        minute: [0, 15, 30, 45],
      });

      expect(result.hour).not.toBe(base.hour);
      expect(result.hour.values).toEqual([12, 15, 18]);
      expect(result.minute).not.toBe(base.minute);
      expect(result.minute.values).toEqual([0, 15, 30, 45]);
    });

    test('should create the year from raw values', () => {
      expect(CronFieldCollection.from(base, { year: [2027] }).year?.values).toEqual([2027]);
    });

    test('should use a provided CronYear instance', () => {
      const year = new CronYear([2027]);

      expect(CronFieldCollection.from(base, { year }).year).toBe(year);
    });

    test('should keep the base year when another field is overridden', () => {
      const withYear = CronFieldCollection.from(base, { year: [2027] });

      expect(CronFieldCollection.from(withYear, { month: [1] }).year?.values).toEqual([2027]);
    });

    test('should remove the base year when the override is null', () => {
      const withYear = CronFieldCollection.from(base, { year: [2027] });

      expect(CronFieldCollection.from(withYear, { year: null }).year).toBeUndefined();
    });

    test('should keep the base year when the override is undefined', () => {
      const withYear = CronFieldCollection.from(base, { year: [2027] });

      expect(CronFieldCollection.from(withYear, { year: undefined }).year?.values).toEqual([2027]);
    });
  });
});
