import { parseZonedDate } from '../src/utils/parseDate';
import { TimeZone } from '../src/TimeZone';

/** The instant a date string stands for, as the production parser resolves it, or null. */
const parseDate = (text: string, displayZone: TimeZone): number | null =>
  parseZonedDate(text, displayZone)?.instant ?? null;

const utc = TimeZone.from('UTC')!;
const tallinn = TimeZone.from('Europe/Tallinn')!;
const newYork = TimeZone.from('America/New_York')!;

afterEach(() => jest.useRealTimers());

test('an ISO date and time without an offset is wall-clock time in the display zone', () => {
  expect(parseDate('2024-03-10T12:00:00', tallinn)).toBe(Date.UTC(2024, 2, 10, 10));
});

test('an ISO offset fixes the instant', () => {
  expect(parseDate('2024-03-10T12:00:00+05:00', tallinn)).toBe(Date.UTC(2024, 2, 10, 7));
});

test('a zone named in an ISO string wins over its offset', () => {
  expect(parseDate('2024-01-01T12:00+05:00[Europe/Tallinn]', utc)).toBe(Date.UTC(2024, 0, 1, 10));
});

test('an ISO week date resolves to its calendar date', () => {
  expect(parseDate('2024-W10-7', utc)).toBe(Date.UTC(2024, 2, 10));
});

test('an ISO ordinal date resolves to its calendar date', () => {
  expect(parseDate('2024-070', utc)).toBe(Date.UTC(2024, 2, 10));
});

test('an SQL date and time is wall-clock time in the display zone', () => {
  expect(parseDate('2024-03-10 12:00:00', tallinn)).toBe(Date.UTC(2024, 2, 10, 10));
});

test('an SQL string can name its zone', () => {
  expect(parseDate('2024-03-10 12:00:00 Europe/Tallinn', utc)).toBe(Date.UTC(2024, 2, 10, 10));
});

test('a system alias inside an ISO string is rejected', () => {
  expect(parseDate('2024-03-10T12:00[local]', utc)).toBeNull();
});

test('a system alias after an SQL date is rejected', () => {
  expect(parseDate('2024-03-10 12:00 local', utc)).toBeNull();
});

test('an RFC 2822 date uses its own offset', () => {
  expect(parseDate('Sun, 10 Mar 2024 12:00:00 +0200', utc)).toBe(Date.UTC(2024, 2, 10, 10));
});

test('an HTTP date in RFC 850 form is read as UTC', () => {
  expect(parseDate('Sunday, 10-Mar-24 12:00:00 GMT', tallinn)).toBe(Date.UTC(2024, 2, 10, 12));
});

test('an HTTP date in asctime form is read as UTC', () => {
  expect(parseDate('Sun Mar 10 12:00:00 2024', tallinn)).toBe(Date.UTC(2024, 2, 10, 12));
});

test('the fixed format is wall-clock time in the display zone', () => {
  expect(parseDate('Sun, 10 Mar 2024 12:00:00', tallinn)).toBe(Date.UTC(2024, 2, 10, 10));
});

test('the fixed format ignores letter case', () => {
  expect(parseDate('sun, 10 mar 2024 12:00:00', utc)).toBe(Date.UTC(2024, 2, 10, 12));
});

test('a two-digit year up to 60 is in the 2000s', () => {
  expect(parseDate('Saturday, 06-Nov-60 08:49:37 GMT', utc)).toBe(Date.UTC(2060, 10, 6, 8, 49, 37));
});

test('a two-digit year above 60 is in the 1900s', () => {
  expect(parseDate('Monday, 06-Nov-61 08:49:37 GMT', utc)).toBe(Date.UTC(1961, 10, 6, 8, 49, 37));
});

test('a time without a date means today in the interpretation zone', () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-12-20T08:00:00Z'));
  expect(parseDate('12:30', utc)).toBe(Date.UTC(2026, 11, 20, 12, 30));
});

test('a repeated time parsed in summer takes the summer offset', () => {
  jest.useFakeTimers().setSystemTime(new Date('2024-07-01T00:00:00Z'));
  expect(parseDate('2024-11-03T01:30', newYork)).toBe(Date.UTC(2024, 10, 3, 5, 30));
});

test('a repeated time parsed in winter takes the winter offset', () => {
  jest.useFakeTimers().setSystemTime(new Date('2024-01-01T00:00:00Z'));
  expect(parseDate('2024-11-03T01:30', newYork)).toBe(Date.UTC(2024, 10, 3, 6, 30));
});

test('a day that does not exist in its month is rejected', () => {
  expect(parseDate('2024-02-31', utc)).toBeNull();
});

test('hour 24 at zero minutes is midnight at the end of the day', () => {
  expect(parseDate('2024-03-10T24:00', utc)).toBe(Date.UTC(2024, 2, 11));
});

test('hour 24 with minutes is rejected', () => {
  expect(parseDate('2024-03-10T24:01', utc)).toBeNull();
});

test('offset minutes above 59 are taken as written', () => {
  expect(parseDate('2024-03-10T12:00+01:99', utc)).toBe(Date.UTC(2024, 2, 10, 9, 21));
});

test('a weekday name that does not match the date is rejected', () => {
  expect(parseDate('Mon, 10 Mar 2024 12:00:00', utc)).toBeNull();
});

test('a weekday name is compared after hour 24 rolls the date over', () => {
  expect(parseDate('Sat, 31 Mar 2023 24:00:00 +0000', utc)).toBe(Date.UTC(2023, 3, 1));
});

test('an ISO week date is not checked against its weekday again', () => {
  expect(parseDate('2024-W10-7T24:00', utc)).toBe(Date.UTC(2024, 2, 11));
});

test('text that is not a date gives null', () => {
  expect(parseDate('not a date', utc)).toBeNull();
});

test('an RFC 2822 obsolete zone abbreviation gives its fixed offset', () => {
  expect(parseDate('Sun, 10 Mar 2024 12:00:00 EST', utc)).toBe(Date.UTC(2024, 2, 10, 17));
});

test('an RFC 2822 military zone letter gives a zero offset', () => {
  expect(parseDate('Sun, 10 Mar 2024 12:00:00 Z', utc)).toBe(Date.UTC(2024, 2, 10, 12));
});

test('an RFC 2822 abbreviation with no fixed offset is rejected', () => {
  expect(parseDate('Sun, 10 Mar 2024 12:00:00 UT', utc)).toBeNull();
});

test('an RFC 2822 date without a weekday name is accepted', () => {
  expect(parseDate('10 Mar 2024 12:00:00 +0200', utc)).toBe(Date.UTC(2024, 2, 10, 10));
});

test('an ISO Z suffix is UTC', () => {
  expect(parseDate('2024-03-10T12:00:00Z', tallinn)).toBe(Date.UTC(2024, 2, 10, 12));
});

test('a negative offset subtracts its minutes too', () => {
  expect(parseDate('2024-03-10T12:00-05:30', utc)).toBe(Date.UTC(2024, 2, 10, 17, 30));
});

test('an offset of hours alone is whole hours', () => {
  expect(parseDate('2024-03-10T12:00+02', utc)).toBe(Date.UTC(2024, 2, 10, 10));
});

test('a fraction of a second is milliseconds', () => {
  expect(parseDate('2024-03-10T12:00:00.5', utc)).toBe(Date.UTC(2024, 2, 10, 12, 0, 0, 500));
});

test('an ISO year alone is January the first', () => {
  expect(parseDate('2024', utc)).toBe(Date.UTC(2024, 0, 1));
});

test('an ISO year and month alone is the first of that month', () => {
  expect(parseDate('2024-03', utc)).toBe(Date.UTC(2024, 2, 1));
});

test('an ISO ordinal date on the last day of a common year is 31 December', () => {
  expect(parseDate('2023-365', utc)).toBe(Date.UTC(2023, 11, 31));
});

test('an ISO ordinal date past the end of a common year is rejected', () => {
  expect(parseDate('2023-366', utc)).toBeNull();
});

test('an ISO week number past the last week of its year is rejected', () => {
  expect(parseDate('2024-W53-1', utc)).toBeNull();
});

test('a year with 53 ISO weeks has a week 53', () => {
  expect(parseDate('2026-W53-1', utc)).toBe(Date.UTC(2026, 11, 28));
});

test('an ISO week date without a weekday is its Monday', () => {
  expect(parseDate('2024-W10', utc)).toBe(Date.UTC(2024, 2, 4));
});

test('a week date with week 0 and no weekday reads as today at midnight', () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-12-20T08:00:00Z'));
  expect(parseDate('0000-W00', utc)).toBe(Date.UTC(2026, 11, 20));
});

test('an SQL time with a zone name and no date is today in that zone', () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-12-20T23:30:00Z'));
  expect(parseDate('12:00:00 Europe/Tallinn', utc)).toBe(Date.UTC(2026, 11, 21, 10));
});

test('a time with no date is today in the display zone', () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-12-20T23:30:00Z'));
  expect(parseDate('12:00:00', tallinn)).toBe(Date.UTC(2026, 11, 21, 10));
});

test('a four-digit year below 100 is that year', () => {
  expect(parseDate('0050-03-10T12:00', utc)).toBe(new Date('0050-03-10T12:00:00Z').getTime());
});

test('an instant past the range of Date is rejected', () => {
  expect(parseDate('+275760-09-13T12', utc)).toBeNull();
});

test('the last instant of Date is accepted', () => {
  expect(parseDate('+275760-09-13', utc)).toBe(8.64e15);
});

test('a date string near the Unix epoch keeps the fractional instant of the offset correction', () => {
  jest.useFakeTimers().setSystemTime(new Date('1901-01-01T00:00:00Z'));
  expect(parseDate('1970-01-01T02:59:59.999', TimeZone.from('Africa/Addis_Ababa')!)).toBe(-0.9999999990686774);
});
