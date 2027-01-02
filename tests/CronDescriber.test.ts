import { describe, expect, test } from 'vitest';
import { CronExpressionParser } from '../src/CronExpressionParser.js';
import { CronFieldCollection } from '../src/CronFieldCollection.js';
import { CronDayOfWeek, DayOfMonthRange, DayOfWeekRange } from '../src/fields/index.js';

const sentence = (expression: string) =>
  CronExpressionParser.parse(expression, { syntax: { extends: 'default', allow: ['yearField'] } }).describe();

describe('CronDescriber', () => {
  test('every minute', () => {
    expect(sentence('* * * * *')).toBe('At every minute.');
  });

  test('an empty expression is every minute', () => {
    expect(sentence('')).toBe('At every minute.');
  });

  test('every minute of one hour', () => {
    expect(sentence('* 5 * * *')).toBe('At every minute past hour 5.');
  });

  test('one minute of every hour', () => {
    expect(sentence('0 * * * *')).toBe('At minute 0.');
  });

  test('all hours written as a range are every hour', () => {
    expect(sentence('0 0-23 * * *')).toBe('At minute 0.');
  });

  test('one minute and one hour are a clock time', () => {
    expect(sentence('5 4 * * *')).toBe('At 04:05.');
  });

  test('a minute step that divides the hour', () => {
    expect(sentence('*/5 * * * *')).toBe('At every 5th minute.');
  });

  test('a minute step that divides the hour in three', () => {
    expect(sentence('*/20 * * * *')).toBe('At every 20th minute.');
  });

  test('an evenly spaced minute list reads as a step', () => {
    expect(sentence('0,15,30,45 * * * *')).toBe('At every 15th minute.');
  });

  test('a stepped minute list with one more minute lists each minute', () => {
    expect(sentence('0,20,40,50 * * * *')).toBe('At minute 0, 20, 40, and 50.');
  });

  test('a stepped minute list with one more minute names the range', () => {
    expect(sentence('0,15,30,45,50 * * * *')).toBe('At every 15th minute from 0 through 45 and minute 50.');
  });

  test('a minute step in one hour', () => {
    expect(sentence('*/5 9 * * *')).toBe('At every 5th minute past hour 9.');
  });

  test('a minute step with two values lists them', () => {
    expect(sentence('*/45 * * * *')).toBe('At minute 0 and 45.');
  });

  test('a minute step that does not divide the hour names its range', () => {
    expect(sentence('*/7 * * * *')).toBe('At every 7th minute from 0 through 56.');
  });

  test('an 11 minute step is the 11th', () => {
    expect(sentence('*/11 * * * *')).toBe('At every 11th minute from 0 through 55.');
  });

  test('a 13 minute step is the 13th', () => {
    expect(sentence('*/13 * * * *')).toBe('At every 13th minute from 0 through 52.');
  });

  test('a minute step with an offset ends at the last minute that runs', () => {
    expect(sentence('5/15 * * * *')).toBe('At every 15th minute from 5 through 50.');
  });

  test('odd minutes read as a stepped range', () => {
    expect(sentence('1-59/2 * * * *')).toBe('At every 2nd minute from 1 through 59.');
  });

  test('three stepped minutes are listed', () => {
    expect(sentence('10-50/20 * * * *')).toBe('At minute 10, 30, and 50.');
  });

  test('a minute range', () => {
    expect(sentence('0-10 9 * * *')).toBe('At every minute from 0 through 10 past hour 9.');
  });

  test('a minute range and a single minute both name the unit', () => {
    expect(sentence('1-5,30 * * * *')).toBe('At every minute from 1 through 5 and minute 30.');
  });

  test('two minutes in one hour', () => {
    expect(sentence('0,30 9 * * *')).toBe('At minute 0 and 30 past hour 9.');
  });

  test('one minute in two hours is two clock times', () => {
    expect(sentence('0 9,17 * * *')).toBe('At 09:00 and 17:00.');
  });

  test('one minute in three hours is three clock times', () => {
    expect(sentence('30 8,12,18 * * *')).toBe('At 08:30, 12:30, and 18:30.');
  });

  test('an hour step with two values is two clock times', () => {
    expect(sentence('0 */12 * * *')).toBe('At 00:00 and 12:00.');
  });

  test('a stepped hour list with one more hour is clock times', () => {
    expect(sentence('0 0,8,16,20 * * *')).toBe('At 00:00, 08:00, 16:00, and 20:00.');
  });

  test('an hour step that divides the day', () => {
    expect(sentence('0 */2 * * *')).toBe('At minute 0 past every 2nd hour.');
  });

  test('an hour range', () => {
    expect(sentence('0 9-17 * * *')).toBe('At minute 0 past every hour from 9 through 17.');
  });

  test('an hour range and a single hour both name the unit', () => {
    expect(sentence('0 9-12,18 * * *')).toBe('At minute 0 past every hour from 9 through 12 and hour 18.');
  });

  test('a stepped hour range', () => {
    expect(sentence('23 0-20/2 * * *')).toBe('At minute 23 past every 2nd hour from 0 through 20.');
  });

  test('every second', () => {
    expect(sentence('* * * * * *')).toBe('At every second.');
  });

  test('a second step', () => {
    expect(sentence('*/10 * * * * *')).toBe('At every 10th second.');
  });

  test('one second of every minute', () => {
    expect(sentence('5 * * * * *')).toBe('At second 5.');
  });

  test('a clock time with a second', () => {
    expect(sentence('30 0 9 * * *')).toBe('At 09:00:30.');
  });

  test('one second past a minute of every hour', () => {
    expect(sentence('30 0 * * * *')).toBe('At second 30 past minute 0.');
  });

  test('one second past a minute step', () => {
    expect(sentence('30 */5 * * * *')).toBe('At second 30 past every 5th minute.');
  });

  test('every second of every minute in one hour', () => {
    expect(sentence('* * 5 * * *')).toBe('At every second past every minute past hour 5.');
  });

  test('every second of one minute', () => {
    expect(sentence('* 0 9 * * *')).toBe('At every second past minute 0 past hour 9.');
  });

  test('one month', () => {
    expect(sentence('5 0 * 8 *')).toBe('At 00:05 in August.');
  });

  test('a month range', () => {
    expect(sentence('0 0 * 6-8 *')).toBe('At 00:00 in every month from June through August.');
  });

  test('a month range and a single month', () => {
    expect(sentence('0 0 * 1-3,7 *')).toBe('At 00:00 in every month from January through March and July.');
  });

  test('one day of the month', () => {
    expect(sentence('0 0 1 * *')).toBe('At 00:00 on day-of-month 1.');
  });

  test('a day of month range', () => {
    expect(sentence('0 4 8-14 * *')).toBe('At 04:00 on every day-of-month from 8 through 14.');
  });

  test('a day of month step always names its range', () => {
    expect(sentence('0 0 */2 * *')).toBe('At 00:00 on every 2nd day-of-month from 1 through 31.');
  });

  test('the last day of the month', () => {
    expect(sentence('0 0 L * *')).toBe('At 00:00 on the last day of the month.');
  });

  test('the last weekday of the month', () => {
    expect(sentence('0 0 LW * *')).toBe('At 00:00 on the last weekday of the month.');
  });

  test('a day of month and the last day', () => {
    expect(sentence('0 0 1,L * *')).toBe('At 00:00 on day-of-month 1 and the last day of the month.');
  });

  test('two days of month and the last day each name the unit', () => {
    expect(sentence('0 0 1,15,L * *')).toBe(
      'At 00:00 on day-of-month 1, day-of-month 15, and the last day of the month.',
    );
  });

  test('the last day and the last weekday together', () => {
    expect(sentence('0 0 L,LW * *')).toBe('At 00:00 on the last day of the month and the last weekday of the month.');
  });

  test('all days of month written as a range are every day', () => {
    expect(sentence('0 0 1-31 * *')).toBe('At 00:00.');
  });

  test('all days of February are every day', () => {
    expect(sentence('0 0 1-29 2 *')).toBe('At 00:00 in February.');
  });

  test('February without the 29th is a range', () => {
    expect(sentence('0 0 1-28 2 *')).toBe('At 00:00 on every day-of-month from 1 through 28 in February.');
  });

  test('a day of month range is not cut to the length of the months', () => {
    expect(sentence('0 0 27-31 2,4 *')).toBe(
      'At 00:00 on every day-of-month from 27 through 31 in February and April.',
    );
  });

  test('question marks add no day text', () => {
    expect(sentence('0 0 ? * ?')).toBe('At 00:00.');
  });

  test('Sunday written as 0', () => {
    expect(sentence('0 0 * * 0')).toBe('At 00:00 on Sunday.');
  });

  test('Sunday written as 7', () => {
    expect(sentence('0 0 * * 7')).toBe('At 00:00 on Sunday.');
  });

  test('Saturday comes before Sunday', () => {
    expect(sentence('0 0 * * 6,0')).toBe('At 00:00 on Saturday and Sunday.');
  });

  test('a weekday range', () => {
    expect(sentence('0 22 * * 1-5')).toBe('At 22:00 on every day-of-week from Monday through Friday.');
  });

  test('a weekday range that ends on Sunday', () => {
    expect(sentence('0 0 * * 5-7')).toBe('At 00:00 on every day-of-week from Friday through Sunday.');
  });

  test('a weekday range that starts on Sunday', () => {
    expect(sentence('0 0 * * 0-4')).toBe('At 00:00 on every day-of-week from Sunday through Thursday.');
  });

  test('a weekday range across Sunday next to a single weekday', () => {
    expect(sentence('0 0 * * 6,0,1,3')).toBe(
      'At 00:00 on Wednesday and every day-of-week from Saturday through Monday.',
    );
  });

  test('three separate weekdays', () => {
    expect(sentence('0 0 * * 1,3,5')).toBe('At 00:00 on Monday, Wednesday, and Friday.');
  });

  test('a weekday step is listed', () => {
    expect(sentence('0 0 * * */2')).toBe('At 00:00 on Tuesday, Thursday, Saturday, and Sunday.');
  });

  test('all weekdays written as a range are every day', () => {
    expect(sentence('0 0 * * 0-6')).toBe('At 00:00.');
  });

  test('a fractional weekday next to all seven weekdays is every day', () => {
    const { fields } = CronExpressionParser.parse('0 0 * * *');
    const dayOfWeek = [0, 1, 2, 3, 4, 5, 6, 6.5] as DayOfWeekRange[];
    expect(CronFieldCollection.from(fields, { dayOfWeek }).describe()).toBe('At 00:00.');
  });

  test('a fractional day does not stand in for a missing day of the month', () => {
    const { fields } = CronExpressionParser.parse('0 0 * 2 *');
    const dayOfMonth = [...Array.from({ length: 27 }, (_, index) => index + 1), 28.5, 29] as DayOfMonthRange[];
    expect(CronFieldCollection.from(fields, { dayOfMonth }).describe()).toBe(
      'At 00:00 on every day-of-month from 1 through 27, day-of-month 28.5, and day-of-month 29 in February.',
    );
  });

  test('an nth weekday with only a last weekday names the last one', () => {
    const { fields } = CronExpressionParser.parse('0 0 * * 5L');
    const described = CronFieldCollection.from(fields, {
      dayOfWeek: new CronDayOfWeek(fields.dayOfWeek.values, { nthDayOfWeek: 2 }),
    }).describe();
    expect(described).toBe('At 00:00 on the last Friday of the month.');
  });

  test('Monday comes before Sunday when Sunday is written as 0', () => {
    expect(sentence('0 0 * * 0,1')).toBe('At 00:00 on Monday and Sunday.');
  });

  test('the first weekday of its kind in the month', () => {
    expect(sentence('0 0 * * 1#1')).toBe('At 00:00 on the 1st Monday of the month.');
  });

  test('the second weekday of its kind in the month', () => {
    expect(sentence('0 0 * * 1#2')).toBe('At 00:00 on the 2nd Monday of the month.');
  });

  test('the fifth weekday of its kind in the month', () => {
    expect(sentence('0 0 * * 1#5')).toBe('At 00:00 on the 5th Monday of the month.');
  });

  test('the second of every weekday in the month', () => {
    expect(sentence('0 0 * * *#2')).toBe(
      'At 00:00 on the 2nd Monday, Tuesday, Wednesday, Thursday, Friday, Saturday, and Sunday of the month.',
    );
  });

  test('the last weekday of its kind in the month', () => {
    expect(sentence('0 0 * * 5L')).toBe('At 00:00 on the last Friday of the month.');
  });

  test('the last Sunday written as 7', () => {
    expect(sentence('0 0 * * 7L')).toBe('At 00:00 on the last Sunday of the month.');
  });

  test('a weekday and a last weekday', () => {
    expect(sentence('0 0 * * 1,3L')).toBe('At 00:00 on Monday and the last Wednesday of the month.');
  });

  test('two last weekdays', () => {
    expect(sentence('0 0 * * 1L,5L')).toBe('At 00:00 on the last Monday and the last Friday of the month.');
  });

  test('last weekdays are ordered and Sunday is said once', () => {
    expect(sentence('0 0 * * 0L,5L,7L')).toBe('At 00:00 on the last Friday and the last Sunday of the month.');
  });

  test('a day of month or a weekday', () => {
    expect(sentence('0 0 1 * 1')).toBe('At 00:00 on day-of-month 1 or on Monday.');
  });

  test('two days of month or a weekday', () => {
    expect(sentence('0 0 1,15 * 3')).toBe('At 00:00 on day-of-month 1 and 15 or on Wednesday.');
  });

  test('a day of month step or a weekday', () => {
    expect(sentence('0 0 */2 * 1')).toBe('At 00:00 on every 2nd day-of-month from 1 through 31 or on Monday.');
  });

  test('the last day or a last weekday', () => {
    expect(sentence('0 0 L * 5L')).toBe('At 00:00 on the last day of the month or on the last Friday of the month.');
  });

  test('a day of month with all weekdays is every day', () => {
    expect(sentence('0 0 1 * 0-6')).toBe('At 00:00.');
  });

  test('all days of month with a weekday is every day', () => {
    expect(sentence('0 0 */1 * 1')).toBe('At 00:00.');
  });

  test('a day of month in a month step', () => {
    expect(sentence('0 0 1 */3 *')).toBe('At 00:00 on day-of-month 1 in every 3rd month.');
  });

  test('a day of month in two months', () => {
    expect(sentence('0 0 1 1,7 *')).toBe('At 00:00 on day-of-month 1 in January and July.');
  });

  test('a stepped month list with one more month lists the months', () => {
    expect(sentence('0 0 1 1,5,9,11 *')).toBe('At 00:00 on day-of-month 1 in January, May, September, and November.');
  });

  test('time ranges on weekdays', () => {
    expect(sentence('*/15 9-17 * * 1-5')).toBe(
      'At every 15th minute past every hour from 9 through 17 on every day-of-week from Monday through Friday.',
    );
  });

  test('a short expression fills in the missing fields', () => {
    expect(sentence('1')).toBe('At every minute on Monday.');
  });

  test('a predefined expression', () => {
    expect(sentence('@weekdays')).toBe('At 00:00 on every day-of-week from Monday through Friday.');
  });

  test('a changed collection describes the changed fields', () => {
    const { fields } = CronExpressionParser.parse('0 7 * * 1-5');
    const modified = CronFieldCollection.from(fields, { hour: [8], minute: [30], dayOfWeek: [1, 3, 5] });
    expect(modified.describe()).toBe('At 08:30 on Monday, Wednesday, and Friday.');
  });

  test('Sunday set as 7 on a collection is Sunday', () => {
    const { fields } = CronExpressionParser.parse('0 7 * * 1-5');
    expect(CronFieldCollection.from(fields, { dayOfWeek: [7] }).describe()).toBe('At 07:00 on Sunday.');
  });

  test('Sunday set as both 0 and 7 on a collection is said once', () => {
    const { fields } = CronExpressionParser.parse('0 7 * * 1-5');
    expect(CronFieldCollection.from(fields, { dayOfWeek: [0, 7] }).describe()).toBe('At 07:00 on Sunday.');
  });

  test('a last weekday copied as a value to another collection is still the last one', () => {
    const { fields } = CronExpressionParser.parse('0 7 * * 1-5');
    const dayOfWeek = CronExpressionParser.parse('0 0 * * 5L').fields.dayOfWeek.values;
    expect(CronFieldCollection.from(fields, { dayOfWeek }).describe()).toBe(
      'At 07:00 on the last Friday of the month.',
    );
  });

  test('a wildcard day stays every day after the month changes', () => {
    const { fields } = CronExpressionParser.parse('0 0 * 2 *');
    expect(CronFieldCollection.from(fields, { month: [3] }).describe()).toBe('At 00:00 in March.');
  });

  test('a hashed expression shows the values it was given', () => {
    expect(CronExpressionParser.parse('H H * * *', { hashSeed: 'job-1' }).describe()).toBe('At 21:46.');
  });

  test('a field collection gives the same sentence as its expression', () => {
    const interval = CronExpressionParser.parse('5 4 * * *');
    expect(interval.fields.describe()).toBe('At 04:05.');
  });

  test('describing does not move the iterator', () => {
    const interval = CronExpressionParser.parse('0 * * * *', { currentDate: '2026-01-01T00:30:00Z', tz: 'UTC' });
    interval.describe();
    expect(interval.next().toISOString()).toBe('2026-01-01T01:00:00.000Z');
  });

  test('a year is named after the month', () => {
    expect(sentence('0 0 12 25 12 * 2027')).toBe('At 12:00 on day-of-month 25 in December in 2027.');
  });

  test('a list of years is named without the word year', () => {
    expect(sentence('0 0 12 25 12 * 2027,2030,2040')).toBe(
      'At 12:00 on day-of-month 25 in December in 2027, 2030, and 2040.',
    );
  });

  test('a step over all the years names the first and the last one', () => {
    expect(sentence('0 0 12 25 12 * */2')).toBe(
      'At 12:00 on day-of-month 25 in December in every 2nd year from 1970 through 2198.',
    );
  });

  test('a range over all the years names the first and the last one', () => {
    expect(sentence('0 0 12 25 12 * 1970-2199')).toBe(
      'At 12:00 on day-of-month 25 in December in every year from 1970 through 2199.',
    );
  });

  test('a wildcard year is left out', () => {
    expect(sentence('0 0 12 25 12 * *')).toBe('At 12:00 on day-of-month 25 in December.');
  });
});
