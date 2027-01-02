import { describe, expect, test } from 'vitest';
import { CronExpressionParser } from '../src/CronExpressionParser.js';
import { CronFieldCollection } from '../src/CronFieldCollection.js';
import { CronStringifier } from '../src/CronStringifier.js';
import { CronDayOfWeek, CronYear, DayOfWeekRange } from '../src/fields/index.js';

const parseFields = (expression: string) =>
  CronExpressionParser.parse(expression, { syntax: { extends: 'default', allow: ['yearField'] } }).fields;

const stringify = (expression: string) => new CronStringifier(parseFields(expression)).stringify();

describe('CronStringifier', () => {
  test('single values are written as they are', () => {
    expect(stringify('5 4 1 2 3')).toBe('5 4 1 2 3');
  });

  test('values without a common step are listed', () => {
    expect(stringify('1,2,4,9 * * * *')).toBe('1,2,4,9 * * * *');
  });

  test('consecutive values are written as a range', () => {
    expect(stringify('1,2,3 * * * *')).toBe('1-3 * * * *');
  });

  test('evenly spaced values are written as a range with a step', () => {
    expect(stringify('20,30,40,50 * * * *')).toBe('20-50/10 * * * *');
  });

  test('a stepped range from 0 that stops early keeps its end', () => {
    expect(stringify('0,10,20,30 * * * *')).toBe('0-30/10 * * * *');
  });

  test('a stepped range that starts above 0 but below its step is listed', () => {
    expect(stringify('5-50/15 * * * *')).toBe('5,20,35,50 * * * *');
  });

  test('a step over the whole field is written as a wildcard step', () => {
    expect(stringify('0,15,30,45 * * * *')).toBe('*/15 * * * *');
  });

  test('a range over the whole field is written as a wildcard', () => {
    expect(stringify('0-59 * * * *')).toBe('* * * * *');
  });

  test('a question mark is kept', () => {
    expect(stringify('0 0 ? * *')).toBe('0 0 ? * *');
  });

  test('a day field that lists every day without a wildcard stays a range', () => {
    expect(stringify('0 0 1-31 * 1')).toBe('0 0 1-31 * 1');
  });

  test('a step across the days of a single short month is written as a wildcard step', () => {
    expect(stringify('0 0 1-29/2 4 *')).toBe('0 0 */2 4 *');
  });

  test('a stepped range followed by LW is not written as a wildcard step', () => {
    expect(stringify('0 0 1-29/14,LW 4 *')).toBe('0 0 1,15,29,LW 4 *');
  });

  test('a step over the days of several months is measured against 31 days', () => {
    expect(stringify('0 0 1-29/2 4,6 *')).toBe('0 0 1,3,5,7,9,11,13,15,17,19,21,23,25,27,29 4,6 *');
  });

  test('a step across the day of week is written as a wildcard step', () => {
    expect(stringify('0 0 * * 0,2,4,6')).toBe('0 0 * * */2');
  });

  test('the last day of the month is kept', () => {
    expect(stringify('0 0 1,L * *')).toBe('0 0 1,L * *');
  });

  test('a last weekday is kept', () => {
    expect(stringify('0 0 * * 5L')).toBe('0 0 * * 5L');
  });

  test('an nth weekday keeps its number', () => {
    expect(stringify('0 0 * * 1#2')).toBe('0 0 * * 1#2');
  });

  test('a 7 is written as Sunday', () => {
    const { fields } = CronExpressionParser.parse('0 0 * * *');
    const collection = CronFieldCollection.from(fields, { dayOfWeek: [1, 7] });
    expect(new CronStringifier(collection).stringify()).toBe('0 0 * * 0,1');
  });

  test('a 7 is written as Sunday when a last weekday follows it', () => {
    const { fields } = CronExpressionParser.parse('0 0 * * *');
    const withLast = [1, 7, '3L'] as unknown as DayOfWeekRange[];
    const collection = CronFieldCollection.from(fields, { dayOfWeek: withLast });
    expect(new CronStringifier(collection).stringify()).toBe('0 0 * * 0,1,3L');
  });

  test('seconds are written when asked for', () => {
    const { fields } = CronExpressionParser.parse('30 5 4 * * *');
    expect(new CronStringifier(fields).stringify(true)).toBe('30 5 4 * * *');
  });

  test('question marks in the minute, hour and day of week are kept', () => {
    expect(stringify('? ? * * ?')).toBe('? ? * * ?');
  });

  test('a question mark day of week is kept next to a set day of month', () => {
    expect(stringify('0 0 16 * ?')).toBe('0 0 16 * ?');
  });

  test('a wildcard day of month stays a wildcard for a single month', () => {
    expect(stringify('* * * 4 *')).toBe('* * * 4 *');
  });

  test('a wildcard day of month stays a wildcard for several months', () => {
    expect(stringify('* * * 4-6 *')).toBe('* * * 4-6 *');
  });

  test('a day of month range is kept for a single month', () => {
    expect(stringify('* * 1-25 4 *')).toBe('* * 1-25 4 *');
  });

  test('a wildcard day of week stays a wildcard when the day of month is set', () => {
    expect(stringify('0 0 16 * *')).toBe('0 0 16 * *');
  });

  test('a wildcard day of month stays a wildcard when the day of week is set', () => {
    expect(stringify('0 0 * * 5')).toBe('0 0 * * 5');
  });

  test('a day of week range over the whole week stays a range', () => {
    expect(stringify('0 0 16 * 0-6')).toBe('0 0 16 * 0-6');
  });

  test('a day of week range from 0 to 7 is written as 0 to 6', () => {
    expect(stringify('0 0 16 * 0-7')).toBe('0 0 16 * 0-6');
  });

  test('a step of 1 over the day of week is written as a range', () => {
    expect(stringify('0 0 16 * */1')).toBe('0 0 16 * 0-6');
  });

  test('Sunday is written once for a range ending in 7 next to a last weekday', () => {
    expect(stringify('0 0 * * 4-7,3L')).toBe('0 0 * * 0,4-6,3L');
  });

  test('Sunday is written once for a step reaching 7 next to a last weekday', () => {
    expect(stringify('0 0 * * 1/3,3L')).toBe('0 0 * * 0,1,4,3L');
  });

  test('Sunday is written once for a step of 7 next to a last weekday', () => {
    expect(stringify('0 0 * * */7,5L')).toBe('0 0 * * 0,5L');
  });

  test('Sunday is written once next to the last Sunday', () => {
    expect(stringify('0 0 * * 6-7,7L')).toBe('0 0 * * 0,6,7L');
  });

  test('every day of the week built by hand without 7 stays a range', () => {
    const { fields } = CronExpressionParser.parse('* * * * *');
    const collection = CronFieldCollection.from(fields, { dayOfWeek: [0, 1, 2, 3, 4, 5, 6] });
    expect(new CronStringifier(collection).stringify()).toBe('* * * * 0-6');
  });

  test('every day of the week built by hand with both 0 and 7 is written as a wildcard', () => {
    const { fields } = CronExpressionParser.parse('* * * * *');
    const collection = CronFieldCollection.from(fields, { dayOfWeek: [0, 1, 2, 3, 4, 5, 6, 7] });
    expect(new CronStringifier(collection).stringify()).toBe('* * * * *');
  });

  test('days of another month are measured against the month of the collection', () => {
    const february = CronExpressionParser.parse('0 0 * 2 *').fields;
    const march = CronExpressionParser.parse('0 0 * 3 *').fields;
    expect(february.stringifyField(february.dayOfMonth)).toBe('*');
    expect(march.stringifyField(february.dayOfMonth)).toBe('1-29');
  });

  test('a day of week from outside the collection prints its own days', () => {
    const { fields } = CronExpressionParser.parse('0 0 * * *');
    expect(fields.stringifyField(new CronDayOfWeek([1, 3]))).toBe('1,3');
  });

  test('a day of week from outside the collection prints its own nth weekday', () => {
    const { fields } = CronExpressionParser.parse('0 0 * * *');
    expect(fields.stringifyField(new CronDayOfWeek([5], { nthDayOfWeek: 2 }))).toBe('5#2');
  });

  test('a day of week from outside the collection prints its own last weekday', () => {
    const { fields } = CronExpressionParser.parse('0 0 * * 1-5');
    const lastFriday = ['5L'] as unknown as DayOfWeekRange[];
    expect(fields.stringifyField(new CronDayOfWeek(lastFriday))).toBe('5L');
  });

  test('a day of week from outside the collection writes a 7 as Sunday', () => {
    const { fields } = CronExpressionParser.parse('0 0 * * 1-5');
    expect(fields.stringifyField(new CronDayOfWeek([1, 7]))).toBe('0,1');
  });

  test('seconds are kept by default when the input had them', () => {
    const { fields } = CronExpressionParser.parse('30 5 4 * * *');
    expect(new CronStringifier(fields).stringify()).toBe('30 5 4 * * *');
  });

  test('zero seconds are kept by default when the input had them', () => {
    const { fields } = CronExpressionParser.parse('0 5 4 * * *');
    expect(new CronStringifier(fields).stringify()).toBe('0 5 4 * * *');
  });

  test('seconds are left out by default when the input had none', () => {
    const { fields } = CronExpressionParser.parse('5 4 * * *');
    expect(new CronStringifier(fields).stringify()).toBe('5 4 * * *');
  });

  test('zero seconds built by hand are left out by default', () => {
    const { fields } = CronExpressionParser.parse('30 5 4 * * *');
    const collection = CronFieldCollection.from(fields, { second: [0] });
    expect(new CronStringifier(collection).stringify()).toBe('5 4 * * *');
  });

  test('other seconds built by hand are kept by default', () => {
    const { fields } = CronExpressionParser.parse('5 4 * * *');
    const collection = CronFieldCollection.from(fields, { second: [30] });
    expect(new CronStringifier(collection).stringify()).toBe('30 5 4 * * *');
  });

  test('seconds are left out when not wanted', () => {
    const { fields } = CronExpressionParser.parse('30 5 4 * * *');
    expect(new CronStringifier(fields).stringify(false)).toBe('5 4 * * *');
  });

  test('a year is written as the last field', () => {
    expect(stringify('0 0 12 25 12 * 2027')).toBe('0 0 12 25 12 * 2027');
  });

  test('a step over all the years is written as a wildcard step', () => {
    expect(stringify('0 0 12 25 12 * 1970-2198/2')).toBe('0 0 12 25 12 * */2');
  });

  test('a wildcard year is kept', () => {
    expect(stringify('0 0 12 25 12 * *')).toBe('0 0 12 25 12 * *');
  });

  test('a range over all the years stays a range', () => {
    expect(stringify('0 0 12 25 12 * 1970-2199')).toBe('0 0 12 25 12 * 1970-2199');
  });

  test('a wildcard year built by hand from one value is written as a wildcard', () => {
    const { fields } = CronExpressionParser.parse('0 0 12 25 12 *');
    const collection = CronFieldCollection.from(fields, { year: new CronYear([2027], { wildcard: true }) });
    expect(new CronStringifier(collection).stringify()).toBe('0 0 12 25 12 * *');
  });

  test('zero seconds are written in front of a year built by hand', () => {
    const { fields } = CronExpressionParser.parse('0 12 25 12 *');
    const collection = CronFieldCollection.from(fields, { year: [2027] });
    expect(new CronStringifier(collection).stringify()).toBe('0 0 12 25 12 * 2027');
  });

  test('a year cannot be written without the seconds', () => {
    expect(() => new CronStringifier(parseFields('0 0 12 25 12 * 2027')).stringify(false)).toThrow(
      /^A year field cannot be written without a seconds field$/,
    );
  });

  test('a wildcard year is left out together with the seconds', () => {
    expect(new CronStringifier(parseFields('0 0 12 25 12 * *')).stringify(false)).toBe('0 12 25 12 *');
  });

  test('the longest text parses again to the same fields', () => {
    const fields = parseFields(
      '0-59/3,1-59/3 0-59/3,1-59/3 0-23/3,1-23/3 1-31/3,2-31/3 1-12/3,2-12/3 ? 1970-2199/3,1971-2199/3',
    );
    expect(parseFields(new CronStringifier(fields).stringify()).serialize()).toEqual(fields.serialize());
  });
});
