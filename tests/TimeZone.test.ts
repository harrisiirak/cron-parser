import { OFFSET_BLOCK_MS, TimeZone } from '../src/TimeZone';

afterEach(() => jest.restoreAllMocks());

describe('zone offsets', () => {
  test('a missing zone name gives the system zone', () => {
    expect(TimeZone.from()!.kind).toBe('system');

    const jan = Date.UTC(2024, 0, 1);
    const jul = Date.UTC(2024, 6, 1);
    expect(TimeZone.from()!.offset(jan)).toBe(-new Date(jan).getTimezoneOffset());
    expect(TimeZone.from()!.offset(jul)).toBe(-new Date(jul).getTimezoneOffset());
  });

  test('local, system and default name the system zone in any letter case', () => {
    expect(TimeZone.from('local')!.kind).toBe('system');
    expect(TimeZone.from('System')!.kind).toBe('system');
    expect(TimeZone.from('DEFAULT')!.kind).toBe('system');
  });

  test('utc and gmt name a fixed zero offset in any letter case', () => {
    expect(TimeZone.from('utc')!.kind).toBe('fixed');
    expect(TimeZone.from('utc')!.offset(0)).toBe(0);
    expect(TimeZone.from('GMT')!.kind).toBe('fixed');
    expect(TimeZone.from('GMT')!.offset(0)).toBe(0);
  });

  test('a negative zero in a fixed zone name keeps its sign', () => {
    expect(TimeZone.from('UTC-0')!.offset(0)).toBe(-0);
    expect(TimeZone.from('utc-00:00')!.offset(0)).toBe(-0);
  });

  test('a UTC specifier with hours is a fixed offset', () => {
    expect(TimeZone.from('UTC+3')!.kind).toBe('fixed');
    expect(TimeZone.from('UTC+3')!.offset(0)).toBe(180);
  });

  test('a UTC specifier with hours and minutes is a fixed offset', () => {
    expect(TimeZone.from('utc-5:30')!.offset(0)).toBe(-330);
  });

  test('an IANA name gives the offset at the instant', () => {
    const tallinn = TimeZone.from('Europe/Tallinn')!;
    expect(tallinn.kind).toBe('iana');
    expect(tallinn.offset(Date.UTC(2024, 0, 1))).toBe(120);
    expect(tallinn.offset(Date.UTC(2024, 6, 1))).toBe(180);
  });

  test('an IANA name in another letter case is the same zone', () => {
    expect(TimeZone.from('europe/tallinn')!.offset(0)).toBe(180);
  });

  test('an unknown zone name gives null', () => {
    expect(TimeZone.from('Foo/Bar')).toBeNull();
  });

  test('an empty zone name gives null', () => {
    expect(TimeZone.from('')).toBeNull();
  });

  test('a system alias is not an IANA name', () => {
    expect(TimeZone.iana('local')).toBeNull();
  });

  test('a UTC specifier is not an IANA name', () => {
    expect(TimeZone.iana('UTC+3')).toBeNull();
  });

  test('an IANA lookup accepts a name Intl accepts', () => {
    expect(TimeZone.iana('utc')!.offset(0)).toBe(0);
    expect(TimeZone.iana('Europe/Tallinn')!.offset(0)).toBe(180);
  });

  test('a name asked for both ways keeps a kind per lookup', () => {
    expect(TimeZone.iana('gmt')!.kind).toBe('iana');
    expect(TimeZone.from('gmt')!.kind).toBe('fixed');
  });

  test('an offset with seconds is fractional minutes', () => {
    const monrovia = TimeZone.from('Africa/Monrovia')!;
    expect(monrovia.offset(Date.parse('1971-06-01T00:00:00Z'))).toBe(-44.5);
  });

  test('an instant before 1970 with milliseconds has a whole offset', () => {
    expect(TimeZone.from('Europe/Tallinn')!.offset(-1)).toBe(180);
  });

  test('an offset change off a whole minute is placed at its exact millisecond', () => {
    const colombo = TimeZone.from('Asia/Colombo')!;
    expect(colombo.offset(Date.parse('1905-12-31T18:40:27.999Z'))).toBe(319.53333333333336);
    expect(colombo.offset(Date.parse('1905-12-31T18:40:28.000Z'))).toBe(330);
  });

  test('two offset changes one week apart are both seen', () => {
    const recife = TimeZone.from('America/Recife')!;
    expect(recife.offset(Date.parse('2000-10-01T12:00:00Z'))).toBe(-180);
    expect(recife.offset(Date.parse('2000-10-12T12:00:00Z'))).toBe(-120);
    expect(recife.offset(Date.parse('2000-10-20T12:00:00Z'))).toBe(-180);
  });

  test('two future offset changes one week apart are both seen', () => {
    const hebron = TimeZone.from('Asia/Hebron')!;
    expect(hebron.offset(Date.parse('2040-10-15T12:00:00Z'))).toBe(120);
    expect(hebron.offset(Date.parse('2040-10-23T12:00:00Z'))).toBe(180);
    expect(hebron.offset(Date.parse('2040-10-30T12:00:00Z'))).toBe(120);
  });

  test('an instant at the end of the Date range has an offset', () => {
    expect(TimeZone.from('Etc/UTC')!.offset(8640000000000000)).toBe(0);
  });

  test('a NaN instant has a NaN offset', () => {
    expect(TimeZone.from('Europe/Tallinn')!.offset(NaN)).toBeNaN();
  });

  test('the first instant of the Date range has the offset of its zone', () => {
    // Local mean time of New York, -04:56:02, the same as one millisecond later.
    expect(TimeZone.from('America/New_York')!.offset(-8.64e15)).toBe(-296.03333333333336);
  });

  test('the last instant of the Date range has the offset of its zone', () => {
    expect(TimeZone.from('Pacific/Kiritimati')!.offset(8.64e15)).toBe(840);
  });

  test('the offset lookup formats with the en-US locale', () => {
    const spy = jest.spyOn(Intl, 'DateTimeFormat');
    expect(TimeZone.from('Asia/Bangkok')!.offset(0)).toBe(420);
    expect(spy).toHaveBeenCalledWith('en-US', expect.objectContaining({ timeZone: 'Asia/Bangkok' }));
  });

  test('a repeated lookup in the same cell does not ask Intl again', () => {
    const spy = jest.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts');
    const paris = TimeZone.from('Europe/Paris')!;
    const ms = Date.UTC(2024, 0, 1);

    paris.offset(ms);
    const callsAfterFirst = spy.mock.calls.length;
    expect(callsAfterFirst).toBeGreaterThan(0);

    paris.offset(ms + 1000);
    expect(spy.mock.calls.length).toBe(callsAfterFirst);
  });

  test('the offset cache keeps 4096 cells of a zone', () => {
    const spy = jest.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts');
    const chatham = TimeZone.from('Pacific/Chatham')!;
    for (let index = 0; index < 4096; index++) {
      chatham.offset(index * OFFSET_BLOCK_MS);
    }

    const callsBefore = spy.mock.calls.length;
    chatham.offset(0);
    expect(spy.mock.calls.length).toBe(callsBefore);
  });

  test('the offset cache drops its first cell when a 4097th cell is needed', () => {
    const spy = jest.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts');
    const chatham = TimeZone.from('Pacific/Chatham')!;
    for (let index = 0; index < 4096; index++) {
      chatham.offset(index * OFFSET_BLOCK_MS);
    }

    chatham.offset(4096 * OFFSET_BLOCK_MS);
    const callsBefore = spy.mock.calls.length;
    chatham.offset(0);
    expect(spy.mock.calls.length).toBeGreaterThan(callsBefore);
  });

  test('a wall-clock time that exists resolves to its instant', () => {
    const tallinn = TimeZone.from('Europe/Tallinn')!;
    expect(tallinn.toUtcTimestamp(Date.UTC(2024, 0, 1, 12), 120 * 60000)).toBe(Date.UTC(2024, 0, 1, 10));
  });

  test('a wall-clock time with a wrong guess still resolves to its instant', () => {
    const tallinn = TimeZone.from('Europe/Tallinn')!;
    expect(tallinn.toUtcTimestamp(Date.UTC(2024, 0, 1, 12), 180 * 60000)).toBe(Date.UTC(2024, 0, 1, 10));
  });

  test('a skipped wall-clock time moves forward by the gap', () => {
    const tallinn = TimeZone.from('Europe/Tallinn')!;
    expect(tallinn.toUtcTimestamp(Date.UTC(2024, 2, 31, 3, 30), 120 * 60000)).toBe(Date.UTC(2024, 2, 31, 1, 30));
  });

  test('a repeated wall-clock time with the earlier offset as guess is the first pass', () => {
    const tallinn = TimeZone.from('Europe/Tallinn')!;
    expect(tallinn.toUtcTimestamp(Date.UTC(2024, 9, 27, 3, 30), 180 * 60000)).toBe(Date.UTC(2024, 9, 27, 0, 30));
  });

  test('a repeated wall-clock time with the later offset as guess is the second pass', () => {
    const tallinn = TimeZone.from('Europe/Tallinn')!;
    expect(tallinn.toUtcTimestamp(Date.UTC(2024, 9, 27, 3, 30), 120 * 60000)).toBe(Date.UTC(2024, 9, 27, 1, 30));
  });
});
