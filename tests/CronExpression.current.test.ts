import CronExpressionParser from '../src';

describe('CronExpression.current()', () => {
  test('returns the starting date even when it does not match the expression', () => {
    const interval = CronExpressionParser.parse('*/5 * * * *', { currentDate: '2023-01-01T12:01:00Z', tz: 'UTC' });
    expect(interval.current().toISOString()).toBe('2023-01-01T12:01:00.000Z');
    expect(interval.next().toISOString()).toBe('2023-01-01T12:05:00.000Z');
  });

  test('returns the cursor after next and prev without exposing it to mutation', () => {
    const interval = CronExpressionParser.parse('*/5 * * * *', { currentDate: '2023-01-01T12:00:00Z', tz: 'UTC' });
    interval.next();
    expect(interval.current().toISOString()).toBe('2023-01-01T12:05:00.000Z');
    interval.current().setMinutes(30);
    interval.prev();
    expect(interval.current().toISOString()).toBe('2023-01-01T12:00:00.000Z');
  });
});
