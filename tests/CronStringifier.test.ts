import { CronExpressionParser } from '../src/CronExpressionParser';

describe('CronStringifier', () => {
  test('days of another month are measured against the month of the collection', () => {
    const february = CronExpressionParser.parse('0 0 * 2 *').fields;
    const march = CronExpressionParser.parse('0 0 * 3 *').fields;
    expect(february.stringifyField(february.dayOfMonth)).toBe('*');
    expect(march.stringifyField(february.dayOfMonth)).toBe('1-29');
  });
});
