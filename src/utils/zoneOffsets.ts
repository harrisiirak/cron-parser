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

/** Minutes east of UTC for a name such as utc+3 or utc-5:30, or null when the name is not one. */
function parseFixedSpecifier(lowered: string): number | null {
  const match = FIXED_SPECIFIER.exec(lowered);
  if (match === null) {
    return null;
  }
  const [, sign, hours, minutes = '0'] = match;
  const total = Number(hours) * 60 + Number(minutes);
  return sign === '-' && total !== 0 ? -total : total;
}

/** The offset in minutes at a whole-millisecond instant, read from Intl wall-clock fields. */
function directOffset(formatter: Intl.DateTimeFormat, instant: number): number {
  const fields: Record<string, string> = {};
  for (const part of formatter.formatToParts(new Date(instant))) {
    fields[part.type] = part.value;
  }
  const year = Number(fields.year);
  const wall = new Date(0);
  wall.setUTCFullYear(fields.era === 'BC' ? 1 - year : year, Number(fields.month) - 1, Number(fields.day));
  wall.setUTCHours(Number(fields.hour), Number(fields.minute), Number(fields.second), 0);

  const wholeSecond = instant - (((instant % MS_PER_SECOND) + MS_PER_SECOND) % MS_PER_SECOND);
  return (wall.getTime() - wholeSecond) / MS_PER_MINUTE;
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
