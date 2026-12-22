import { CronExpressionParser } from '../src/CronExpressionParser';

const sentence = (expression: string) => CronExpressionParser.parse(expression).describe();

describe('describe()', () => {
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
});
