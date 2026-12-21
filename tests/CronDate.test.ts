import { CronDate, DateMathOp, TimeUnit } from '../src/CronDate';

describe('CronDate', () => {
  test('is the last weekday of the month', () => {
    // Last monday of september
    expect(new CronDate(new Date(2021, 8, 27)).isLastWeekdayOfMonth()).toBeTruthy();

    // Second-to-last monday of september
    expect(new CronDate(new Date(2021, 8, 20)).isLastWeekdayOfMonth()).toBeFalsy();

    // Last friday of leap year february
    expect(new CronDate(new Date(2020, 1, 28)).isLastWeekdayOfMonth()).toBeTruthy();

    // Last friday of non-leap year february
    expect(new CronDate(new Date(2021, 1, 26)).isLastWeekdayOfMonth()).toBeTruthy();
  });

  test('treats the number 0 as the Unix epoch', () => {
    expect(new CronDate(0, 'UTC').toISOString()).toBe('1970-01-01T00:00:00.000Z');
  });

  test('addSecond should succeed', () => {
    const date1 = new CronDate(new Date('2021-12-30T00:59:58.000-00:00'), 'UTC');
    date1.addSecond();
    expect(date1.getMonth()).toBe(11);
    expect(date1.getDate()).toBe(30);
    expect(date1.getMinutes()).toBe(59);
    expect(date1.getSeconds()).toBe(59);

    const date2 = new CronDate(new Date('2021-12-31T23:59:59.000-00:00'), 'UTC');
    date2.addSecond();
    expect(date2.getFullYear()).toBe(2022);
    expect(date2.getMonth()).toBe(0);
    expect(date2.getDate()).toBe(1);
    expect(date2.getMinutes()).toBe(0);
    expect(date2.getSeconds()).toBe(0);
  });

  test('addMinute should succeed', () => {
    const date1 = new CronDate(new Date('2021-12-30T00:58:58.000-00:00'), 'UTC');
    date1.addMinute();
    expect(date1.getMonth()).toBe(11);
    expect(date1.getDate()).toBe(30);
    expect(date1.getMinutes()).toBe(59);
    expect(date1.getSeconds()).toBe(0);

    const date2 = new CronDate(new Date('2021-12-31T23:59:59.000-00:00'), 'UTC');
    date2.addMinute();
    expect(date2.getFullYear()).toBe(2022);
    expect(date2.getMonth()).toBe(0);
    expect(date2.getDate()).toBe(1);
    expect(date2.getMinutes()).toBe(0);
    expect(date2.getSeconds()).toBe(0);
  });

  test('addHour should succeed', () => {
    const date1 = new CronDate(new Date('2021-12-30T00:58:58.000-00:00'), 'UTC');
    date1.addHour();
    expect(date1.getMonth()).toBe(11);
    expect(date1.getDate()).toBe(30);
    expect(date1.getHours()).toBe(1);
    expect(date1.getMinutes()).toBe(0);
    expect(date1.getSeconds()).toBe(0);

    const date2 = new CronDate(new Date('2021-12-31T23:59:59.000-00:00'), 'UTC');
    date2.addHour();
    expect(date2.getFullYear()).toBe(2022);
    expect(date2.getMonth()).toBe(0);
    expect(date2.getDate()).toBe(1);
    expect(date2.getHours()).toBe(0);
    expect(date2.getMinutes()).toBe(0);
    expect(date2.getSeconds()).toBe(0);
  });

  test('addDay should succeed', () => {
    const date1 = new CronDate(new Date('2021-12-30T00:58:58.000-00:00'), 'UTC');
    date1.addDay();
    expect(date1.getMonth()).toEqual(11);
    expect(date1.getDate()).toEqual(31);
    expect(date1.getHours()).toEqual(0);
    expect(date1.getMinutes()).toEqual(0);
    expect(date1.getSeconds()).toEqual(0);

    const date2 = new CronDate(new Date('2021-12-31T23:59:59.000-00:00'), 'UTC');
    date2.addDay();
    expect(date2.getFullYear()).toEqual(2022);
    expect(date2.getMonth()).toEqual(0);
    expect(date2.getDate()).toEqual(1);
    expect(date2.getHours()).toEqual(0);
    expect(date2.getMinutes()).toEqual(0);
    expect(date2.getSeconds()).toEqual(0);
  });

  test('addMonth should succeed', () => {
    const date1 = new CronDate(new Date('2021-11-30T00:58:58.000-00:00'), 'UTC');
    date1.addMonth();
    expect(date1.getMonth()).toEqual(11);
    expect(date1.getDate()).toEqual(1);
    expect(date1.getHours()).toEqual(0);
    expect(date1.getMinutes()).toEqual(0);
    expect(date1.getSeconds()).toEqual(0);

    const date2 = new CronDate(new Date('2021-12-31T23:59:59.000-00:00'), 'UTC');
    date2.addMonth();
    expect(date2.getFullYear()).toEqual(2022);
    expect(date2.getMonth()).toEqual(0);
    expect(date2.getDate()).toEqual(1);
    expect(date2.getHours()).toEqual(0);
    expect(date2.getMinutes()).toEqual(0);
    expect(date2.getSeconds()).toEqual(0);
  });

  test('addYear should succeed', () => {
    const date1 = new CronDate(new Date('2021-11-30T00:58:58.000-00:00'), 'UTC');
    date1.addYear();
    expect(date1.getFullYear()).toEqual(2022);
    expect(date1.getMonth()).toEqual(10);
    expect(date1.getDate()).toEqual(30);
    expect(date1.getHours()).toEqual(0);
    expect(date1.getMinutes()).toEqual(58);
    expect(date1.getSeconds()).toEqual(58);

    const date2 = new CronDate(new Date('2020-02-29T23:59:59.000-00:00'), 'UTC');
    date2.addYear();
    expect(date2.getFullYear()).toEqual(2021);
    expect(date2.getMonth()).toEqual(1);
    expect(date2.getDate()).toEqual(28);
    expect(date2.getHours()).toEqual(23);
    expect(date2.getMinutes()).toEqual(59);
    expect(date2.getSeconds()).toEqual(59);
  });

  test('subtractSecond should succeed', () => {
    const date1 = new CronDate(new Date('2020-12-30T00:59:59.000-00:00'), 'UTC');
    date1.subtractSecond();
    expect(date1.getFullYear()).toEqual(2020);
    expect(date1.getMonth()).toEqual(11);
    expect(date1.getDate()).toEqual(30);
    expect(date1.getMinutes()).toEqual(59);
    expect(date1.getSeconds()).toEqual(58);

    const date2 = new CronDate(new Date('2020-01-01T00:00:00.000-00:00'), 'UTC');
    date2.subtractSecond();
    expect(date2.getFullYear()).toEqual(2019);
    expect(date2.getMonth()).toEqual(11);
    expect(date2.getDate()).toEqual(31);
    expect(date2.getMinutes()).toEqual(59);
    expect(date2.getSeconds()).toEqual(59);
  });

  test('subtractMinute should succeed', () => {
    const date1 = new CronDate(new Date('2020-12-30T00:59:59.000-00:00'), 'UTC');
    date1.subtractMinute();
    expect(date1.getFullYear()).toEqual(2020);
    expect(date1.getMonth()).toEqual(11);
    expect(date1.getDate()).toEqual(30);
    expect(date1.getMinutes()).toEqual(58);
    expect(date1.getSeconds()).toEqual(59);

    const date2 = new CronDate(new Date('2020-01-01T00:00:00.000-00:00'), 'UTC');
    date2.subtractMinute();
    expect(date2.getFullYear()).toEqual(2019);
    expect(date2.getMonth()).toEqual(11);
    expect(date2.getDate()).toEqual(31);
    expect(date2.getMinutes()).toEqual(59);
    expect(date2.getSeconds()).toEqual(59);
  });

  test('subtractHour should succeed', () => {
    const date1 = new CronDate(new Date('2020-12-30T01:59:59.000-00:00'), 'UTC');
    date1.subtractHour();
    expect(date1.getFullYear()).toEqual(2020);
    expect(date1.getMonth()).toEqual(11);
    expect(date1.getDate()).toEqual(30);
    expect(date1.getHours()).toEqual(0);
    expect(date1.getMinutes()).toEqual(59);
    expect(date1.getSeconds()).toEqual(59);

    const date2 = new CronDate(new Date('2020-01-01T00:00:00.000-00:00'), 'UTC');
    date2.subtractHour();
    expect(date2.getFullYear()).toEqual(2019);
    expect(date2.getMonth()).toEqual(11);
    expect(date2.getDate()).toEqual(31);
    expect(date2.getHours()).toEqual(23);
    expect(date2.getMinutes()).toEqual(59);
    expect(date2.getSeconds()).toEqual(59);
  });

  test('subtractDay should succeed', () => {
    const date1 = new CronDate(new Date('2020-12-30T01:59:59.000-00:00'), 'UTC');
    date1.subtractDay();
    expect(date1.getFullYear()).toEqual(2020);
    expect(date1.getMonth()).toEqual(11);
    expect(date1.getDate()).toEqual(29);
    expect(date1.getHours()).toEqual(23);
    expect(date1.getMinutes()).toEqual(59);
    expect(date1.getSeconds()).toEqual(59);

    const date2 = new CronDate(new Date('2020-01-01T00:00:00.000-00:00'), 'UTC');
    date2.subtractDay();
    expect(date2.getFullYear()).toEqual(2019);
    expect(date2.getMonth()).toEqual(11);
    expect(date2.getDate()).toEqual(31);
    expect(date2.getHours()).toEqual(23);
    expect(date2.getMinutes()).toEqual(59);
    expect(date2.getSeconds()).toEqual(59);
  });

  test('subtractYear should succeed', () => {
    const date1 = new CronDate(new Date('2020-12-30T01:59:59.000-00:00'), 'UTC');
    date1.subtractYear();
    expect(date1.getFullYear()).toEqual(2019);
    expect(date1.getMonth()).toEqual(11);
    expect(date1.getDate()).toEqual(30);
    expect(date1.getHours()).toEqual(1);
    expect(date1.getMinutes()).toEqual(59);
    expect(date1.getSeconds()).toEqual(59);

    const date2 = new CronDate(new Date('2020-02-29T00:00:00.000-00:00'), 'UTC');
    date2.subtractYear();
    expect(date2.getFullYear()).toEqual(2019);
    expect(date2.getMonth()).toEqual(1);
    expect(date2.getDate()).toEqual(28);
    expect(date2.getHours()).toEqual(0);
    expect(date2.getMinutes()).toEqual(0);
    expect(date2.getSeconds()).toEqual(0);
  });

  test('addSecond advances one second', () => {
    const date1 = new CronDate(new Date('2021-06-15T10:20:30.500-00:00'), 'UTC');
    date1.addSecond();
    expect(date1.getHours()).toEqual(10);
    expect(date1.getMinutes()).toEqual(20);
    expect(date1.getSeconds()).toEqual(31);
  });

  test('subtractMinute from a minute boundary lands on the last second of the previous minute', () => {
    const date1 = new CronDate(new Date('2024-03-10T07:15:00.000-00:00'), 'UTC');
    date1.subtractMinute();
    expect(date1.getHours()).toEqual(7);
    expect(date1.getMinutes()).toEqual(14);
    expect(date1.getSeconds()).toEqual(59);
    expect(date1.getMilliseconds()).toEqual(0);
  });

  test('addMinute in a zone with a sub-minute offset lands on the correct wall-clock second', () => {
    const date1 = new CronDate(new Date(0), 'Africa/Monrovia');
    date1.addMinute();
    expect(date1.getFullYear()).toEqual(1969);
    expect(date1.getMonth()).toEqual(11);
    expect(date1.getDate()).toEqual(31);
    expect(date1.getHours()).toEqual(23);
    expect(date1.getMinutes()).toEqual(16);
    expect(date1.getSeconds()).toEqual(0);
  });

  test('addDay across an ambiguous fall-back midnight returns the later occurrence', () => {
    const date1 = new CronDate(new Date('2024-11-02T16:00:00.000-00:00'), 'America/Havana');
    date1.addDay();
    expect(date1.toISOString()).toEqual('2024-11-03T05:00:00.000Z');
    expect(date1.getUTCOffset()).toEqual(-300);
    expect(date1.getFullYear()).toEqual(2024);
    expect(date1.getMonth()).toEqual(10);
    expect(date1.getDate()).toEqual(3);
    expect(date1.getHours()).toEqual(0);
    expect(date1.getMinutes()).toEqual(0);
    expect(date1.getSeconds()).toEqual(0);
  });

  test('subtractDay from inside a repeated midnight window returns the previous calendar day', () => {
    const date1 = new CronDate(new Date('2024-11-03T05:30:00.000-00:00'), 'America/Havana');
    date1.subtractDay();
    expect(date1.getFullYear()).toEqual(2024);
    expect(date1.getMonth()).toEqual(10);
    expect(date1.getDate()).toEqual(2);
    expect(date1.getHours()).toEqual(23);
    expect(date1.getMinutes()).toEqual(59);
    expect(date1.getSeconds()).toEqual(59);
  });

  test('subtractDay from a fractional-millisecond timestamp before 1970 steps back one day', () => {
    const date1 = new CronDate(-86400000.5, 'UTC');
    date1.subtractDay();
    expect(date1.toISOString()).toEqual('1969-12-30T23:59:59.000Z');
  });

  test('addMonth from December rolls into January of the next year', () => {
    const date1 = new CronDate(new Date('2021-12-15T10:00:00.000-00:00'), 'UTC');
    date1.addMonth();
    expect(date1.getFullYear()).toEqual(2022);
    expect(date1.getMonth()).toEqual(0);
    expect(date1.getDate()).toEqual(1);
    expect(date1.getHours()).toEqual(0);
    expect(date1.getMinutes()).toEqual(0);
    expect(date1.getSeconds()).toEqual(0);
  });

  test('addMonth in a year below 100 stays within that year', () => {
    const raw = new Date(Date.UTC(1950, 2, 15, 10, 0, 0));
    raw.setUTCFullYear(50, 2, 15);
    const date1 = new CronDate(raw, 'UTC');
    date1.addMonth();
    expect(date1.getFullYear()).toEqual(50);
    expect(date1.getMonth()).toEqual(3);
    expect(date1.getDate()).toEqual(1);
    expect(date1.getHours()).toEqual(0);
    expect(date1.getMinutes()).toEqual(0);
    expect(date1.getSeconds()).toEqual(0);
  });

  test('subtractMonth from the first day of a month lands on the last second of the previous month', () => {
    const date1 = new CronDate(new Date('2021-03-01T00:00:00.000-00:00'), 'UTC');
    date1.subtractMonth();
    expect(date1.getFullYear()).toEqual(2021);
    expect(date1.getMonth()).toEqual(1);
    expect(date1.getDate()).toEqual(28);
    expect(date1.getHours()).toEqual(23);
    expect(date1.getMinutes()).toEqual(59);
    expect(date1.getSeconds()).toEqual(59);
    expect(date1.getMilliseconds()).toEqual(0);
  });

  test('subtractMonth from inside a repeated midnight at a month boundary returns the previous month', () => {
    const date1 = new CronDate(new Date('2015-11-01T05:30:00.000-00:00'), 'America/Havana');
    date1.subtractMonth();
    expect(date1.toISOString()).toEqual('2015-11-01T03:59:59.000Z');
    expect(date1.getUTCOffset()).toEqual(-240);
    expect(date1.getFullYear()).toEqual(2015);
    expect(date1.getMonth()).toEqual(9);
    expect(date1.getDate()).toEqual(31);
    expect(date1.getHours()).toEqual(23);
    expect(date1.getMinutes()).toEqual(59);
    expect(date1.getSeconds()).toEqual(59);
  });

  test('subtractMonth from January of year zero lands in the previous negative year', () => {
    const raw = new Date(Date.UTC(1900, 0, 15, 10, 0, 0));
    raw.setUTCFullYear(0, 0, 15);
    const date1 = new CronDate(raw, 'UTC');
    date1.subtractMonth();
    expect(date1.getFullYear()).toEqual(-1);
    expect(date1.getMonth()).toEqual(11);
    expect(date1.getDate()).toEqual(31);
    expect(date1.getHours()).toEqual(23);
    expect(date1.getMinutes()).toEqual(59);
    expect(date1.getSeconds()).toEqual(59);
  });

  test('addUnit should succeed', () => {
    const date1 = new CronDate(new Date('2020-11-30T01:01:01.000-00:00'), 'UTC');
    date1.addUnit(TimeUnit.Year);
    expect(date1.getFullYear()).toEqual(2021);
    const date2 = new CronDate(new Date('2020-11-30T01:01:01.000-00:00'), 'UTC');
    date2.addUnit(TimeUnit.Month);
    expect(date2.getMonth()).toEqual(11);
    const date3 = new CronDate(new Date('2020-11-30T01:01:01.000-00:00'), 'UTC');
    date3.addUnit(TimeUnit.Day);
    expect(date3.getDate()).toEqual(1);
    const date4 = new CronDate(new Date('2020-11-30T01:01:01.000-00:00'), 'UTC');
    date4.addUnit(TimeUnit.Hour);
    expect(date4.getHours()).toEqual(2);
    const date5 = new CronDate(new Date('2020-11-30T01:01:01.000-00:00'), 'UTC');
    date5.addUnit(TimeUnit.Minute);
    expect(date5.getMinutes()).toEqual(2);
    const date6 = new CronDate(new Date('2020-11-30T01:01:01.000-00:00'), 'UTC');
    date6.addUnit(TimeUnit.Second);
    expect(date6.getSeconds()).toEqual(2);
  });

  test('subtractUnit should succeed', () => {
    const date1 = new CronDate(new Date('2020-11-30T01:01:01.000-00:00'), 'UTC');
    date1.subtractUnit(TimeUnit.Year);
    expect(date1.getFullYear()).toEqual(2019);
    const date2 = new CronDate(new Date('2020-11-30T01:01:01.000-00:00'), 'UTC');
    date2.subtractUnit(TimeUnit.Month);
    expect(date2.getMonth()).toEqual(9);
    const date3 = new CronDate(new Date('2020-11-30T01:01:01.000-00:00'), 'UTC');
    date3.subtractUnit(TimeUnit.Day);
    expect(date3.getDate()).toEqual(29);
    const date4 = new CronDate(new Date('2020-11-30T01:01:01.000-00:00'), 'UTC');
    date4.subtractUnit(TimeUnit.Hour);
    expect(date4.getHours()).toEqual(0);
    const date5 = new CronDate(new Date('2020-11-30T01:01:01.000-00:00'), 'UTC');
    date5.subtractUnit(TimeUnit.Minute);
    expect(date5.getMinutes()).toEqual(0);
    const date6 = new CronDate(new Date('2020-11-30T01:01:01.000-00:00'), 'UTC');
    date6.subtractUnit(TimeUnit.Second);
    expect(date6.getSeconds()).toEqual(0);
  });

  test('should throw error for invalid operation', () => {
    const date = new CronDate('2021-01-01T00:00:00.000Z', 'UTC');
    expect(() => {
      // @ts-expect-error Testing invalid operation
      date.invokeDateOperation('InvalidOp', TimeUnit.Day);
    }).toThrow('Invalid verb: InvalidOp');
  });

  test('getUTCDate should succeed', () => {
    const date1 = new CronDate(new Date('2020-11-30T01:01:01.000-00:00'), 'UTC');
    expect(date1.getUTCDate()).toEqual(30);
  });

  test('getUTCDay should succeed', () => {
    // Day of week starts at 0 for Sunday
    const date1 = new CronDate(new Date('2020-11-28T01:01:01.000-00:00'), 'UTC');
    expect(date1.getUTCDay()).toEqual(6);
    const date2 = new CronDate(new Date('2020-11-22T01:01:01.000-00:00'), 'UTC');
    expect(date2.getUTCDay()).toEqual(0);
    const date3 = new CronDate(new Date('2020-11-29T01:01:01.000-00:00'), 'UTC');
    expect(date3.getUTCDay()).toEqual(0);
  });

  test('getUTCFullYear should succeed', () => {
    const date1 = new CronDate(new Date('2020-11-30T01:01:01.000-00:00'), 'UTC');
    expect(date1.getUTCFullYear()).toEqual(2020);
  });

  test('getUTCMonth should succeed', () => {
    const date1 = new CronDate(new Date('2020-11-30T01:01:01.000-00:00'), 'UTC');
    expect(date1.getUTCMonth()).toEqual(10);
  });

  test('getUTCHours should succeed', () => {
    const date1 = new CronDate(new Date('2020-11-30T01:01:01.000-00:00'), 'UTC');
    expect(date1.getUTCHours()).toEqual(1);
  });

  test('getUTCMinutes should succeed', () => {
    const date1 = new CronDate(new Date('2020-11-30T01:01:01.000-00:00'), 'UTC');
    expect(date1.getUTCMinutes()).toEqual(1);
  });

  test('getUTCSeconds should succeed', () => {
    const date1 = new CronDate(new Date('2020-11-30T01:01:01.000-00:00'), 'UTC');
    expect(date1.getUTCSeconds()).toEqual(1);
  });

  test('toJSON should succeed', () => {
    const date1 = new CronDate(new Date('2020-11-30T01:01:01.000-00:00'), 'UTC');
    expect(date1.toJSON()).toEqual('2020-11-30T01:01:01.000Z');
  });

  test('toString should succeed', () => {
    const date1 = new CronDate(new Date('2020-11-30T01:01:01.000-00:00'), 'UTC');
    const expected = new Date('2020-11-30T01:01:01.000-00:00').toString();
    expect(date1.toString()).toEqual(expected);
  });

  test('setDate should succeed', () => {
    const date1 = new CronDate(new Date('2021-12-30T00:59:58.000-00:00'), 'UTC');
    date1.setDate(1);
    expect(date1.getDate()).toEqual(1);
  });

  test('setFullYear should succeed', () => {
    const date1 = new CronDate(new Date('2021-12-30T00:59:58.000-00:00'), 'UTC');
    date1.setFullYear(2222);
    expect(date1.getFullYear()).toEqual(2222);
  });

  test('setDay should succeed', () => {
    const date1 = new CronDate(new Date('2021-12-30T00:59:58.000-00:00'), 'UTC');
    date1.setDay(3);
    expect(date1.getDay()).toEqual(3);
  });

  test('setMonth should succeed', () => {
    const date1 = new CronDate(new Date('2021-12-30T00:59:58.000-00:00'), 'UTC');
    date1.setMonth(3);
    expect(date1.getMonth()).toEqual(3);
  });

  test('setHours should succeed', () => {
    const date1 = new CronDate(new Date('2021-12-30T00:59:58.000-00:00'), 'UTC');
    date1.setHours(3);
    expect(date1.getHours()).toEqual(3);
  });

  test('setMinutes should succeed', () => {
    const date1 = new CronDate(new Date('2021-12-30T00:59:58.000-00:00'), 'UTC');
    date1.setMinutes(30);
    expect(date1.getMinutes()).toEqual(30);
  });

  test('setSeconds should succeed', () => {
    const date1 = new CronDate(new Date('2021-12-30T00:59:58.000-00:00'), 'UTC');
    date1.setSeconds(30);
    expect(date1.getSeconds()).toEqual(30);
  });

  test('setStartOfDay and setEndOfDay should succeed', () => {
    const date = new CronDate(new Date('2021-12-30T10:20:30.000Z'), 'UTC');
    date.setStartOfDay();
    expect(date.toISOString()).toEqual('2021-12-30T00:00:00.000Z');
    date.setEndOfDay();
    expect(date.toISOString()).toEqual('2021-12-30T23:59:59.999Z');
  });

  test('getRepeatedTimeShift returns the backward shift only for the later occurrence of a repeated time', () => {
    expect(new CronDate(new Date('2025-10-26T00:30:00Z'), 'Europe/Berlin').getRepeatedTimeShift()).toBe(0);
    expect(new CronDate(new Date('2025-10-26T01:30:00Z'), 'Europe/Berlin').getRepeatedTimeShift()).toBe(60);
    expect(new CronDate(new Date('2025-10-26T02:30:00Z'), 'Europe/Berlin').getRepeatedTimeShift()).toBe(0);
    expect(new CronDate(new Date('2025-04-05T15:15:00Z'), 'Australia/Lord_Howe').getRepeatedTimeShift()).toBe(30);
    expect(new CronDate(new Date('2025-10-26T02:30:00Z'), 'Antarctica/Troll').getRepeatedTimeShift()).toBe(120);
  });

  test('isDstTransitionDay detects an offset change during the day, including one that repeats or skips midnight', () => {
    expect(new CronDate(new Date('2025-10-26T00:30:00Z'), 'Europe/Berlin').isDstTransitionDay()).toBe(true);
    expect(new CronDate(new Date('2025-10-27T00:30:00Z'), 'Europe/Berlin').isDstTransitionDay()).toBe(false);
    expect(new CronDate(new Date('2025-11-02T17:00:00Z'), 'America/Havana').isDstTransitionDay()).toBe(true);
    expect(new CronDate(new Date('2023-04-28T10:00:00Z'), 'Africa/Cairo').isDstTransitionDay()).toBe(true);
  });

  test.each([
    ['Europe/Berlin', '2025-10-26T01:59:59.999Z', '2025-10-26T00:59:59.000Z'],
    ['Australia/Lord_Howe', '2025-04-05T15:29:59.999Z', '2025-04-05T14:59:59.000Z'],
    ['Antarctica/Troll', '2025-10-26T02:59:59.999Z', '2025-10-26T00:59:59.000Z'],
  ])('skipRepeatedTime finds the last second before the transition - %s, %s', (tz, currentDate, expected) => {
    const date = new CronDate(currentDate, tz);

    expect(date.skipRepeatedTime()).toBeTruthy();
    expect(date.toISOString()).toEqual(expected);
    expect(date.skipRepeatedTime()).toBeFalsy();
    expect(date.toISOString()).toEqual(expected);
  });

  test('setting the same hour, minute, or second keeps the time in a repeated DST hour', () => {
    // 01:30 EST, the second 01:30 on the day that DST ends.
    const date1 = new CronDate(new Date('2026-11-01T06:30:15.000Z'), 'America/New_York');
    date1.setHours(1);
    date1.setMinutes(30);
    date1.setSeconds(15);
    expect(date1.toISOString()).toEqual('2026-11-01T06:30:15.000Z');
  });

  describe('constructor', () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    test('an unknown zone with a number is rejected', () => {
      expect(() => new CronDate(0, 'Foo/Bar')).toThrow('CronDate: unhandled timestamp: 0');
    });

    test('an unknown zone with no date is rejected', () => {
      expect(() => new CronDate(undefined, 'Foo/Bar')).toThrow('CronDate: unhandled timestamp: undefined');
    });

    test('an unknown zone on a copy is rejected', () => {
      expect(() => new CronDate(new CronDate(0, 'UTC'), 'Foo/Bar')).toThrow(/^CronDate: unhandled timestamp: /);
    });

    test('an empty zone with a number is rejected', () => {
      expect(() => new CronDate(0, '')).toThrow('CronDate: unhandled timestamp: 0');
    });

    test('an empty zone on a copy keeps the source zone', () => {
      expect(new CronDate(new CronDate(0, 'UTC'), '').toJSON()).toBe('1970-01-01T00:00:00.000Z');
    });

    test('an empty zone with no date means now in the system zone', () => {
      jest.useFakeTimers().setSystemTime(Date.UTC(2024, 0, 1));
      const d = new CronDate(undefined, '');
      expect(d.getTime()).toBe(Date.UTC(2024, 0, 1));
      expect(d.getUTCOffset()).toBe(-new Date(Date.UTC(2024, 0, 1)).getTimezoneOffset());
    });

    test('NaN as the date means now', () => {
      jest.useFakeTimers().setSystemTime(Date.UTC(2024, 0, 1));
      expect(new CronDate(NaN, 'utc').toJSON()).toBe('2024-01-01T00:00:00.000Z');
    });

    test('a zone named like the system zone keeps the system zone', () => {
      const host = new Intl.DateTimeFormat().resolvedOptions().timeZone;
      jest.useFakeTimers().setSystemTime(Date.UTC(2024, 0, 1));
      expect(new CronDate(undefined, host).toJSON()).toBe(new CronDate().toJSON());
      expect(new CronDate(undefined, host).toJSON()).not.toMatch(/Z$/);
    });

    test('a copy of a system zone date keeps the system zone when tz names it', () => {
      const host = new Intl.DateTimeFormat().resolvedOptions().timeZone;
      expect(new CronDate(new CronDate(0), host).toJSON()).toBe(new CronDate(0).toJSON());
      expect(new CronDate(new CronDate(0), host).toJSON()).not.toMatch(/Z$/);
    });

    test('a copy with a zone keeps the instant and changes the zone', () => {
      expect(new CronDate(new CronDate(0, 'UTC'), 'Europe/Tallinn').toJSON()).toBe('1970-01-01T03:00:00.000+03:00');
    });

    test('a parsed time in the window of an offset change keeps the offset the parse settled on', () => {
      jest.useFakeTimers().setSystemTime(new Date('1901-01-01T00:00:00Z'));
      const d = new CronDate('1974-12-31T23:59:59.999', 'Africa/Bissau');
      expect(d.getTime()).toBe(157769999999);
      expect(d.toJSON()).toBe('1975-01-01T00:59:59.999+00:00');
    });

    test('a weekday that agrees with the wall clock the parse settled on is accepted', () => {
      jest.useFakeTimers().setSystemTime(new Date('1901-01-01T00:00:00Z'));
      const d = new CronDate('Wed, 31 Dec 1974 23:59:59', 'Africa/Bissau');
      expect(d.getTime()).toBe(157769999000);
      expect(d.toJSON()).toBe('1975-01-01T00:59:59.000+00:00');
    });

    test('a weekday that disagrees with the wall clock the parse settled on is rejected', () => {
      jest.useFakeTimers().setSystemTime(new Date('1901-01-01T00:00:00Z'));
      expect(() => new CronDate('Tue, 31 Dec 1974 23:59:59', 'Africa/Bissau')).toThrow(
        'CronDate: unhandled timestamp: Tue, 31 Dec 1974 23:59:59',
      );
    });

    test('subtracting a day from a parsed time in the window of an offset change reads the zone offset at the result', () => {
      jest.useFakeTimers().setSystemTime(new Date('1901-01-01T00:00:00Z'));
      const d = new CronDate('1974-12-31T23:59:59', 'Africa/Bissau');
      d.subtractDay();
      expect(d.getTime()).toBe(157769999000);
      expect(d.toJSON()).toBe('1974-12-31T23:59:59.000-01:00');
      expect(d.getUTCOffset()).toBe(-60);
      expect(d.isDstTransitionDay()).toBe(false);
    });

    test('subtracting an hour from a parsed time in the window of an offset change reads the zone offset at the result', () => {
      jest.useFakeTimers().setSystemTime(new Date('1901-01-01T00:00:00Z'));
      const d = new CronDate('1974-12-31T23:59:59', 'Africa/Bissau');
      d.subtractHour();
      expect(d.getTime()).toBe(157769999000);
      expect(d.toJSON()).toBe('1974-12-31T23:59:59.000-01:00');
      expect(d.getUTCOffset()).toBe(-60);
    });

    test('subtracting a month from a parsed time in the window of an offset change reads the zone offset at the result', () => {
      jest.useFakeTimers().setSystemTime(new Date('1901-01-01T00:00:00Z'));
      const d = new CronDate('1974-12-31T23:59:59', 'Africa/Bissau');
      d.subtractMonth();
      expect(d.getTime()).toBe(157769999000);
      expect(d.toJSON()).toBe('1974-12-31T23:59:59.000-01:00');
      expect(d.getUTCOffset()).toBe(-60);
    });

    test('setting the end of the day after a parse reads the zone offset at the result', () => {
      jest.useFakeTimers().setSystemTime(new Date('2024-01-01T00:00:00Z'));
      const d = new CronDate('1923-12-31T23:47:11.999', 'Asia/Jakarta');
      d.setEndOfDay();
      expect(d.getTime()).toBe(-1451719200001);
      expect(d.toJSON()).toBe('1923-12-31T23:47:11.999+07:07');
    });

    test('a number in a fixed zone name with a minus sign keeps the sign of its zero offset', () => {
      expect(new CronDate(0, 'UTC-0').getUTCOffset()).toBe(-0);
    });

    test('a copy into an equal fixed zone keeps the sign of the source zero offset', () => {
      expect(new CronDate(new CronDate(0, 'UTC-0'), 'utc').getUTCOffset()).toBe(-0);
    });

    test('a zero offset written in a string reads as positive zero', () => {
      expect(new CronDate('1970-01-01T00:00:00-00:00', 'UTC-0').getUTCOffset()).toBe(0);
    });

    test('a negative zero copied into an equal zone keeps its sign through later arithmetic', () => {
      const d = new CronDate(new CronDate(0, 'UTC-0'), 'UTC');
      d.addSecond();
      expect(d.getUTCOffset()).toBe(-0);
    });

    test('a positive zero copied into an equal zone keeps its sign through later arithmetic', () => {
      const d = new CronDate(new CronDate(0, 'UTC'), 'UTC-0');
      d.addSecond();
      expect(d.getUTCOffset()).toBe(0);
    });

    test('a string read in the zone requested keeps the zone it was written with through later arithmetic', () => {
      const d = new CronDate('1970-01-01T00:00:00Z', 'UTC-0');
      d.addSecond();
      expect(d.getUTCOffset()).toBe(0);
    });

    test('a date argument is read through its value of', () => {
      class ValueDate extends Date {
        valueOf(): number {
          return Date.UTC(2025, 0, 1);
        }
      }
      expect(new CronDate(new ValueDate(Date.UTC(2024, 0, 1)), 'UTC').toJSON()).toBe('2025-01-01T00:00:00.000Z');
    });

    test('UTC getters read the instant rather than an overridden date conversion', () => {
      class DisplayDate extends CronDate {
        toDate(): Date {
          return new Date(Date.UTC(2026, 1, 2, 3, 4, 5));
        }
      }
      const d = new DisplayDate(Date.UTC(2024, 0, 1), 'UTC');
      expect(d.getUTCFullYear()).toBe(2024);
      expect(d.getUTCDate()).toBe(1);
    });

    test('a copy carries the daylight saving markers', () => {
      const source = new CronDate('2024-03-31T02:30:00', 'Europe/Tallinn');
      source.applyDateOperation(DateMathOp.Add, TimeUnit.Hour, 1);
      const copy = new CronDate(source);
      expect(source.dstStart).not.toBeNull();
      expect(source.dstStartLandingHour).not.toBeNull();
      expect(copy.dstStart).toBe(source.dstStart);
      expect(copy.dstStartLandingHour).toBe(source.dstStartLandingHour);
    });

    test('an invalid Date is rejected', () => {
      expect(() => new CronDate(new Date(NaN), 'UTC')).toThrow('CronDate: unhandled timestamp: Invalid Date');
    });

    test('a number that is not finite is rejected', () => {
      expect(() => new CronDate(Infinity, 'UTC')).toThrow('CronDate: unhandled timestamp: Infinity');
    });

    test('a number past the range of Date is rejected', () => {
      expect(() => new CronDate(8.64e15 + 1, 'UTC')).toThrow('CronDate: unhandled timestamp: 8640000000000001');
    });

    test('a fractional timestamp is truncated to whole milliseconds', () => {
      expect(new CronDate(1.5, 'UTC').getTime()).toBe(1);
    });
  });

  describe('setters', () => {
    test('setting the month clamps an overflowing day', () => {
      const d = new CronDate('2023-01-31T00:00:00Z', 'UTC');
      d.setMonth(1);
      expect(d.toJSON()).toBe('2023-02-28T00:00:00.000Z');
    });

    test('setting a month past December clamps by the month it lands in', () => {
      const d = new CronDate('2023-01-31T00:00:00Z', 'UTC');
      d.setMonth(13);
      expect(d.toJSON()).toBe('2024-02-29T00:00:00.000Z');
    });

    test('setting the day past the end of the month carries over', () => {
      const d = new CronDate('2023-02-10T00:00:00Z', 'UTC');
      d.setDate(31);
      expect(d.toJSON()).toBe('2023-03-03T00:00:00.000Z');
    });

    test('setting the hour past 23 carries into the next day', () => {
      const d = new CronDate(0, 'UTC');
      d.setHours(25);
      expect(d.toJSON()).toBe('1970-01-02T01:00:00.000Z');
    });

    test('setting the weekday to 0 gives the Sunday before the ISO week', () => {
      const d = new CronDate('2024-03-13T00:00:00Z', 'UTC');
      d.setDay(0);
      expect(d.toJSON()).toBe('2024-03-10T00:00:00.000Z');
    });

    test('setting the weekday to 0 on a Sunday gives the Sunday before the ISO week', () => {
      const d = new CronDate('2024-03-17T00:00:00Z', 'UTC');
      d.setDay(0);
      expect(d.toJSON()).toBe('2024-03-10T00:00:00.000Z');
    });

    test('setting a skipped hour moves forward by the gap', () => {
      const d = new CronDate('2024-03-31T01:30:00', 'Europe/Tallinn');
      d.setHours(3);
      expect(d.toJSON()).toBe('2024-03-31T04:30:00.000+03:00');
    });

    test('setting a repeated hour from before the change gives the first pass', () => {
      const d = new CronDate('2024-10-27T01:30:00', 'Europe/Tallinn');
      d.setHours(3);
      expect(d.toJSON()).toBe('2024-10-27T03:30:00.000+03:00');
    });

    test('setting a repeated hour from after the change gives the second pass', () => {
      const d = new CronDate('2024-10-27T05:30:00', 'Europe/Tallinn');
      d.setHours(3);
      expect(d.toJSON()).toBe('2024-10-27T03:30:00.000+02:00');
    });

    test('a setter value that is not a number is rejected', () => {
      expect(() => new CronDate(0, 'UTC').setSeconds(NaN)).toThrow('Invalid unit value NaN');
    });

    test('setting the weekday to a boolean is rejected before the weekday is applied', () => {
      const d = new CronDate('2024-01-11T00:00:00Z', 'UTC');
      expect(() => d.setDay(true as unknown as number)).toThrow('Invalid unit value true');
      expect(d.toJSON()).toBe('2024-01-11T00:00:00.000Z');
    });

    test('setting the day to a boolean is rejected', () => {
      expect(() => new CronDate('2024-01-11T00:00:00Z', 'UTC').setDate(false as unknown as number)).toThrow(
        'Invalid unit value false',
      );
    });

    test('setting the hour to null leaves the date alone', () => {
      const d = new CronDate('2024-01-11T12:34:56Z', 'UTC');
      d.setHours(null as unknown as number);
      expect(d.toJSON()).toBe('2024-01-11T12:34:56.000Z');
    });

    test('setting the year past the range of Date leaves no date', () => {
      const d = new CronDate('2024-01-11T12:34:56Z', 'UTC');
      d.setFullYear(300000);
      expect(d.getTime()).toBeNaN();
      expect(d.toJSON()).toBeNull();
    });

    test('setting the weekday a date already has changes nothing', () => {
      const d = new CronDate('2024-01-11T12:34:56Z', 'UTC');
      d.setDay(4);
      expect(d.toJSON()).toBe('2024-01-11T12:34:56.000Z');
    });

    test('setting the weekday to null leaves the date alone', () => {
      const d = new CronDate('2024-01-11T00:00:00Z', 'UTC');
      d.setDay(null as unknown as number);
      expect(d.toJSON()).toBe('2024-01-11T00:00:00.000Z');
    });

    test('setting the hour to a numeric string reads it as a number', () => {
      const d = new CronDate('2024-01-11T12:34:56Z', 'UTC');
      d.setHours('5' as unknown as number);
      expect(d.toJSON()).toBe('2024-01-11T05:34:56.000Z');
    });

    test('setting the weekday to a numeric string moves to that day', () => {
      const d = new CronDate('2024-01-11T00:00:00Z', 'UTC');
      d.setDay('5' as unknown as number);
      expect(d.toJSON()).toBe('2024-01-12T00:00:00.000Z');
    });

    test('setting the day to an object with a value of reads that number', () => {
      const d = new CronDate('2024-01-11T00:00:00Z', 'UTC');
      d.setDate({ valueOf: () => 5 } as unknown as number);
      expect(d.toJSON()).toBe('2024-01-05T00:00:00.000Z');
    });

    test('setting the year near the Unix epoch keeps the fractional instant of the offset correction', () => {
      const d = new CronDate('1901-01-01T02:59:59.999', 'Africa/Addis_Ababa');
      d.setFullYear(1970);
      expect(d.getTime()).toBe(-0.9999999990686774);
      expect(d.toISOString()).toBe('1970-01-01T00:00:00.000Z');
    });
  });

  describe('year steps and day boundaries', () => {
    test('adding a year to a leap day lands on the last day of February', () => {
      const d = new CronDate('2024-02-29T12:00:00Z', 'UTC');
      d.addYear();
      expect(d.toJSON()).toBe('2025-02-28T12:00:00.000Z');
    });

    test('subtracting a year from a leap day lands on the last day of February', () => {
      const d = new CronDate('2024-02-29T12:00:00Z', 'UTC');
      d.subtractYear();
      expect(d.toJSON()).toBe('2023-02-28T12:00:00.000Z');
    });

    test('the end of a day that repeats midnight, from before the repeat, is the first 23:59', () => {
      const d = new CronDate('2025-11-01T00:30:00', 'America/Havana');
      d.setEndOfDay();
      expect(d.toJSON()).toBe('2025-11-01T23:59:59.999-04:00');
    });

    test('the end of a day that repeats midnight, from noon, runs into the repeated hour', () => {
      const d = new CronDate('2025-11-01T12:00:00', 'America/Havana');
      d.setEndOfDay();
      expect(d.toJSON()).toBe('2025-11-02T00:59:59.999-04:00');
    });

    test('the start of a day whose midnight repeats, from after the repeat, is the second midnight', () => {
      const d = new CronDate('2025-11-02T12:00:00', 'America/Havana');
      d.setStartOfDay();
      expect(d.toJSON()).toBe('2025-11-02T00:00:00.000-05:00');
    });
  });

  describe('output and range', () => {
    test('toJSON prints the offset of an IANA zone', () => {
      expect(new CronDate(0, 'Europe/Tallinn').toJSON()).toBe('1970-01-01T03:00:00.000+03:00');
    });

    test('toJSON prints Z for a fixed zero offset', () => {
      expect(new CronDate(0, 'utc').toJSON()).toBe('1970-01-01T00:00:00.000Z');
      expect(new CronDate(0, 'UTC+0').toJSON()).toBe('1970-01-01T00:00:00.000Z');
    });

    test('toJSON prints +00:00 for an IANA zone at UTC', () => {
      expect(new CronDate(0, 'Etc/UTC').toJSON()).toBe('1970-01-01T00:00:00.000+00:00');
    });

    test('toJSON drops the seconds of an offset', () => {
      const d = new CronDate('1971-06-01T00:00:00Z', 'Africa/Monrovia');
      expect(d.toJSON()).toBe('1971-05-31T23:15:30.000-00:44');
      expect(d.getUTCOffset()).toBe(-44.5);
    });

    test('toJSON prints a year past 9999 with a sign and six digits', () => {
      expect(new CronDate(Date.UTC(12345, 0, 1), 'UTC').toJSON()).toBe('+012345-01-01T00:00:00.000Z');
    });

    test('toJSON prints a negative year with a minus sign and six digits', () => {
      const raw = new Date(0);
      raw.setUTCFullYear(-1, 0, 1);
      raw.setUTCHours(0, 0, 0, 0);
      expect(new CronDate(raw, 'UTC').toJSON()).toBe('-000001-01-01T00:00:00.000Z');
    });

    test('toISOString is UTC whatever the zone', () => {
      expect(new CronDate(0, 'Europe/Tallinn').toISOString()).toBe('1970-01-01T00:00:00.000Z');
    });

    test('a step past the range of Date leaves an invalid date', () => {
      const d = new CronDate(8640000000000000, 'UTC');
      d.addSecond();
      expect(d.getTime()).toBeNaN();
      expect(d.toJSON()).toBeNull();
      expect(d.toISOString()).toBeNull();
    });
  });

  describe('parse cron date formats with local timezone', () => {
    const offset = new Date().getTimezoneOffset();
    const offsetHours = Math.abs(Math.floor(offset / 60));
    const offsetMinutes = offset % 60;
    const offsetSign = offset < 0 ? '-' : '+';
    const expectedTime = new Date(2021, 0, 4, 10, 0, 0).toString();

    test('undefined date', () => {
      const realDate = new Date();
      const d = new CronDate();
      expect(d).toBeInstanceOf(CronDate);
      expect(d.toDate().toString()).toBe(realDate.toString());
    });

    test('JS Date', () => {
      const d = new CronDate(new Date(2021, 0, 4, 10, 0, 0));
      expect(d.toDate().toString()).toBe(expectedTime);
    });

    test('ISO 8601', () => {
      const d = new CronDate('2021-01-04T10:00:00');
      expect(d.toDate().toString()).toBe(expectedTime);
    });

    test('ISO 8601 date', () => {
      const d = new CronDate('2021-01-04');
      const expectedTime = new Date(2021, 0, 4, 0, 0, 0).toString();
      expect(d.toDate().toString()).toBe(expectedTime);
    });

    test('RFC2822', () => {
      const offsetString = offsetSign + String(offsetHours).padStart(2, '0') + String(offsetMinutes).padStart(2, '0');
      const d = new CronDate('Mon, 4 Jan 2021 10:00:00 ' + offsetString);
      expect(d.toDate().toString()).toBe(expectedTime);
    });

    test('RFC2822-like without timezone offset', () => {
      const d = new CronDate('Mon, 4 Jan 2021 10:00:00');
      expect(d.toDate().toString()).toBe(expectedTime);
    });

    test('SQL', () => {
      const d = new CronDate('2021-01-04 10:00:00');
      expect(d.toDate().toString()).toBe(expectedTime);
    });

    test('milliseconds', () => {
      const d = new CronDate(new Date('2021-01-04 10:00:00').valueOf());
      expect(d.toDate().toString()).toBe(expectedTime);
    });

    test('CronDate', () => {
      const date = new CronDate('Mon, 4 Jan 2021 10:00:00');
      const d = new CronDate(date);
      expect(d.toDate().toString()).toBe(expectedTime);
    });

    test('invalid', () => {
      expect(() => new CronDate('2021-01-4 10:00:00')).toThrow();
    });
  });

  describe('parse cron date formats with another timezone', () => {
    test('ISO 8601 without offset', () => {
      const d = new CronDate('2021-01-04T10:00:00', 'Europe/Athens');
      expect(d.toISOString()).toBe('2021-01-04T08:00:00.000Z');
    });

    test('ISO 8601 with non-local offset', () => {
      const d = new CronDate('2021-01-04T10:00:00+01:00', 'Europe/Athens');
      expect(d.toISOString()).toBe('2021-01-04T09:00:00.000Z');
    });

    test('RFC2822 with non-local offset', () => {
      const d = new CronDate('Mon, 4 Jan 2021 10:00:00 +0100', 'Europe/Athens');
      expect(d.toISOString()).toBe('2021-01-04T09:00:00.000Z');
    });

    test('HTTP RFC 850', () => {
      const d = new CronDate('Sunday, 06-Nov-94 08:49:37 GMT', 'Europe/Athens');
      expect(d.toISOString()).toBe('1994-11-06T08:49:37.000Z');
    });

    test('HTTP asctime, read as GMT', () => {
      const d = new CronDate('Sun Nov  6 08:49:37 1994', 'Europe/Athens');
      expect(d.toISOString()).toBe('1994-11-06T08:49:37.000Z');
    });

    test('milliseconds', () => {
      const date = Date.parse('2021-01-04T11:00:00.000+02:00');
      const d = new CronDate(date, 'Europe/Athens');
      expect(d.toISOString()).toBe('2021-01-04T09:00:00.000Z');
    });

    test('with same timezone', () => {
      const date = new CronDate('Mon, 4 Jan 2021 10:00:00', 'Europe/Athens');
      const d = new CronDate(date);
      expect(d.toISOString()).toBe('2021-01-04T08:00:00.000Z');
    });

    test('with different timezone', () => {
      const date = new CronDate('Mon, 4 Jan 2021 10:00:00', 'America/New_York');
      const d = new CronDate(date, 'Europe/Athens');
      expect(d.toISOString()).toBe('2021-01-04T15:00:00.000Z');
    });
  });
});
