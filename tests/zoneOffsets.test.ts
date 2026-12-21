import { OFFSET_CELL_MS, getIanaZone, getZone, resolveLocal } from '../src/utils/zoneOffsets';

afterEach(() => jest.restoreAllMocks());

describe('zone offsets', () => {
  test('a missing zone name gives the system zone', () => {
    expect(getZone()!.kind).toBe('system');

    const jan = Date.UTC(2024, 0, 1);
    const jul = Date.UTC(2024, 6, 1);
    expect(getZone()!.offset(jan)).toBe(-new Date(jan).getTimezoneOffset());
    expect(getZone()!.offset(jul)).toBe(-new Date(jul).getTimezoneOffset());
  });

  test('local, system and default name the system zone in any letter case', () => {
    expect(getZone('local')!.kind).toBe('system');
    expect(getZone('System')!.kind).toBe('system');
    expect(getZone('DEFAULT')!.kind).toBe('system');
  });

  test('utc and gmt name a fixed zero offset in any letter case', () => {
    expect(getZone('utc')!.kind).toBe('fixed');
    expect(getZone('utc')!.offset(0)).toBe(0);
    expect(getZone('GMT')!.kind).toBe('fixed');
    expect(getZone('GMT')!.offset(0)).toBe(0);
  });

  test('a negative zero in a fixed zone name keeps its sign', () => {
    expect(getZone('UTC-0')!.offset(0)).toBe(-0);
    expect(getZone('utc-00:00')!.offset(0)).toBe(-0);
  });

  test('a UTC specifier with hours is a fixed offset', () => {
    expect(getZone('UTC+3')!.kind).toBe('fixed');
    expect(getZone('UTC+3')!.offset(0)).toBe(180);
  });

  test('a UTC specifier with hours and minutes is a fixed offset', () => {
    expect(getZone('utc-5:30')!.offset(0)).toBe(-330);
  });

  test('an IANA name gives the offset at the instant', () => {
    const tallinn = getZone('Europe/Tallinn')!;
    expect(tallinn.kind).toBe('iana');
    expect(tallinn.offset(Date.UTC(2024, 0, 1))).toBe(120);
    expect(tallinn.offset(Date.UTC(2024, 6, 1))).toBe(180);
  });

  test('an IANA name in another letter case is the same zone', () => {
    expect(getZone('europe/tallinn')!.offset(0)).toBe(180);
  });

  test('an unknown zone name gives null', () => {
    expect(getZone('Foo/Bar')).toBeNull();
  });

  test('an empty zone name gives null', () => {
    expect(getZone('')).toBeNull();
  });

  test('a system alias is not an IANA name', () => {
    expect(getIanaZone('local')).toBeNull();
  });

  test('a UTC specifier is not an IANA name', () => {
    expect(getIanaZone('UTC+3')).toBeNull();
  });

  test('an IANA lookup accepts a name Intl accepts', () => {
    expect(getIanaZone('utc')!.offset(0)).toBe(0);
    expect(getIanaZone('Europe/Tallinn')!.offset(0)).toBe(180);
  });

  test('a name asked for both ways keeps a kind per lookup', () => {
    expect(getIanaZone('gmt')!.kind).toBe('iana');
    expect(getZone('gmt')!.kind).toBe('fixed');
  });

  test('an offset with seconds is fractional minutes', () => {
    const monrovia = getZone('Africa/Monrovia')!;
    expect(monrovia.offset(Date.parse('1971-06-01T00:00:00Z'))).toBe(-44.5);
  });

  test('an instant before 1970 with milliseconds has a whole offset', () => {
    expect(getZone('Europe/Tallinn')!.offset(-1)).toBe(180);
  });

  test('an offset change off a whole minute is placed at its exact millisecond', () => {
    const colombo = getZone('Asia/Colombo')!;
    expect(colombo.offset(Date.parse('1905-12-31T18:40:27.999Z'))).toBe(319.53333333333336);
    expect(colombo.offset(Date.parse('1905-12-31T18:40:28.000Z'))).toBe(330);
  });

  test('two offset changes one week apart are both seen', () => {
    const recife = getZone('America/Recife')!;
    expect(recife.offset(Date.parse('2000-10-01T12:00:00Z'))).toBe(-180);
    expect(recife.offset(Date.parse('2000-10-12T12:00:00Z'))).toBe(-120);
    expect(recife.offset(Date.parse('2000-10-20T12:00:00Z'))).toBe(-180);
  });

  test('two future offset changes one week apart are both seen', () => {
    const hebron = getZone('Asia/Hebron')!;
    expect(hebron.offset(Date.parse('2040-10-15T12:00:00Z'))).toBe(120);
    expect(hebron.offset(Date.parse('2040-10-23T12:00:00Z'))).toBe(180);
    expect(hebron.offset(Date.parse('2040-10-30T12:00:00Z'))).toBe(120);
  });

  test('an instant at the end of the Date range has an offset', () => {
    expect(getZone('Etc/UTC')!.offset(8640000000000000)).toBe(0);
  });

  test('a NaN instant has a NaN offset', () => {
    expect(getZone('Europe/Tallinn')!.offset(NaN)).toBeNaN();
  });

  test('the first instant of the Date range has the offset of its zone', () => {
    // Local mean time of New York, -04:56:02, the same as one millisecond later.
    expect(getZone('America/New_York')!.offset(-8.64e15)).toBe(-296.03333333333336);
  });

  test('the last instant of the Date range has the offset of its zone', () => {
    expect(getZone('Pacific/Kiritimati')!.offset(8.64e15)).toBe(840);
  });

  test('the offset lookup formats with the en-US locale', () => {
    const spy = jest.spyOn(Intl, 'DateTimeFormat');
    expect(getZone('Asia/Bangkok')!.offset(0)).toBe(420);
    expect(spy).toHaveBeenCalledWith('en-US', expect.objectContaining({ timeZone: 'Asia/Bangkok' }));
  });

  test('a repeated lookup in the same cell does not ask Intl again', () => {
    const spy = jest.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts');
    const paris = getZone('Europe/Paris')!;
    const ms = Date.UTC(2024, 0, 1);

    paris.offset(ms);
    const callsAfterFirst = spy.mock.calls.length;
    expect(callsAfterFirst).toBeGreaterThan(0);

    paris.offset(ms + 1000);
    expect(spy.mock.calls.length).toBe(callsAfterFirst);
  });

  test('the offset cache keeps 4096 cells of a zone', () => {
    const spy = jest.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts');
    const chatham = getZone('Pacific/Chatham')!;
    for (let index = 0; index < 4096; index++) {
      chatham.offset(index * OFFSET_CELL_MS);
    }

    const callsBefore = spy.mock.calls.length;
    chatham.offset(0);
    expect(spy.mock.calls.length).toBe(callsBefore);
  });

  test('the offset cache drops its first cell when a 4097th cell is needed', () => {
    const spy = jest.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts');
    const chatham = getZone('Pacific/Chatham')!;
    for (let index = 0; index < 4096; index++) {
      chatham.offset(index * OFFSET_CELL_MS);
    }

    chatham.offset(4096 * OFFSET_CELL_MS);
    const callsBefore = spy.mock.calls.length;
    chatham.offset(0);
    expect(spy.mock.calls.length).toBeGreaterThan(callsBefore);
  });

  test('a wall-clock time that exists resolves to its instant', () => {
    const tallinn = getZone('Europe/Tallinn')!;
    expect(resolveLocal(tallinn, Date.UTC(2024, 0, 1, 12), 120 * 60000)).toBe(Date.UTC(2024, 0, 1, 10));
  });

  test('a wall-clock time with a wrong guess still resolves to its instant', () => {
    const tallinn = getZone('Europe/Tallinn')!;
    expect(resolveLocal(tallinn, Date.UTC(2024, 0, 1, 12), 180 * 60000)).toBe(Date.UTC(2024, 0, 1, 10));
  });

  test('a skipped wall-clock time moves forward by the gap', () => {
    const tallinn = getZone('Europe/Tallinn')!;
    expect(resolveLocal(tallinn, Date.UTC(2024, 2, 31, 3, 30), 120 * 60000)).toBe(Date.UTC(2024, 2, 31, 1, 30));
  });

  test('a repeated wall-clock time with the earlier offset as guess is the first pass', () => {
    const tallinn = getZone('Europe/Tallinn')!;
    expect(resolveLocal(tallinn, Date.UTC(2024, 9, 27, 3, 30), 180 * 60000)).toBe(Date.UTC(2024, 9, 27, 0, 30));
  });

  test('a repeated wall-clock time with the later offset as guess is the second pass', () => {
    const tallinn = getZone('Europe/Tallinn')!;
    expect(resolveLocal(tallinn, Date.UTC(2024, 9, 27, 3, 30), 120 * 60000)).toBe(Date.UTC(2024, 9, 27, 1, 30));
  });
});
