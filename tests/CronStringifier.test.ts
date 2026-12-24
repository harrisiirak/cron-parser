import { CronExpressionParser } from '../src/CronExpressionParser';
import { CronFieldCollection } from '../src/CronFieldCollection';
import { CronStringifier } from '../src/CronStringifier';
import { CronDayOfWeek, DayOfWeekRange } from '../src/fields';

describe('CronStringifier', () => {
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
