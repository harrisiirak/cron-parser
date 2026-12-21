export type ZoneKind = 'system' | 'fixed' | 'iana';

export interface ResolvedTime {
  timestamp: number;
  offset: number;
}

const MAX_TIMESTAMP_MS = 8.64e15;
const MS_PER_SECOND = 1_000;
const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

export const OFFSET_BLOCK_MS = 259_200_000;
const MAX_CACHED_BLOCKS = 4096;

const SYSTEM_NAMES = new Set(['local', 'system', 'default']);
const FIXED_SPECIFIER = /^utc([+-])(\d{1,2})(?::(\d{2}))?$/;
const UTC_SPECIFIER_PREFIX = /^utc[+-]/;

interface OffsetBlock {
  readonly changeAt: number;
  readonly before: number;
  readonly after: number;
}

/**
 * Time zone abstraction mapping UTC timestamps to offsets (minutes east of UTC)
 * and resolving local wall-clock times to UTC timestamps.
 */
export abstract class TimeZone {
  static readonly #ianaZones = new Map<string, IanaZone | null>();

  /**
   * Returns the host system time zone.
   *
   * @returns {TimeZone} The shared system time zone.
   */
  static get system(): TimeZone {
    return SYSTEM_ZONE;
  }

  /**
   * Returns a fixed-offset time zone.
   *
   * @param {number} minutes - Constant offset in minutes east of UTC.
   * @returns {TimeZone} A fixed-offset time zone.
   */
  static fixed(minutes: number): TimeZone {
    return Object.is(minutes, 0) ? UTC_ZONE : new FixedZone(minutes);
  }

  /**
   * Looks up a time zone via `Intl.DateTimeFormat`, rejecting system aliases and `UTC±` specifiers.
   *
   * @param {string} name - Exact time zone identifier to pass to `Intl.DateTimeFormat`.
   * @returns {TimeZone | null} The cached `'iana'` time zone, or `null` if rejected or unrecognized.
   */
  static iana(name: string): TimeZone | null {
    let zone = TimeZone.#ianaZones.get(name);
    if (zone === undefined) {
      const lowered = name.toLowerCase();
      zone = SYSTEM_NAMES.has(lowered) || UTC_SPECIFIER_PREFIX.test(lowered) ? null : IanaZone.tryCreate(name);
      TimeZone.#ianaZones.set(name, zone);
    }
    return zone;
  }

  /**
   * Resolves a time zone identifier (system alias, `UTC`/`GMT`, `UTC±H[:MM]`, or IANA name).
   *
   * @param {string | null} [name] - Time zone identifier, alias, fixed specifier, or omitted for the system zone.
   * @returns {TimeZone | null} The resolved time zone, or `null` for an empty or unrecognized string.
   */
  static from(name?: string | null): TimeZone | null {
    if (name === undefined || name === null) {
      return SYSTEM_ZONE;
    }
    const lowered = name.toLowerCase();
    if (SYSTEM_NAMES.has(lowered)) {
      return SYSTEM_ZONE;
    }
    if (lowered === 'utc' || lowered === 'gmt') {
      return UTC_ZONE;
    }
    const minutes = parseFixedSpecifier(lowered);
    if (minutes !== null) {
      return TimeZone.fixed(minutes);
    }
    return TimeZone.iana(name);
  }

  abstract readonly kind: ZoneKind;

  /**
   * Returns this time zone's offset at `timestampMs` in minutes east of UTC, or `NaN` if out of Date range.
   *
   * @param {number} timestampMs - UTC timestamp in milliseconds.
   * @returns {number} Offset in minutes east of UTC, or `NaN` when invalid or out of range.
   */
  offset(timestampMs: number): number {
    const wholeMs = toWholeTimestamp(timestampMs);
    return Number.isNaN(wholeMs) ? NaN : this.offsetAt(wholeMs);
  }

  /**
   * Computes this time zone's offset for a whole-millisecond UTC timestamp within the Date range.
   *
   * @param {number} timestampMs - Whole UTC milliseconds within the Date range.
   * @returns {number} Offset in minutes east of UTC.
   * @protected
   */
  protected abstract offsetAt(timestampMs: number): number;

  /**
   * Checks whether this time zone represents the same zone as `other`.
   *
   * @param {TimeZone} other - Time zone to compare against.
   * @returns {boolean} True when both zones represent the same time zone.
   */
  equals(other: TimeZone): boolean {
    return this === other;
  }

  /**
   * Converts a local timestamp to UTC using `initialOffsetMs` as the first estimate.
   * Moves past DST gaps and keeps the matching occurrence for repeated local times.
   *
   * @param {number} localMs - Local timestamp encoded as UTC milliseconds.
   * @param {number} initialOffsetMs - Initial offset estimate in milliseconds east of UTC.
   * @returns {number} UTC timestamp in milliseconds, or `NaN` if an intermediate offset lookup is invalid.
   */
  toUtcTimestamp(localMs: number, initialOffsetMs: number): number {
    const first = localMs - initialOffsetMs;
    const secondOffset = this.offset(first) * MS_PER_MINUTE;
    if (secondOffset === initialOffsetMs) {
      return first;
    }
    const candidate = localMs - secondOffset;
    const thirdOffset = this.offset(candidate) * MS_PER_MINUTE;
    if (thirdOffset === secondOffset) {
      return candidate;
    }
    return localMs - Math.min(secondOffset, thirdOffset);
  }

  /**
   * Resolves a local timestamp to a UTC timestamp and settled offset in minutes east of UTC.
   *
   * @param {number} localMs - Local timestamp encoded as UTC milliseconds.
   * @param {number} initialOffsetMinutes - Initial offset estimate in minutes east of UTC.
   * @returns {ResolvedTime} UTC timestamp and settled offset, or `{ timestamp: NaN, offset: NaN }` if invalid.
   */
  resolveLocalTime(localMs: number, initialOffsetMinutes: number): ResolvedTime {
    let candidate = localMs - initialOffsetMinutes * 60 * 1000;
    const secondOffset = this.offset(candidate);
    if (secondOffset === initialOffsetMinutes) {
      return { timestamp: candidate, offset: initialOffsetMinutes };
    }
    candidate -= (secondOffset - initialOffsetMinutes) * 60 * 1000;
    const thirdOffset = this.offset(candidate);
    if (secondOffset === thirdOffset) {
      return { timestamp: candidate, offset: secondOffset };
    }
    return {
      timestamp: localMs - Math.min(secondOffset, thirdOffset) * 60 * 1000,
      offset: Math.max(secondOffset, thirdOffset),
    };
  }
}

/**
 * Host environment time zone backed by live `Date.prototype.getTimezoneOffset()` calls.
 */
class SystemZone extends TimeZone {
  readonly kind = 'system' as const;

  /**
   * Returns the negated host timezone offset in whole minutes east of UTC.
   *
   * @param {number} timestampMs - Whole UTC milliseconds within the Date range.
   * @returns {number} Whole-minute offset east of UTC.
   * @protected
   */
  protected offsetAt(timestampMs: number): number {
    return -new Date(timestampMs).getTimezoneOffset();
  }
}

/**
 * Time zone with a constant offset in minutes east of UTC.
 */
class FixedZone extends TimeZone {
  readonly kind = 'fixed' as const;
  readonly #minutes: number;

  /**
   * Creates a fixed-offset time zone.
   *
   * @param {number} minutes - Constant offset in minutes east of UTC.
   */
  constructor(minutes: number) {
    super();
    this.#minutes = minutes;
  }

  /**
   * Returns the stored constant offset in minutes east of UTC.
   *
   * @returns {number} Fixed offset in minutes east of UTC.
   * @protected
   */
  protected offsetAt(): number {
    return this.#minutes;
  }

  /**
   * Compares by identity or numeric offset equality against another fixed zone.
   *
   * @param {TimeZone} other - Time zone to compare against.
   * @returns {boolean} True when both zones have the same fixed offset.
   */
  override equals(other: TimeZone): boolean {
    return this === other || (other instanceof FixedZone && this.#minutes === other.#minutes);
  }
}

/**
 * Time zone backed by `Intl.DateTimeFormat` and a bounded cache of 3-day offset blocks.
 */
class IanaZone extends TimeZone {
  readonly kind = 'iana' as const;
  readonly #formatter: Intl.DateTimeFormat;
  readonly #blocks = new Map<number, OffsetBlock>();

  /**
   * Creates an `Intl`-backed time zone wrapping a validated formatter.
   *
   * @param {Intl.DateTimeFormat} formatter - Formatter configured for the time zone.
   * @private
   */
  private constructor(formatter: Intl.DateTimeFormat) {
    super();
    this.#formatter = formatter;
  }

  /**
   * Attempts to construct an `IanaZone` for `name` using `Intl.DateTimeFormat`.
   *
   * @param {string} name - Candidate time zone identifier.
   * @returns {IanaZone | null} A new `IanaZone`, or `null` if rejected by `Intl.DateTimeFormat`.
   */
  static tryCreate(name: string): IanaZone | null {
    try {
      const formatter = new Intl.DateTimeFormat('en-US', {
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
      return new IanaZone(formatter);
    } catch {
      return null;
    }
  }

  /**
   * Looks up the offset at `timestampMs` in the bounded 3-day block cache.
   *
   * @param {number} timestampMs - Whole UTC milliseconds within the Date range.
   * @returns {number} Offset in minutes east of UTC.
   * @protected
   */
  protected offsetAt(timestampMs: number): number {
    const blockIndex = Math.floor(timestampMs / OFFSET_BLOCK_MS);
    let block = this.#blocks.get(blockIndex);
    if (block === undefined) {
      if (this.#blocks.size >= MAX_CACHED_BLOCKS) {
        this.#blocks.clear();
      }
      block = this.#buildBlock(blockIndex);
      this.#blocks.set(blockIndex, block);
    }
    return timestampMs < block.changeAt ? block.before : block.after;
  }

  /**
   * Builds a 3-day offset block, binary-searching for the exact transition millisecond when offsets differ.
   *
   * @param {number} blockIndex - Block index (`Math.floor(timestampMs / OFFSET_BLOCK_MS)`).
   * @returns {OffsetBlock} Offset block covering the 3-day span.
   * @private
   */
  #buildBlock(blockIndex: number): OffsetBlock {
    const first = limitTimestamp(blockIndex * OFFSET_BLOCK_MS);
    const last = limitTimestamp((blockIndex + 1) * OFFSET_BLOCK_MS - 1);
    const firstOffset = this.#readOffset(first);
    const lastOffset = this.#readOffset(last);
    if (firstOffset === lastOffset) {
      return { changeAt: Infinity, before: firstOffset, after: firstOffset };
    }

    let low = first;
    let high = last;
    while (high - low > 1) {
      const middle = low + Math.floor((high - low) / 2);
      if (this.#readOffset(middle) === firstOffset) {
        low = middle;
      } else {
        high = middle;
      }
    }
    return { changeAt: high, before: firstOffset, after: lastOffset };
  }

  /**
   * Reads the UTC offset at `timestampMs` via `formatToParts` and Gregorian day counts.
   *
   * @param {number} timestampMs - Whole UTC milliseconds within the Date range.
   * @returns {number} Offset in minutes east of UTC (may be fractional).
   * @private
   */
  #readOffset(timestampMs: number): number {
    const fields: Record<string, string> = {};
    for (const part of this.#formatter.formatToParts(new Date(timestampMs))) {
      fields[part.type] = part.value;
    }
    const year = fields.era === 'BC' ? 1 - Number(fields.year) : Number(fields.year);
    const secondsOfDay = Number(fields.hour) * 3600 + Number(fields.minute) * 60 + Number(fields.second);
    const localMs =
      daysSinceEpoch(year, Number(fields.month), Number(fields.day)) * MS_PER_DAY + secondsOfDay * MS_PER_SECOND;

    const wholeSecond = timestampMs - (((timestampMs % MS_PER_SECOND) + MS_PER_SECOND) % MS_PER_SECOND);
    return (localMs - wholeSecond) / MS_PER_MINUTE;
  }
}

const SYSTEM_ZONE = new SystemZone();
const UTC_ZONE = new FixedZone(0);

/**
 * Truncates `timestampMs` toward zero and checks that it falls within the Date range.
 *
 * @param {number} timestampMs - Candidate UTC timestamp in milliseconds.
 * @returns {number} Whole milliseconds within the Date range, or `NaN` if invalid or out of range.
 */
function toWholeTimestamp(timestampMs: number): number {
  const wholeMs = Math.trunc(timestampMs);
  return Math.abs(wholeMs) <= MAX_TIMESTAMP_MS ? wholeMs : NaN;
}

/**
 * Clamps a finite timestamp to the inclusive Date range.
 *
 * @param {number} timestampMs - Finite millisecond timestamp.
 * @returns {number} Clamped timestamp within `[-8.64e15, 8.64e15]`.
 */
function limitTimestamp(timestampMs: number): number {
  return Math.max(-MAX_TIMESTAMP_MS, Math.min(MAX_TIMESTAMP_MS, timestampMs));
}

/**
 * Parses a lowercased fixed-offset specifier (e.g. `utc+3`, `utc-5:30`) into minutes east of UTC.
 *
 * @param {string} lowered - Lowercased zone specifier string.
 * @returns {number | null} Offset in minutes east of UTC (may be `-0`), or `null` if unmatched.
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
 * Counts Gregorian calendar days since 1970-01-01 (stays finite even beyond the Date range).
 *
 * @param {number} year - Astronomical year (1 BC is 0, 2 BC is -1).
 * @param {number} month - One-based month (1 to 12).
 * @param {number} day - One-based day of month.
 * @returns {number} Signed day count relative to 1970-01-01.
 */
function daysSinceEpoch(year: number, month: number, day: number): number {
  const shifted = month <= 2 ? year - 1 : year;
  const era = Math.floor(shifted / 400);
  const yearOfEra = shifted - era * 400;
  const dayOfYear = Math.floor((153 * (month > 2 ? month - 3 : month + 9) + 2) / 5) + day - 1;
  const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146097 + dayOfEra - 719468;
}
