import { CronExpressionParser } from '../src/CronExpressionParser';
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
});
