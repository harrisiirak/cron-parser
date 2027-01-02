import {
  CronExpression,
  CronExpressionOptions,
  LOOPS_LIMIT_EXCEEDED_ERROR_MESSAGE,
  TIME_SPAN_OUT_OF_BOUNDS_ERROR_MESSAGE,
} from '../src/CronExpression';
import { CronDate, TimeUnit } from '../src/CronDate';
import { CronFieldCollection, CronFields } from '../src/CronFieldCollection';
import { expect } from '@jest/globals';
import { CronDayOfMonth, CronDayOfWeek, CronHour, CronMinute, CronMonth, CronSecond } from '../src/fields';
import CronExpressionParser from '../src';

describe('CronExpression', () => {
  let fields: CronFieldCollection;
  let options: CronExpressionOptions;

  beforeEach(() => {
    fields = new CronFieldCollection({
      second: new CronSecond([0]),
      minute: new CronMinute([0]),
      hour: new CronHour([0]),
      month: new CronMonth([1]),
      dayOfMonth: new CronDayOfMonth([1]),
      dayOfWeek: new CronDayOfWeek([0, 7]),
    });
    options = {
      currentDate: new Date('2023-01-01T00:00:00Z'),
    };
  });

  test('should create a new CronExpression instance', () => {
    const cronExpression = new CronExpression(fields, options);
    expect(cronExpression).toBeInstanceOf(CronExpression);
  });

  test('should return the next scheduled date', () => {
    const cronExpression = new CronExpression(fields, options);
    const nextDate = cronExpression.next();
    expect(nextDate.toISOString()).toBe('2023-01-08T00:00:00.000Z');
  });

  test('should return the previous scheduled date', () => {
    const cronExpression = new CronExpression(fields, options);
    const prevDate = cronExpression.prev();
    expect(prevDate.toISOString()).toBe('2022-01-30T00:00:00.000Z');
  });

  test('should return true if there is a next scheduled date within bounds', () => {
    const cronExpression = new CronExpression(fields, options);
    expect(cronExpression.hasNext()).toBe(true);
  });

  test('should return false if there is no next scheduled date within bounds', () => {
    const cronExpression = new CronExpression(fields, {
      ...options,
      endDate: new Date('2023-01-02T00:00:00Z'),
    });
    expect(cronExpression.hasNext()).toBe(false);
  });

  test('should check if there is a previous scheduled date', () => {
    const cronExpression = new CronExpression(fields, options);
    expect(cronExpression.hasPrev()).toBe(true);
  });

  test('should take a specified number of steps forward', () => {
    const cronExpression = new CronExpression(fields, options);
    const dates = cronExpression.take(3);
    expect(dates.length).toBe(3);
  });

  test('should take a specified number of steps backward', () => {
    const cronExpression = new CronExpression(fields, options);
    const dates = cronExpression.take(-3);
    expect(dates.length).toBe(3);
  });

  test.each([2.5, -2.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'should reject a non-integer take limit (%s) instead of rounding it or looping forever',
    (limit) => {
      const cronExpression = new CronExpression(fields, options);
      expect(() => cronExpression.take(limit)).toThrow('take limit must be a finite integer');
    },
  );

  test('should reset the current date to a new date', () => {
    const cronExpression = new CronExpression(fields, options);
    const newDate = new Date('2023-01-01T00:00:00Z');

    let nextDate = cronExpression.next().toISOString();
    expect(nextDate).toBe('2023-01-08T00:00:00.000Z');

    cronExpression.reset(newDate);
    nextDate = cronExpression.next().toISOString();
    expect(nextDate).toBe('2023-01-08T00:00:00.000Z');
  });

  test('should reset to startDate when no currentDate was provided', () => {
    const cronExpression = CronExpressionParser.parse('0 9 * * *', {
      tz: 'America/New_York',
      startDate: '2024-03-09T05:00:00Z',
      endDate: '2024-03-12T04:00:00Z',
    });

    expect(cronExpression.take(2).map((date) => date.toISOString())).toEqual([
      '2024-03-09T14:00:00.000Z',
      '2024-03-10T13:00:00.000Z',
    ]);
    cronExpression.reset();
    expect(cronExpression.next().toISOString()).toBe('2024-03-09T14:00:00.000Z');
  });

  test('should reset to the clamped initial currentDate', () => {
    const cronExpression = CronExpressionParser.parse('0 9 * * *', {
      tz: 'UTC',
      currentDate: '2024-03-01T00:00:00Z',
      startDate: '2024-03-09T00:00:00Z',
    });

    expect(cronExpression.next().toISOString()).toBe('2024-03-09T09:00:00.000Z');
    cronExpression.reset(new Date('2024-03-11T00:00:00Z'));
    expect(cronExpression.next().toISOString()).toBe('2024-03-11T09:00:00.000Z');
    cronExpression.reset();
    expect(cronExpression.next().toISOString()).toBe('2024-03-09T09:00:00.000Z');
  });

  test('should preserve timezone after reset (issue #406)', () => {
    // Regression test: reset() was silently dropping the tz from parse() options,
    // causing subsequent next()/prev() to evaluate cron fields in the host's
    // system local timezone instead of the originally-configured one.
    const cron = '0 9,12,15,18 * * 1-5';
    const tz = 'Australia/Melbourne';

    const it = CronExpressionParser.parse(cron, { tz, currentDate: '2026-05-06T00:00:00.000Z' });

    const first = it.next().toDate();
    // Melbourne is UTC+10 in May, so 2026-05-06T00:00:00Z = 10:00 Melbourne.
    // Next match is 12:00 Melbourne = 02:00 UTC.
    expect(first.toISOString()).toBe('2026-05-06T02:00:00.000Z');

    it.reset(first);
    const second = it.next().toDate();
    // After reset, next() should still be anchored in Australia/Melbourne.
    // 15:00 Melbourne = 05:00 UTC.
    expect(second.toISOString()).toBe('2026-05-06T05:00:00.000Z');
  });

  test('should preserve timezone after reset with explicit new date (issue #406)', () => {
    const cron = '0 9,12,15,18 * * 1-5';
    const tz = 'America/New_York';

    const it = CronExpressionParser.parse(cron, { tz, currentDate: '2026-05-06T00:00:00.000Z' });

    // Skip ahead to a specific date (May 7 is Thursday)
    it.reset(new Date('2026-05-07T00:00:00.000Z'));
    const next = it.next().toDate();
    // Late May NY is UTC-4 (EDT), so 9 AM NY = 13:00 UTC.
    expect(next.toISOString()).toBe('2026-05-07T13:00:00.000Z');
  });

  test('should return the string representation of the cron expression', () => {
    const cronExpression = new CronExpression(fields, options);
    expect(cronExpression.toString()).toBe('0 0 0 1 1 0');
  });

  test('should set milliseconds to 0 on next scheduled date (issue #363)', () => {
    const cronExpression = CronExpressionParser.parse('* * * * *', {
      currentDate: '2020-03-06T10:02:01.002Z',
    });
    const nextDate = cronExpression.next();
    expect(nextDate.toISOString()).toBe('2020-03-06T10:03:00.000Z');
  });

  test('should set milliseconds to 0 on previous scheduled date (issue #363)', () => {
    const cronExpression = CronExpressionParser.parse('* * * * *', {
      currentDate: '2020-03-06T10:02:01.002Z',
    });
    const prevDate = cronExpression.prev();
    expect(prevDate.toISOString()).toBe('2020-03-06T10:02:00.000Z');
  });

  describe('iteration jump flows', () => {
    let spy: jest.SpyInstance | undefined;

    afterEach(() => {
      spy?.mockRestore();
    });

    test('jumps to next allowed second without stepping via applyDateOperation()', () => {
      const interval = CronExpressionParser.parse('10,20 * * * * *', {
        currentDate: new Date('2023-01-01T00:00:12.000Z'),
      });

      spy = jest.spyOn(CronDate.prototype, 'applyDateOperation');
      const next = interval.next();
      expect(next.toISOString()).toBe('2023-01-01T00:00:20.000Z');
      expect(spy).not.toHaveBeenCalled();
    });

    test('jumps to previous allowed second without stepping via applyDateOperation()', () => {
      const interval = CronExpressionParser.parse('10,20 * * * * *', {
        currentDate: new Date('2023-01-01T00:00:18.000Z'),
      });

      spy = jest.spyOn(CronDate.prototype, 'applyDateOperation');
      const prev = interval.prev();
      expect(prev.toISOString()).toBe('2023-01-01T00:00:10.000Z');
      expect(spy).not.toHaveBeenCalled();
    });

    test('jumps to next allowed minute and resets seconds to minimum allowed', () => {
      const interval = CronExpressionParser.parse('0 10,20 * * * *', {
        currentDate: new Date('2023-01-01T00:12:30.000Z'),
      });

      spy = jest.spyOn(CronDate.prototype, 'applyDateOperation');
      const next = interval.next();
      expect(next.toISOString()).toBe('2023-01-01T00:20:00.000Z');
      expect(spy).not.toHaveBeenCalled();
    });

    test('when there is no later allowed minute, rolls to next hour then sets minute/second', () => {
      const interval = CronExpressionParser.parse('0 10 * * * *', {
        currentDate: new Date('2023-01-01T00:59:30.000Z'),
      });

      spy = jest.spyOn(CronDate.prototype, 'applyDateOperation');
      const next = interval.next();
      expect(next.toISOString()).toBe('2023-01-01T01:10:00.000Z');
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0][1]).toBe(TimeUnit.Hour);
    });

    test('when past the last scheduled hour for the day, jumps a full day first', () => {
      const interval = CronExpressionParser.parse('0 0 9 * * *', {
        currentDate: new Date('2023-01-01T10:00:00.000Z'),
      });

      spy = jest.spyOn(CronDate.prototype, 'applyDateOperation');
      const next = interval.next();
      expect(next.toISOString()).toBe('2023-01-02T09:00:00.000Z');
      expect(spy.mock.calls.filter((c) => c[1] === TimeUnit.Day)).toHaveLength(1);
      expect(spy.mock.calls.filter((c) => c[1] === TimeUnit.Hour)).toHaveLength(0);
    });

    test('jumps to next allowed hour without stepping via applyDateOperation()', () => {
      const interval = CronExpressionParser.parse('0 0 5,10 * * *', {
        currentDate: new Date('2023-01-01T06:00:00.000Z'),
      });

      spy = jest.spyOn(CronDate.prototype, 'applyDateOperation');
      const next = interval.next();
      expect(next.toISOString()).toBe('2023-01-01T10:00:00.000Z');
      expect(spy).not.toHaveBeenCalled();
    });

    test('skips non-scheduled months instead of crawling day-by-day for sparse day-restricted schedules', () => {
      const interval = CronExpressionParser.parse('0 0 * 2 3#5', {
        currentDate: new Date('2021-01-01T00:00:00.000Z'),
        tz: 'UTC',
      });

      spy = jest.spyOn(CronDate.prototype, 'applyDateOperation');
      expect(interval.next().toISOString()).toBe('2040-02-29T00:00:00.000Z');
      expect(spy.mock.calls.some((c) => c[1] === TimeUnit.Month)).toBe(true);
      expect(interval.next().toISOString()).toBe('2068-02-29T00:00:00.000Z');
    });

    test('does not exhaust the loop limit when the next match is decades away', () => {
      const interval = CronExpressionParser.parse('0 0 * 2 3#5', {
        currentDate: new Date('2040-03-01T00:00:00.000Z'),
        tz: 'UTC',
      });

      expect(interval.next().toISOString()).toBe('2068-02-29T00:00:00.000Z');
    });

    test('skips non-scheduled months when iterating backwards for sparse day-restricted schedules', () => {
      const interval = CronExpressionParser.parse('0 0 * 2 3#5', {
        currentDate: new Date('2021-02-27T12:00:00.000Z'),
        tz: 'UTC',
      });

      expect(interval.prev().toISOString()).toBe('2012-02-29T00:00:00.000Z');
      expect(interval.prev().toISOString()).toBe('1984-02-29T00:00:00.000Z');
    });
  });

  describe('iteration exclusivity', () => {
    test('when currentDate is exactly on a schedule, returns the next occurrence', () => {
      const interval = CronExpressionParser.parse('0 0 9 * * *', {
        currentDate: new Date('2023-01-01T09:00:00.000Z'),
      });
      expect(interval.next().toISOString()).toBe('2023-01-02T09:00:00.000Z');
    });

    test('when currentDate is exactly on a schedule, returns the previous occurrence', () => {
      const interval = CronExpressionParser.parse('0 0 9 * * *', {
        currentDate: new Date('2023-01-01T09:00:00.000Z'),
      });
      expect(interval.prev().toISOString()).toBe('2022-12-31T09:00:00.000Z');
    });
  });

  describe('next schedule bounds validation', () => {
    test('should use startDate as currentDate when currentDate is not provided', () => {
      const cronExpression = new CronExpression(fields, {
        startDate: '2022-01-01T00:00:00Z',
      });

      const nextDate = cronExpression.next();
      expect(nextDate.toISOString()).toBe('2022-01-02T00:00:00.000Z');
    });

    test('should clamp currentDate to startDate when currentDate is before startDate', () => {
      const cronExpression = new CronExpression(fields, {
        currentDate: '2021-01-01T00:00:00Z',
        startDate: '2022-01-01T00:00:00Z',
      });

      const nextDate = cronExpression.next();
      expect(nextDate.toISOString()).toBe('2022-01-02T00:00:00.000Z');
    });

    test('should clamp currentDate to endDate when currentDate is after endDate', () => {
      const cronExpression = new CronExpression(fields, {
        currentDate: '2023-01-01T00:00:00Z',
        endDate: '2022-01-01T00:00:00Z',
      });

      const prevDate = cronExpression.prev();
      expect(prevDate.toISOString()).toBe('2021-01-31T00:00:00.000Z');
    });

    test('should clamp the default current date to endDate when endDate is in the past', () => {
      const cronExpression = new CronExpression(fields, { endDate: '2022-01-01T00:00:00Z' });

      expect(cronExpression.hasNext()).toBe(false);
      expect(cronExpression.hasPrev()).toBe(true);
      expect(cronExpression.prev().toISOString()).toBe('2021-01-31T00:00:00.000Z');

      cronExpression.reset();
      expect(cronExpression.prev().toISOString()).toBe('2021-01-31T00:00:00.000Z');
    });

    test('should retain the current date when it is within the bounds', () => {
      const cronExpression = new CronExpression(fields, {
        ...options,
        currentDate: '2023-01-01T00:00:00Z',
        startDate: '2022-01-01T00:00:00Z',
        endDate: '2024-01-01T00:00:00Z',
      });
      expect(() => cronExpression.next()).not.toThrow();
      expect(() => cronExpression.prev()).not.toThrow();
    });

    test('should throw an error if the current date is after end date', () => {
      const cronExpression = new CronExpression(fields, {
        ...options,
        currentDate: '2022-01-01T00:00:00Z',
        endDate: '2022-01-01T00:00:00Z',
      });

      expect(() => cronExpression.next()).toThrow(TIME_SPAN_OUT_OF_BOUNDS_ERROR_MESSAGE);
    });

    test('should throw an error if the current date is before start date', () => {
      const cronExpression = new CronExpression(fields, {
        ...options,
        currentDate: '2022-01-01T00:00:00Z',
        startDate: '2022-01-01T00:00:00Z',
      });
      expect(() => cronExpression.prev()).toThrow(TIME_SPAN_OUT_OF_BOUNDS_ERROR_MESSAGE);
    });

    test('should throw when the previous occurrence would land inside a sub-second start date', () => {
      const cronExpression = CronExpressionParser.parse('* * * * * *', {
        currentDate: new Date('2025-01-01T10:00:05.500Z'),
        startDate: new Date('2025-01-01T10:00:05.200Z'),
        tz: 'UTC',
      });
      expect(() => cronExpression.prev()).toThrow(TIME_SPAN_OUT_OF_BOUNDS_ERROR_MESSAGE);
    });

    test('should throw when no occurrence exists within the loop limit', () => {
      // An expression that can never match is rejected when it is parsed, so
      // keep the date from advancing to make sure iteration still stops at the
      // loop limit instead of running forever or returning a bogus date.
      const cronExpression = CronExpressionParser.parse('0 0 0 1 1 *', {
        currentDate: '2024-06-01T00:00:00Z',
        tz: 'UTC',
      });
      const spy = jest.spyOn(CronDate.prototype, 'applyDateOperation').mockImplementation(() => undefined);
      try {
        expect(() => cronExpression.next()).toThrow(LOOPS_LIMIT_EXCEEDED_ERROR_MESSAGE);
      } finally {
        spy.mockRestore();
      }
    });
  });

  test('returns an occurrence on the end date when the current date carries milliseconds', () => {
    const interval = CronExpressionParser.parse('*/1 * * * * *', {
      currentDate: new Date('2025-01-01T00:00:09.151Z'),
      endDate: new Date('2025-01-01T00:00:10.000Z'),
      tz: 'UTC',
    });
    expect(interval.next().toISOString()).toBe('2025-01-01T00:00:10.000Z');
  });

  test('keeps interleaved forward and backward iteration anchored to the last result', () => {
    const interval = CronExpressionParser.parse('*/5 * * * *', {
      currentDate: new Date('2025-01-01T12:02:00.000Z'),
      tz: 'UTC',
    });
    expect(interval.next().toISOString()).toBe('2025-01-01T12:05:00.000Z');
    expect(interval.next().toISOString()).toBe('2025-01-01T12:10:00.000Z');
    expect(interval.prev().toISOString()).toBe('2025-01-01T12:05:00.000Z');
    expect(interval.next().toISOString()).toBe('2025-01-01T12:10:00.000Z');
  });

  describe('stringify', () => {
    test('stringify cron expression all stars no seconds 0 * * * * *', () => {
      const expected = '0 * * * * *';
      const interval = CronExpressionParser.parse('* * * * *', {});
      let str = interval.stringify(true);
      expect(str).toEqual(expected);
      str = CronExpression.fieldsToExpression(interval.fields).stringify(true);
      expect(str).toEqual(expected); // `expected: ${expected}, actual: ${str}`;
    });

    test('stringify cron expression all stars no seconds (discard seconds)', () => {
      const expected = '* * * * *';
      const interval = CronExpressionParser.parse('* * * * *', {});
      let str = interval.stringify();
      expect(str).toEqual(expected);
      str = CronExpression.fieldsToExpression(interval.fields).stringify();
      expect(str).toEqual(expected);
    });

    test('stringify cron expression all stars with seconds', () => {
      const expected = '* * * * * *';
      const interval = CronExpressionParser.parse('* * * * * *', {});
      let str = interval.stringify(true);
      expect(str).toEqual(expected);
      str = CronExpression.fieldsToExpression(interval.fields).stringify(true);
      expect(str).toEqual(expected);
    });

    test('stringify cron expression all stars with seconds (discard seconds)', () => {
      const expected = '* * * * *';
      const interval = CronExpressionParser.parse('* * * * * *', {});
      let str = interval.stringify();
      expect(str).toEqual(expected);
      str = CronExpression.fieldsToExpression(interval.fields).stringify();
      expect(str).toEqual(expected);
    });

    test('stringify cron expression', () => {
      const expected = '0 1,2,4-10,20-35/5,57 * * * *';
      const interval = CronExpressionParser.parse('1,2,4-10,20-35/5,57 * * * *', {});
      let str = interval.stringify(true);
      expect(str).toEqual(expected);
      str = CronExpression.fieldsToExpression(interval.fields).stringify(true);
      expect(str).toEqual(expected);
    });

    test('stringify cron expression (discard seconds)', () => {
      const expected = '1,2,4-10,20-35/5,57 * * * *';
      const interval = CronExpressionParser.parse('1,2,4-10,20-35/5,57 * * * *', {});
      let str = interval.stringify();
      expect(str).toEqual(expected);
      str = CronExpression.fieldsToExpression(interval.fields).stringify();
      expect(str).toEqual(expected);
    });

    test('stringify cron expression with star range step', () => {
      const expected = '0 */5 */2 1-31 * *';
      const interval = CronExpressionParser.parse('*/5 */2 */1 * *', {});
      let str = interval.stringify(true);
      expect(str).toEqual(expected);
      str = CronExpression.fieldsToExpression(interval.fields).stringify(true);
      expect(str).toEqual(expected);
    });

    test('stringify cron expression with multiple values and retain original value', () => {
      const expected = '0 * * * * 1,3,5';
      const interval = CronExpressionParser.parse('* * * * 1,3,5', {});
      let str = interval.stringify(true);
      expect(str).toEqual(expected);
      str = CronExpression.fieldsToExpression(interval.fields).stringify(true);
      expect(str).toEqual(expected);
    });

    test('correctly stringify cron expression * * * * 0,2,4 and convert value to range step', () => {
      const expected = '0 * * * * 0-4/2';
      const interval = CronExpressionParser.parse('* * * * 0,2,4', {});
      let str = interval.stringify(true);
      expect(str).toEqual(expected);
      str = CronExpression.fieldsToExpression(interval.fields).stringify(true);
      expect(str).toEqual(expected);
    });

    test('correctly stringify cron expression * * * * 0,2,4,6 convert value to */2 step', () => {
      const expected = '0 * * * * */2';
      const interval = CronExpressionParser.parse('* * * * 0,2,4,6', {});
      let str = interval.stringify(true);
      expect(str).toEqual(expected);
      str = CronExpression.fieldsToExpression(interval.fields).stringify(true);
      expect(str).toEqual(expected);
    });

    test('correctly stringify cron expression * * * * */2', () => {
      const expected = '0 * * * * */2';
      const interval = CronExpressionParser.parse('* * * * */2', {});
      let str = interval.stringify(true);
      expect(str).toEqual(expected);
      str = CronExpression.fieldsToExpression(interval.fields).stringify(true);
      expect(str).toEqual(expected);
    });

    test('stringify cron expression with star range step (discard seconds)', () => {
      const expected = '*/5 */2 1-31 * *';
      const interval = CronExpressionParser.parse('*/5 */2 */1 * *', {});
      let str = interval.stringify();
      expect(str).toEqual(expected);
      str = CronExpression.fieldsToExpression(interval.fields).stringify();
      expect(str).toEqual(expected);
    });

    test('stringify cron expression with semi range step', () => {
      const expected = '0 5-55/5 * * * *';
      const interval = CronExpressionParser.parse('5/5 * * * *', {});
      let str = interval.stringify(true);
      expect(str).toEqual(expected);
      str = CronExpression.fieldsToExpression(interval.fields).stringify(true);
      expect(str).toEqual(expected);
    });

    test('stringify cron expression with semi range step (discard seconds)', () => {
      const expected = '5-55/5 * * * *';
      const interval = CronExpressionParser.parse('5/5 * * * *', {});
      let str = interval.stringify();
      expect(str).toEqual(expected);
      str = CronExpression.fieldsToExpression(interval.fields).stringify();
      expect(str).toEqual(expected);
    });

    // https://github.com/harrisiirak/cron-parser/issues/279
    // A stepped range whose end coincides with `max - step + 1` must keep its
    // explicit range bounds. Emitting the bare `start/step` shorthand produces a
    // non-standard expression (crontab(5) only allows `*/step` or `first-last/step`)
    // that other parsers reject when `start` is not the field minimum.
    test('stringify keeps explicit range bounds for stepped ranges not starting at min', () => {
      // All inputs are five-field expressions, so `stringify()` (no seconds) is used.
      const cases: [string, string][] = [
        ['0 6-18/6 * * *', '0 6-18/6 * * *'], // hours 6,12,18 (end === max - step + 1)
        ['0 3,6,9,12,15,18,21 * * *', '0 3-21/3 * * *'], // produced invalid "3/3" before
        ['0 0 2/2 * *', '0 0 2-30/2 * *'], // day-of-month 2,4,...,30
      ];
      for (const [input, expected] of cases) {
        const stringified = CronExpressionParser.parse(input).stringify();
        expect(stringified).toEqual(expected);
        // Re-parsing the output and stringifying again must be stable (round-trips
        // to the same expression), proving no value information was lost.
        expect(CronExpressionParser.parse(stringified).stringify()).toEqual(expected);
      }
    });

    test('stringify cron expression with L', () => {
      const expected = '0 * * 1,4-10,L * *';
      const interval = CronExpressionParser.parse('* * 1,4-10,L * *', {});
      let str = interval.stringify(true);
      expect(str).toEqual(expected);
      str = CronExpression.fieldsToExpression(interval.fields).stringify(true);
      expect(str).toEqual(expected);
    });

    test('stringify cron expression with L (discard seconds)', () => {
      const expected = '* * 1,4-10,L * *';
      const interval = CronExpressionParser.parse('* * 1,4-10,L * *', {});
      let str = interval.stringify();
      expect(str).toEqual(expected);
      str = CronExpression.fieldsToExpression(interval.fields).stringify();
      expect(str).toEqual(expected);
    });

    test('stringify cron expression with weekday L', () => {
      const expected = '0 0 0 * * 1L';
      const interval = CronExpressionParser.parse(expected, {});
      let str = interval.stringify(true);
      expect(str).toEqual(expected);
      str = CronExpression.fieldsToExpression(interval.fields).stringify(true);
      expect(str).toEqual(expected);
    });

    test('stringify cron expression with multiple weekday, one of them with an L', () => {
      const expected = '0 0 0 * * 4,6L';
      const interval = CronExpressionParser.parse(expected, {});
      let str = interval.stringify(true);
      expect(str).toEqual(expected);
      str = CronExpression.fieldsToExpression(interval.fields).stringify(true);
      expect(str).toEqual(expected);
    });

    test('stringify cron expression with multiple weekday, two of them with an L', () => {
      const expected = '0 0 0 * * 1L,5L';
      const interval = CronExpressionParser.parse(expected, {});
      let str = interval.stringify(true);
      expect(str).toEqual(expected);
      str = CronExpression.fieldsToExpression(interval.fields).stringify(true);
      expect(str).toEqual(expected);
    });

    test('stringify cron expression with day of week #', () => {
      const expressions: string[] = [];
      for (let week = 1; week <= 5; week++) {
        for (let day = 0; day <= 6; day++) {
          expressions.push(`* * * * * ${day}#${week}`);
        }
      }

      for (const expression of expressions) {
        const interval = CronExpressionParser.parse(expression, {});
        const str = interval.stringify(true);
        expect(str).toEqual(expression);
      }
    });

    test('stringify cron expression with ?', () => {
      const expected = '? ? * * ?';
      const interval = CronExpressionParser.parse(expected, {});
      const str = interval.stringify();
      expect(str).toEqual(expected);
    });

    test('stringify cron expression with wildcard day of month and single month value', () => {
      const expected = '* * * 4 *';
      const interval = CronExpressionParser.parse(expected, {});
      const str = interval.stringify();
      expect(str).toEqual(expected);
    });

    test('stringify cron expression with wildcard day of month and month range', () => {
      const expected = '* * * 4-6 *';
      const interval = CronExpressionParser.parse(expected, {});
      const str = interval.stringify();
      expect(str).toEqual(expected);
    });

    test('stringify cron expression with day of month range and single month value', () => {
      const expected = '* * 1-25 4 *';
      const interval = CronExpressionParser.parse(expected, {});
      const str = interval.stringify();
      expect(str).toEqual(expected);
    });

    test('stringify from fields out of order', () => {
      const expected = '1-5 1 1 1 1 1';
      const str = CronExpression.fieldsToExpression(
        new CronFieldCollection({
          second: new CronSecond([5, 2, 1, 4, 3]),
          minute: new CronMinute([1]),
          hour: new CronHour([1]),
          month: new CronMonth([1]),
          dayOfMonth: new CronDayOfMonth([1]),
          dayOfWeek: new CronDayOfWeek([1]),
        }),
      ).stringify(true);
      expect(str).toEqual(expected);
    });

    test('stringify from fields out of order (discard seconds)', () => {
      const expected = '1 1 1 1 1';
      const str = CronExpression.fieldsToExpression(
        new CronFieldCollection({
          second: new CronSecond([5, 2, 1, 4, 3]),
          minute: new CronMinute([1]),
          hour: new CronHour([1]),
          month: new CronMonth([1]),
          dayOfMonth: new CronDayOfMonth([1]),
          dayOfWeek: new CronDayOfWeek([1]),
        }),
      ).stringify();
      expect(str).toEqual(expected);
    });

    test('stringify cron expression with extended day of week range (0,7)', () => {
      const interval = CronExpressionParser.parse('* * * * *');

      let str = CronExpression.fieldsToExpression(
        new CronFieldCollection({
          second: interval.fields.second,
          minute: interval.fields.minute,
          hour: interval.fields.hour,
          month: interval.fields.month,
          dayOfMonth: interval.fields.dayOfMonth,
          dayOfWeek: new CronDayOfWeek([0, 1, 2, 3, 4, 5, 6]),
        }),
      ).stringify();
      expect(str).toEqual('* * * * 0-6');

      str = CronExpression.fieldsToExpression(
        new CronFieldCollection({
          second: interval.fields.second,
          minute: interval.fields.minute,
          hour: interval.fields.hour,
          month: interval.fields.month,
          dayOfMonth: interval.fields.dayOfMonth,
          dayOfWeek: new CronDayOfWeek([0, 1, 2, 3, 4, 5, 6, 7]),
        }),
      ).stringify();
      expect(str).toEqual('* * * * *');
    });

    test('stringify day of week that covers the whole week without collapsing it', () => {
      expect(CronExpressionParser.parse('0 0 16 * 0-6').stringify()).toEqual('0 0 16 * 0-6');
      expect(CronExpressionParser.parse('0 0 16 * 0-7').stringify()).toEqual('0 0 16 * 0-6');
      expect(CronExpressionParser.parse('0 0 16 * */1').stringify()).toEqual('0 0 16 * 0-6');
    });

    test('stringify day of week with 7 and an L writes Sunday once', () => {
      expect(CronExpressionParser.parse('0 0 * * 4-7,3L').stringify()).toEqual('0 0 * * 0,4-6,3L');
      expect(CronExpressionParser.parse('0 0 * * 1/3,3L').stringify()).toEqual('0 0 * * 0,1,4,3L');
      expect(CronExpressionParser.parse('0 0 * * */7,5L').stringify()).toEqual('0 0 * * 0,5L');
      expect(CronExpressionParser.parse('0 0 * * 6-7,7L').stringify()).toEqual('0 0 * * 0,6,7L');
    });

    test('parsing a day of week with 7 and an L from its own rendered form keeps the schedule', () => {
      const options = { currentDate: new Date('2026-01-01T00:00:00Z'), tz: 'UTC' };
      const expression = CronExpressionParser.parse('0 0 * * 4-7,3L', options);
      const reparsed = CronExpressionParser.parse(expression.stringify(), options);
      expect(reparsed.take(20).map((date) => date.toISOString())).toEqual(
        expression.take(20).map((date) => date.toISOString()),
      );
    });

    test('stringify day of month that covers the whole month without collapsing it', () => {
      expect(CronExpressionParser.parse('0 0 1-31 * 5').stringify()).toEqual('0 0 1-31 * 5');
    });

    test('stringify day field written as a wildcard collapses it', () => {
      expect(CronExpressionParser.parse('0 0 16 * *').stringify()).toEqual('0 0 16 * *');
      expect(CronExpressionParser.parse('0 0 * * 5').stringify()).toEqual('0 0 * * 5');
    });

    test('stringify question mark day of week is unchanged', () => {
      expect(CronExpressionParser.parse('0 0 16 * ?').stringify()).toEqual('0 0 16 * ?');
    });

    test('parsing an expression from its own rendered form keeps the schedule', () => {
      const options = { currentDate: new Date('2026-01-01T00:00:00Z'), tz: 'UTC' };
      const expression = CronExpressionParser.parse('0 0 16 * 0-6', options);
      const reparsed = CronExpressionParser.parse(expression.stringify(), options);
      expect(reparsed.take(5).map((date) => date.toISOString())).toEqual(
        expression.take(5).map((date) => date.toISOString()),
      );
    });

    test('throw validation error - missing field (seconds)', () => {
      const input = <CronFields>{
        minute: new CronMinute([1]),
        hour: new CronHour([1]),
        month: new CronMonth([1]),
        dayOfMonth: new CronDayOfMonth([1]),
        dayOfWeek: new CronDayOfWeek([1]),
      };
      expect(() => CronExpression.fieldsToExpression(new CronFieldCollection(input))).toThrow(
        'Validation error, Field second is missing',
      );
    });
  });

  describe('includesDate', () => {
    test('should check if the cron expression includes a given date', () => {
      const cronExpression = new CronExpression(fields, options);
      expect(cronExpression.includesDate(new Date('2023-01-01T00:00:00.000Z'))).toBeTruthy();
      expect(cronExpression.includesDate(new Date('2024-01-01T00:00:00.000Z'))).toBeTruthy();
      expect(cronExpression.includesDate(new Date('2024-02-01T00:00:00.000Z'))).toBeFalsy();
    });

    test('should accept only the first occurrence of a time repeated by a fall-back', () => {
      const berlin = CronExpressionParser.parse('0 30 2,3 * * *', { tz: 'Europe/Berlin' });
      expect(berlin.includesDate(new Date('2025-10-26T00:30:00Z'))).toBeTruthy();
      expect(berlin.includesDate(new Date('2025-10-26T01:30:00Z'))).toBeFalsy();
      expect(berlin.includesDate(new Date('2025-10-26T02:30:00Z'))).toBeTruthy();

      const lordHowe = CronExpressionParser.parse('0 45 1 * * *', { tz: 'Australia/Lord_Howe' });
      expect(lordHowe.includesDate(new Date('2025-04-05T14:45:00Z'))).toBeTruthy();
      expect(lordHowe.includesDate(new Date('2025-04-05T15:15:00Z'))).toBeFalsy();

      const troll = CronExpressionParser.parse('0 30 2 * * *', { tz: 'Antarctica/Troll' });
      expect(troll.includesDate(new Date('2025-10-26T00:30:00Z'))).toBeTruthy();
      expect(troll.includesDate(new Date('2025-10-26T02:30:00Z'))).toBeFalsy();
    });

    test.each([
      ['Europe/Berlin', '0 30 * * * *', '2025-10-26T00:30:00Z', '2025-10-26T01:30:00Z'],
      ['Australia/Lord_Howe', '0 45 * * * *', '2025-04-05T14:45:00Z', '2025-04-05T15:15:00Z'],
      ['Antarctica/Troll', '0 30 * * * *', '2025-10-26T00:30:00Z', '2025-10-26T02:30:00Z'],
    ])(
      'should accept both occurrences of a repeated time when every hour is scheduled - %s',
      (tz, expression, first, second) => {
        const cronExpression = CronExpressionParser.parse(expression, { tz });
        expect(cronExpression.includesDate(new Date(first))).toBeTruthy();
        expect(cronExpression.includesDate(new Date(second))).toBeTruthy();
      },
    );

    test('should support last weekday of month', () => {
      const cronExpression = CronExpressionParser.parse('0 0 0 * * 1L', {
        currentDate: new Date('2023-01-01T00:00:00Z'),
      });

      expect(cronExpression.includesDate(new Date('2023-01-30T00:00:00Z'))).toBeTruthy();
      expect(cronExpression.includesDate(new Date('2023-01-23T00:00:00Z'))).toBeFalsy();
      expect(cronExpression.includesDate(new Date('2023-01-31T00:00:00Z'))).toBeFalsy();
    });

    test('should support nth day of week', () => {
      const cronExpression = CronExpressionParser.parse('0 0 0 * * 1#3', {
        currentDate: new Date('2023-01-01T00:00:00Z'),
      });

      expect(cronExpression.includesDate(new Date('2023-01-02T00:00:00Z'))).toBeFalsy();
      expect(cronExpression.includesDate(new Date('2023-01-09T00:00:00Z'))).toBeFalsy();
      expect(cronExpression.includesDate(new Date('2023-01-16T00:00:00Z'))).toBeTruthy();
      expect(cronExpression.includesDate(new Date('2023-01-23T00:00:00Z'))).toBeFalsy();
    });

    test('honors day of month when combined with an nth day of week', () => {
      // Day of month 8 OR the 3rd Friday of the month.
      const cronExpression = CronExpressionParser.parse('0 0 0 8 * 5#3', { tz: 'UTC' });

      expect(cronExpression.includesDate(new Date('2024-01-08T00:00:00.000Z'))).toBeTruthy();
      expect(cronExpression.includesDate(new Date('2024-01-19T00:00:00.000Z'))).toBeTruthy();
      expect(cronExpression.includesDate(new Date('2024-01-12T00:00:00.000Z'))).toBeFalsy();
    });
  });

  describe('DST handling - America/Nuuk (change late in the evening)', () => {
    test('should not skip the run on the day before a change at 23:00', () => {
      const expression = '0 12 * * *';
      let date = new Date('2024-03-30T01:00:00Z');
      const results: string[] = [];
      for (let i = 0; i < 3; i++) {
        date = CronExpressionParser.parse(expression, { currentDate: date, tz: 'America/Nuuk' }).next().toDate();
        results.push(date.toISOString());
      }
      expect(results).toEqual(['2024-03-30T14:00:00.000Z', '2024-03-31T13:00:00.000Z', '2024-04-01T13:00:00.000Z']);
    });
  });

  describe('DST handling - America/Nuuk (prev() across a change late in the evening)', () => {
    // On 2024-03-30 the clock jumps from 23:00 (-02:00) to 00:00 (-01:00) on 31 March.
    test.each([
      ['0 12 30 * *', '2024-04-01T00:30:00Z'],
      ['0 12 * * 6', '2024-04-01T00:30:00Z'],
      ['0 12 29,30 * *', '2024-04-01T00:10:00Z'],
    ])('should find the run on 30 March for %s', (expression, currentDate) => {
      const interval = CronExpressionParser.parse(expression, { currentDate, tz: 'America/Nuuk' });
      expect(interval.prev().toISOString()).toBe('2024-03-30T14:00:00.000Z');
    });

    test('should step back from the day after the change to an earlier day', () => {
      const interval = CronExpressionParser.parse('15 3 29,30 * *', {
        currentDate: '2024-04-01T00:30:00Z',
        tz: 'America/Nuuk',
      });
      expect([interval.prev(), interval.prev()].map((date) => date.toISOString())).toEqual([
        '2024-03-30T05:15:00.000Z',
        '2024-03-29T05:15:00.000Z',
      ]);
    });
  });

  describe('DST handling - America/Havana (fall-back at midnight)', () => {
    test('should keep the first copy of a time repeated by a midnight fall-back', () => {
      const interval = CronExpressionParser.parse('30 0 * * *', {
        currentDate: new Date('2025-11-01T16:00:00Z'),
        tz: 'America/Havana',
      });
      expect(interval.next().toDate().toISOString()).toBe('2025-11-02T04:30:00.000Z');
    });
  });

  describe('DST handling - prev() across partial-hour spring-forward gaps', () => {
    // Pacific/Chatham jumps from 02:45 (+12:45) to 03:45 (+13:45) on 2026-09-27.
    test.each([
      ['0 0 * * *', '2026-09-27T00:00:00Z', '2026-09-26T11:15:00.000Z'],
      ['30 2 * * *', '2026-09-27T00:00:00Z', '2026-09-26T13:45:00.000Z'],
      ['0 3 * * *', '2026-09-27T00:00:00Z', '2026-09-25T14:15:00.000Z'],
      ['45 2 * * *', '2026-09-27T00:00:00Z', '2026-09-25T14:00:00.000Z'],
    ])('Pacific/Chatham: %s steps back cleanly without looping', (expression, currentDate, expected) => {
      const interval = CronExpressionParser.parse(expression, { currentDate, tz: 'Pacific/Chatham' });
      expect(interval.prev().toISOString()).toBe(expected);
    });

    test('Pacific/Chatham: */20 steps back across the 02:45-03:45 gap without skipping existing minutes', () => {
      const interval = CronExpressionParser.parse('*/20 * * * *', {
        currentDate: '2026-09-26T14:20:00Z',
        tz: 'Pacific/Chatham',
      });
      expect(interval.take(-3).map((d) => d.toISOString())).toEqual([
        '2026-09-26T14:15:00.000Z',
        '2026-09-26T13:55:00.000Z',
        '2026-09-26T13:35:00.000Z',
      ]);
    });

    // Australia/Lord_Howe jumps from 02:00 (+10:30) to 02:30 (+11:00) on 2026-10-04.
    test.each([
      ['0 2 * * *', '2026-10-04T00:00:00Z', '2026-10-02T15:30:00.000Z'],
      ['0,45 1,2 * * *', '2026-10-03T15:35:00Z', '2026-10-03T15:15:00.000Z'],
      ['25,59 1,2 * * *', '2026-10-03T15:35:00Z', '2026-10-03T15:29:00.000Z'],
    ])('Australia/Lord_Howe: %s steps back cleanly without looping', (expression, currentDate, expected) => {
      const interval = CronExpressionParser.parse(expression, { currentDate, tz: 'Australia/Lord_Howe' });
      expect(interval.prev().toISOString()).toBe(expected);
    });

    // Antarctica/Casey jumped from 00:01 (+08:00) to 03:01 (+11:00) on 2020-10-04.
    test('Antarctica/Casey: prev() from the first minute after a three-hour gap finds the last run before it', () => {
      const interval = CronExpressionParser.parse('9,27,44,59 * * * *', {
        currentDate: '2020-10-03T16:01:00Z',
        tz: 'Antarctica/Casey',
      });
      expect(interval.prev().toISOString()).toBe('2020-10-03T15:59:00.000Z');
    });

    // America/Caracas jumped from 02:30 (-04:30) to 03:00 (-04:00) on 2016-05-01.
    test('America/Caracas: prev() does not loop when a schedule minute falls in the truncated end of an hour', () => {
      const skippedOnly = CronExpressionParser.parse('45 2 * * *', {
        currentDate: '2016-05-01T12:00:00Z',
        tz: 'America/Caracas',
      });
      expect(skippedOnly.prev().toISOString()).toBe('2016-04-30T07:15:00.000Z');

      const earlierMinuteInHour = CronExpressionParser.parse('15,45 2 * * *', {
        currentDate: '2016-05-01T12:00:00Z',
        tz: 'America/Caracas',
      });
      expect(earlierMinuteInHour.prev().toISOString()).toBe('2016-05-01T06:45:00.000Z');

      const stepAcross = CronExpressionParser.parse('30 3 * * *', {
        currentDate: '2016-05-01T12:00:00Z',
        tz: 'America/Caracas',
      });
      expect([stepAcross.prev(), stepAcross.prev()].map((d) => d.toISOString())).toEqual([
        '2016-05-01T07:30:00.000Z',
        '2016-04-30T08:00:00.000Z',
      ]);
    });

    // Asia/Pyongyang jumped from 23:30 (+08:30) on 2018-05-04 to 00:00 (+09:00) on 2018-05-05.
    test('Asia/Pyongyang: prev() steps back across a midnight-aligned half-hour spring-forward gap', () => {
      const interval = CronExpressionParser.parse('30 0 * * *', {
        currentDate: '2018-05-05T12:00:00Z',
        tz: 'Asia/Pyongyang',
      });
      expect([interval.prev(), interval.prev()].map((d) => d.toISOString())).toEqual([
        '2018-05-04T15:30:00.000Z',
        '2018-05-03T16:00:00.000Z',
      ]);
    });
  });

  describe('DST handling - Europe/Rome (Spring Forward)', () => {
    const baseOptions = {
      currentDate: new Date('2025-03-29T00:00:00Z'),
      endDate: new Date('2025-03-31T00:00:00Z'),
      tz: 'Europe/Rome',
    };

    const createInterval = (pattern: string) => {
      return CronExpressionParser.parse(pattern, {
        ...baseOptions,
        currentDate: new Date(baseOptions.currentDate.getTime() - 1000),
      });
    };

    test('should handle DST gap (02:30 does not exist)', () => {
      const interval = createInterval('30 2 * * 7');
      expect(interval.hasNext()).toBe(true);
      const next = interval.next().toDate();
      expect(next.toISOString()).toBe('2025-03-30T01:30:00.000Z');
      expect(interval.hasNext()).toBe(false);
    });

    test('should return valid occurrence after DST gap (03:00)', () => {
      const interval = createInterval('0 3 * * 7');
      expect(interval.hasNext()).toBe(true);
      const next = interval.next().toDate();
      expect(next.toISOString()).toBe('2025-03-30T01:00:00.000Z');
    });

    test('should return valid occurrence after DST gap (04:00)', () => {
      const interval = createInterval('0 4 * * 7');
      expect(interval.hasNext()).toBe(true);
      const next = interval.next().toDate();
      expect(next.toISOString()).toBe('2025-03-30T02:00:00.000Z');
    });

    test('should return valid occurrence after DST gap (05:00)', () => {
      const interval = createInterval('0 5 * * 7');
      expect(interval.hasNext()).toBe(true);
      const next = interval.next().toDate();
      expect(next.toISOString()).toBe('2025-03-30T03:00:00.000Z');
    });

    test('should not stop iteration after DST boundary', () => {
      const interval = createInterval('0 5 * * 7');
      const results: string[] = [];
      for (let i = 0; i < 2; i++) {
        if (interval.hasNext()) {
          results.push(interval.next().toDate().toISOString());
        }
      }
      expect(results.length).toBeGreaterThan(0);
      expect(results[0]).toBe('2025-03-30T03:00:00.000Z');
    });

    test('should NOT return undefined after DST gap', () => {
      const interval = CronExpressionParser.parse('0 5 * * 7', {
        currentDate: new Date('2025-03-29T00:00:00Z'),
        endDate: new Date('2025-03-31T00:00:00Z'),
        tz: 'Europe/Rome',
      });
      expect(interval.hasNext()).toBe(true);
      const next = interval.next();
      expect(next.toISOString()).toBe('2025-03-30T03:00:00.000Z');
    });

    test('iterator should remain stable across DST gap', () => {
      const interval = CronExpressionParser.parse('0 * * * 7', {
        currentDate: new Date('2025-03-29T00:00:00Z'),
        endDate: new Date('2025-03-31T00:00:00Z'),
        tz: 'Europe/Rome',
      });
      const results: string[] = [];
      for (let i = 0; i < 10; i++) {
        if (!interval.hasNext()) break;
        results.push(interval.next().toDate().toISOString());
      }
      expect(results).toEqual([
        '2025-03-29T23:00:00.000Z',
        '2025-03-30T00:00:00.000Z',
        '2025-03-30T01:00:00.000Z',
        '2025-03-30T02:00:00.000Z',
        '2025-03-30T03:00:00.000Z',
        '2025-03-30T04:00:00.000Z',
        '2025-03-30T05:00:00.000Z',
        '2025-03-30T06:00:00.000Z',
        '2025-03-30T07:00:00.000Z',
        '2025-03-30T08:00:00.000Z',
      ]);
    });

    test('Europe/Rome vs UTC should differ correctly', () => {
      const rome = CronExpressionParser.parse('0 5 * * 7', {
        currentDate: new Date('2025-03-29T00:00:00Z'),
        endDate: new Date('2025-03-31T00:00:00Z'),
        tz: 'Europe/Rome',
      });
      const utc = CronExpressionParser.parse('0 5 * * 7', {
        currentDate: new Date('2025-03-29T00:00:00Z'),
        endDate: new Date('2025-03-31T00:00:00Z'),
        tz: 'UTC',
      });
      const romeNext = rome.next().toDate();
      const utcNext = utc.next().toDate();
      expect(romeNext.toISOString()).not.toBe(utcNext.toISOString());
    });
  });

  describe('changing direction', () => {
    test('does not skip an hour after going back to the start of it', () => {
      const interval = CronExpressionParser.parse('* 0 12 * * *', { currentDate: '2025-01-01T12:00:00Z', tz: 'UTC' });

      expect(interval.next().toISOString()).toBe('2025-01-01T12:00:01.000Z');
      expect(interval.prev().toISOString()).toBe('2025-01-01T12:00:00.000Z');
      expect(interval.next().toISOString()).toBe('2025-01-01T12:00:01.000Z');
    });
  });
});

describe('CronExpression half hour offset fall back', () => {
  test('does not return a time before the current date', () => {
    const interval = CronExpressionParser.parse('0 2 * * *', { currentDate: '2026-04-04T13:00:00Z', tz: 'Pacific/Chatham' });

    expect(interval.next().toISOString()).toBe('2026-04-05T13:15:00.000Z');
  });
});
