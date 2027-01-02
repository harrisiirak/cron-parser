import { describe, expect, test } from 'vitest';
import {
  CronDayOfMonth,
  CronDayOfWeek,
  CronField,
  CronHour,
  CronMinute,
  CronSecond,
  CronYear,
  DayOfMonthRange,
  DayOfWeekRange,
  SixtyRange,
} from '../src/index.js';

describe('CronField', () => {
  describe('wildcard detection', () => {
    test('should detect wildcard based on input values', () => {
      const secondField = new CronSecond([0, 1, 2, 3, 4, 5, 6, 7]);
      expect(secondField.isWildcard).toBeFalsy();

      const dayOfWeekField = new CronDayOfWeek([0, 1, 2, 3, 4, 5, 6, 7]);
      expect(dayOfWeekField.isWildcard).toBeTruthy();
    });

    test('should treat an nth weekday as restricted unless explicitly overridden', () => {
      const values: DayOfWeekRange[] = [0, 1, 2, 3, 4, 5, 6, 7];
      const field = new CronDayOfWeek(values, { nthDayOfWeek: 2 });

      expect(field.isWildcard).toBe(false);
      expect(field.serialize().wildcard).toBe(false);
      expect(new CronDayOfWeek(values, { nthDayOfWeek: 2, wildcard: true }).isWildcard).toBe(true);
      expect(new CronDayOfWeek(values, { nthDayOfWeek: 0 }).isWildcard).toBe(true);
    });

    test('should detect wildcard based options override', () => {
      const dayOfWeekField = new CronDayOfWeek([0, 1, 2, 3, 4, 5, 6], { rawValue: '', wildcard: true });
      expect(dayOfWeekField.isWildcard).toBeTruthy();
    });

    test('should not treat every year as a wildcard', () => {
      const years = Array.from({ length: 230 }, (_, i) => 1970 + i);
      expect(new CronYear(years).isWildcard).toBe(false);
    });
  });

  describe('validate', () => {
    test('should accept only years from 1970 to 2199', () => {
      expect(new CronYear([1970, 2199]).values).toEqual([1970, 2199]);
      expect(() => new CronYear([1969])).toThrow('CronYear Validation error, got value 1969 expected range 1970-2199');
      expect(() => new CronYear([2200])).toThrow('CronYear Validation error, got value 2200 expected range 1970-2199');
    });

    test('should throw an error when a year is not a whole number', () => {
      expect(() => new CronYear([2027.5])).toThrow(
        'CronYear Validation error, got value 2027.5 expected range 1970-2199',
      );
    });

    test('should throw error when values is not an array', () => {
      expect(() => new CronSecond(0 as any)).toThrow('CronSecond Validation error, values is not an array');
    });

    test('should throw error when values contains no values', () => {
      expect(() => new CronSecond([])).toThrow('CronSecond Validation error, values contains no values');
    });

    test('should throw an error when input value is out of the defined range', () => {
      expect(() => new CronSecond([0, 100] as SixtyRange[])).toThrow(
        'CronSecond Validation error, got value 100 expected range 0-59',
      );
    });

    test('should throw an error when duplicate value is provided as a range', () => {
      expect(() => new CronSecond([0, 59, 59])).toThrow('CronSecond Validation error, duplicate values found: 59');
    });

    test('should throw an error when the duplicated value is zero', () => {
      expect(() => new CronSecond([0, 0])).toThrow('CronSecond Validation error, duplicate values found: 0');
      expect(() => new CronMinute([0, 0])).toThrow('CronMinute Validation error, duplicate values found: 0');
      expect(() => new CronHour([0, 0])).toThrow('CronHour Validation error, duplicate values found: 0');
      expect(() => new CronDayOfWeek([0, 0])).toThrow('CronDayOfWeek Validation error, duplicate values found: 0');
    });

    test('should not throw an error when a non-duplicate set contains zero', () => {
      expect(() => new CronSecond([0, 1])).not.toThrow();
      expect(() => new CronMinute([0, 30])).not.toThrow();
      expect(new CronDayOfWeek([0, 7]).values).toEqual([0, 7]);
    });

    test('should not reorder the values array provided by the caller', () => {
      const values: SixtyRange[] = [30, 10, 20];
      new CronSecond(values);
      expect(values).toEqual([30, 10, 20]);
    });

    test('should not keep a reference to the values array provided by the caller', () => {
      const values: SixtyRange[] = [10, 20];
      const field = new CronSecond(values);
      values.push(30);
      expect(field.values).toEqual([10, 20]);
    });

    test('should throw an error when day of week is a standalone L', () => {
      expect(() => new CronDayOfWeek(['L'] as unknown as DayOfWeekRange[])).toThrow(
        'CronDayOfWeek Validation error, unexpected standalone L',
      );
    });

    test('should throw an error when day of week contains a standalone L in a list', () => {
      expect(() => new CronDayOfWeek([1, 'L'] as unknown as DayOfWeekRange[])).toThrow(
        'CronDayOfWeek Validation error, unexpected standalone L',
      );
    });

    test.each([1.5, 6, -1])('should reject invalid nthDayOfWeek %s', (nthDayOfWeek) => {
      expect(() => new CronDayOfWeek([1], { nthDayOfWeek })).toThrow(
        `CronDayOfWeek Validation error, invalid nthDayOfWeek ${nthDayOfWeek}, expected 1-5`,
      );
    });

    test.each([0, 1, 5])('should accept nthDayOfWeek %s', (nthDayOfWeek) => {
      expect(new CronDayOfWeek([1], { nthDayOfWeek }).nthDay).toBe(nthDayOfWeek);
    });

    test('should accept a day of week L qualified by a weekday', () => {
      const field = new CronDayOfWeek(['5L']);
      expect(field.values).toEqual(['5L']);
    });

    test('should throw an error when a day of week L is qualified by something other than a weekday', () => {
      const values: (number | string)[] = ['8L'];
      expect(() => new CronDayOfWeek(values as DayOfWeekRange[])).toThrow(
        'CronDayOfWeek Validation error, got value 8L expected range 0-7 or chars L',
      );
    });

    test('should throw an error when a day of month L is qualified by a number', () => {
      const values: (number | string)[] = ['5L'];
      expect(() => new CronDayOfMonth(values as DayOfMonthRange[])).toThrow(
        'CronDayOfMonth Validation error, got value 5L expected range 1-31 or chars L, LW',
      );
    });
  });

  describe('findNearestValueInList', () => {
    test('returns the next greater value when reverse=false', () => {
      expect(CronField.findNearestValueInList([1, 2, 3], 1, false)).toBe(2);
      expect(CronField.findNearestValueInList([1, 2, 3], 2, false)).toBe(3);
    });

    test('returns null when there is no next greater value (reverse=false)', () => {
      expect(CronField.findNearestValueInList([1, 2, 3], 3, false)).toBeNull();
      expect(CronField.findNearestValueInList([], 3, false)).toBeNull();
    });

    test('returns the previous smaller value when reverse=true', () => {
      expect(CronField.findNearestValueInList([1, 2, 3], 3, true)).toBe(2);
      expect(CronField.findNearestValueInList([1, 2, 3], 2, true)).toBe(1);
    });

    test('returns null when there is no previous smaller value (reverse=true)', () => {
      expect(CronField.findNearestValueInList([1, 2, 3], 1, true)).toBeNull();
      expect(CronField.findNearestValueInList([], 1, true)).toBeNull();
    });
  });
});
