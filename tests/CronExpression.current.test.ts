import CronExpressionParser from '../src';
import { TIME_SPAN_OUT_OF_BOUNDS_ERROR_MESSAGE } from '../src/CronExpression';

describe('CronExpression.current()', () => {
  test('includes an exact match and returns an independent date after next and prev', () => {
    const interval = CronExpressionParser.parse('*/5 * * * *', { currentDate: '2023-01-01T12:00:00Z', tz: 'UTC' });
    expect(interval.current().toISOString()).toBe('2023-01-01T12:00:00.000Z');
    expect(interval.next().toISOString()).toBe('2023-01-01T12:05:00.000Z');
    interval.current().setMinutes(30);
    expect(interval.current().toISOString()).toBe('2023-01-01T12:05:00.000Z');
    const previous = interval.prev();
    expect(previous.toISOString()).toBe('2023-01-01T12:00:00.000Z');
    expect(interval.current().getTime()).toBe(previous.getTime());
  });

  test('previews the first match after a fractional second without consuming it', () => {
    const interval = CronExpressionParser.parse('*/5 * * * *', {
      currentDate: '2023-01-01T12:00:00.500Z',
      tz: 'UTC',
    });
    expect(interval.current().toISOString()).toBe('2023-01-01T12:05:00.000Z');
    expect(interval.next().toISOString()).toBe('2023-01-01T12:05:00.000Z');
  });

  test('includes a matching end date after reset', () => {
    const interval = CronExpressionParser.parse('0 * * * *', {
      currentDate: '2023-01-01T12:30:00Z',
      endDate: '2023-01-01T13:00:00Z',
      tz: 'UTC',
    });
    expect(interval.current().toISOString()).toBe('2023-01-01T13:00:00.000Z');
    interval.reset(new Date('2023-01-01T13:00:00Z'));
    expect(interval.current().toISOString()).toBe('2023-01-01T13:00:00.000Z');
    expect(interval.hasNext()).toBe(false);
  });

  test('leaves the cursor unchanged when no match is in range', () => {
    const interval = CronExpressionParser.parse('0 * * * *', {
      currentDate: '2023-01-01T12:01:00Z',
      endDate: '2023-01-01T12:30:00Z',
      tz: 'UTC',
    });
    expect(() => interval.current()).toThrow(TIME_SPAN_OUT_OF_BOUNDS_ERROR_MESSAGE);
    expect(interval.prev().toISOString()).toBe('2023-01-01T12:00:00.000Z');
  });

  test('returns the occurrence shifted by a daylight saving gap', () => {
    const interval = CronExpressionParser.parse('30 2 * * *', {
      currentDate: '2023-03-12T00:00:00-05:00',
      tz: 'America/New_York',
    });
    const next = interval.next();
    expect(next.toISOString()).toBe('2023-03-12T07:30:00.000Z');
    expect(interval.current().getTime()).toBe(next.getTime());
  });
});
