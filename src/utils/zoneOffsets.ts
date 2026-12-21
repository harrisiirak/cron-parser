export type ZoneKind = 'system' | 'fixed' | 'iana';

export interface Zone {
  readonly kind: ZoneKind;
  /** Minutes east of UTC at the instant. May be fractional. NaN for an instant outside the range of Date, including NaN and infinities. */
  offset(ms: number): number;
}

/** The largest instant a Date can hold, on either side of the epoch. */
const MAX_INSTANT_MS = 8.64e15;
const MS_PER_SECOND = 1_000;
const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

/** Length of one cell of the offset cache. */
export const OFFSET_CELL_MS = 259_200_000; // 3 days

/** Most cells one zone keeps. Past this the cache is cleared, which only costs recomputing cells. */
const MAX_CACHED_CELLS = 4096;

const SYSTEM_NAMES = new Set(['local', 'system', 'default']);
const FIXED_SPECIFIER = /^utc([+-])(\d{1,2})(?::(\d{2}))?$/;
const UTC_SPECIFIER_PREFIX = /^utc[+-]/;

/**
 * A stretch of OFFSET_CELL_MS with at most one offset change.
 * Instants before `split` have `before`; the rest have `after`.
 */
interface Cell {
  readonly split: number;
  readonly before: number;
  readonly after: number;
}

/** Whole milliseconds as Date stores them, or NaN outside the range of Date. */
function dateInstant(ms: number): number {
  const instant = Math.trunc(ms);
  return Math.abs(instant) <= MAX_INSTANT_MS ? instant : NaN;
}

function makeZone(kind: ZoneKind, offsetAt: (instant: number) => number): Zone {
  return {
    kind,
    offset(ms: number): number {
      const instant = dateInstant(ms);
      return Number.isNaN(instant) ? NaN : offsetAt(instant);
    },
  };
}

export function fixedZone(minutes: number): Zone {
  return makeZone('fixed', () => minutes);
}

const systemZone = makeZone('system', (instant) => -new Date(instant).getTimezoneOffset());

/**
 * Minutes east of UTC for a name such as utc+3 or utc-5:30, or null when the name is not one. The minus sign
 * applies to the hours and to the minutes as written, so utc-0 is -0, as the baseline's parser gave it.
 */
function parseFixedSpecifier(lowered: string): number | null {
  const match = FIXED_SPECIFIER.exec(lowered);
  if (match === null) {
    return null;
  }
  const [, sign, hours, minutes = '0'] = match;
  const negative = sign === '-';
  return (negative ? -Number(hours) : Number(hours)) * 60 + (negative ? -Number(minutes) : Number(minutes));
}

/**
 * Whether two zones are one zone for the baseline: the same object, or fixed zones with equal offsets. Equal
 * means equal numbers, so -0 and 0 match.
 */
export function sameZone(a: Zone, b: Zone): boolean {
  return a === b || (a.kind === 'fixed' && b.kind === 'fixed' && a.offset(0) === b.offset(0));
}

/**
 * Days from 1970-01-01 to a proleptic Gregorian date. Day counts stay exact beyond the range of Date, so the
 * wall clock of an instant at either end of that range is still a number.
 */
function dayNumber(year: number, month: number, day: number): number {
  const shifted = month <= 2 ? year - 1 : year;
  const era = Math.floor(shifted / 400);
  const yearOfEra = shifted - era * 400;
  const dayOfYear = Math.floor((153 * (month > 2 ? month - 3 : month + 9) + 2) / 5) + day - 1;
  const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146097 + dayOfEra - 719468;
}

/** The offset in minutes at a whole-millisecond instant, read from Intl wall-clock fields. */
function directOffset(formatter: Intl.DateTimeFormat, instant: number): number {
  const fields: Record<string, string> = {};
  for (const part of formatter.formatToParts(new Date(instant))) {
    fields[part.type] = part.value;
  }
  const year = fields.era === 'BC' ? 1 - Number(fields.year) : Number(fields.year);
  const secondsOfDay = Number(fields.hour) * 3600 + Number(fields.minute) * 60 + Number(fields.second);
  const wallMs = dayNumber(year, Number(fields.month), Number(fields.day)) * MS_PER_DAY + secondsOfDay * MS_PER_SECOND;

  const wholeSecond = instant - (((instant % MS_PER_SECOND) + MS_PER_SECOND) % MS_PER_SECOND);
  return (wallMs - wholeSecond) / MS_PER_MINUTE;
}

function clampInstant(ms: number): number {
  return Math.max(-MAX_INSTANT_MS, Math.min(MAX_INSTANT_MS, ms));
}

/** Probes both ends of a cell and, when they differ, halves down to the first millisecond of the new offset. */
function buildCell(formatter: Intl.DateTimeFormat, index: number): Cell {
  const first = clampInstant(index * OFFSET_CELL_MS);
  const last = clampInstant((index + 1) * OFFSET_CELL_MS - 1);
  const firstOffset = directOffset(formatter, first);
  const lastOffset = directOffset(formatter, last);
  if (firstOffset === lastOffset) {
    return { split: Infinity, before: firstOffset, after: firstOffset };
  }

  let low = first;
  let high = last;
  while (high - low > 1) {
    const middle = low + Math.floor((high - low) / 2);
    if (directOffset(formatter, middle) === firstOffset) {
      low = middle;
    } else {
      high = middle;
    }
  }
  return { split: high, before: firstOffset, after: lastOffset };
}

function createIanaZone(name: string): Zone | null {
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: name,
      hourCycle: 'h23',
      era: 'short',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
  } catch {
    return null;
  }

  const cells = new Map<number, Cell>();
  return makeZone('iana', (instant) => {
    const index = Math.floor(instant / OFFSET_CELL_MS);
    let cell = cells.get(index);
    if (cell === undefined) {
      if (cells.size >= MAX_CACHED_CELLS) {
        cells.clear();
      }
      cell = buildCell(formatter, index);
      cells.set(index, cell);
    }
    return instant < cell.split ? cell.before : cell.after;
  });
}

/** One zone object per distinct name, shared by every CronDate in that zone. */
const ianaZones = new Map<string, Zone | null>();

/** Only names Intl accepts as a time zone, no aliases and no UTC+3 forms. Otherwise null. */
export function getIanaZone(name: string): Zone | null {
  let zone = ianaZones.get(name);
  if (zone === undefined) {
    const lowered = name.toLowerCase();
    zone = SYSTEM_NAMES.has(lowered) || UTC_SPECIFIER_PREFIX.test(lowered) ? null : createIanaZone(name);
    ianaZones.set(name, zone);
  }
  return zone;
}

/** undefined or null name: the system zone. A name that is not a zone, including '': null. */
export function getZone(name?: string | null): Zone | null {
  if (name === undefined || name === null) {
    return systemZone;
  }
  const lowered = name.toLowerCase();
  if (SYSTEM_NAMES.has(lowered)) {
    return systemZone;
  }
  if (lowered === 'utc' || lowered === 'gmt') {
    return fixedZone(0);
  }
  const minutes = parseFixedSpecifier(lowered);
  if (minutes !== null) {
    return fixedZone(minutes);
  }
  return getIanaZone(name);
}

/**
 * Resolves a wall-clock time in a zone to an instant. The guess is tried first; a time in a
 * gap moves forward by the gap, and a repeated time follows the offset the guess points at.
 */
export function resolveLocal(zone: Zone, localMs: number, guessOffsetMs: number): number {
  const offsetMsAt = (instant: number) => zone.offset(instant) * MS_PER_MINUTE;
  const first = localMs - guessOffsetMs;
  const secondOffset = offsetMsAt(first);
  if (secondOffset === guessOffsetMs) {
    return first;
  }
  const candidate = localMs - secondOffset;
  const thirdOffset = offsetMsAt(candidate);
  if (thirdOffset === secondOffset) {
    return candidate;
  }
  return localMs - Math.min(secondOffset, thirdOffset);
}

/** An instant and the offset, in minutes, that the baseline stored with it. */
export interface FixedInstant {
  instant: number;
  offset: number;
}

/**
 * Resolves a wall-clock time in a zone to an instant for the setters and the parser. The guess is in minutes,
 * and each correction is scaled as minutes times 60 then times 1000, with the same two-step subtraction as
 * the baseline, so an offset with seconds rounds the same way. Results are not rounded to whole milliseconds.
 * The offset is the one the correction settled on, which in a window where the offset changes can differ
 * from the zone's offset at the instant; the baseline kept that value.
 */
export function fixOffset(zone: Zone, localMs: number, guessMinutes: number): FixedInstant {
  let utcGuess = localMs - guessMinutes * 60 * 1000;
  const secondOffset = zone.offset(utcGuess);
  if (secondOffset === guessMinutes) {
    return { instant: utcGuess, offset: guessMinutes };
  }
  utcGuess -= (secondOffset - guessMinutes) * 60 * 1000;
  const thirdOffset = zone.offset(utcGuess);
  if (secondOffset === thirdOffset) {
    return { instant: utcGuess, offset: secondOffset };
  }
  return {
    instant: localMs - Math.min(secondOffset, thirdOffset) * 60 * 1000,
    offset: Math.max(secondOffset, thirdOffset),
  };
}
