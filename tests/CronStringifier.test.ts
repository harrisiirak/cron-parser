import { CronExpressionParser } from '../src/CronExpressionParser';
import { CronFieldCollection } from '../src/CronFieldCollection';
import { CronStringifier } from '../src/CronStringifier';
import { CronDayOfWeek, DayOfWeekRange } from '../src/fields';

const stringify = (expression: string) =>
  new CronStringifier(CronExpressionParser.parse(expression).fields).stringify();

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

  test('a 7 is left out of the day of week', () => {
    const { fields } = CronExpressionParser.parse('0 0 * * *');
    const collection = CronFieldCollection.from(fields, { dayOfWeek: [1, 7] });
    expect(new CronStringifier(collection).stringify()).toBe('0 0 * * 1');
  });

  test('a 7 is left out of the day of week when a last weekday follows it', () => {
    const { fields } = CronExpressionParser.parse('0 0 * * *');
    const withLast = [1, 7, '3L'] as unknown as DayOfWeekRange[];
    const collection = CronFieldCollection.from(fields, { dayOfWeek: withLast });
    expect(new CronStringifier(collection).stringify()).toBe('0 0 * * 1,3L');
  });

  test('seconds are written when asked for', () => {
    const { fields } = CronExpressionParser.parse('30 5 4 * * *');
    expect(new CronStringifier(fields).stringify(true)).toBe('30 5 4 * * *');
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

  test('a day of week from outside the collection leaves out a 7', () => {
    const { fields } = CronExpressionParser.parse('0 0 * * 1-5');
    expect(fields.stringifyField(new CronDayOfWeek([1, 7]))).toBe('1');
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
});
