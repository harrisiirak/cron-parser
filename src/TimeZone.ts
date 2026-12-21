/**
 * Category of a time zone's offset source: host environment (`system`), constant offset (`fixed`), or
 * runtime `Intl.DateTimeFormat` (`iana`, covering IANA time zone names and any other identifiers such as
 * offset strings like `'+05:30'` that the host runtime's `Intl` accepts).
 */
export type ZoneKind = 'system' | 'fixed' | 'iana';

/**
 * A UTC timestamp paired with the UTC offset in minutes settled on when converting a local date and time.
 */
export interface ResolvedTime {
  /** UTC timestamp in milliseconds since 1970-01-01T00:00:00Z; may be fractional or NaN. */
  timestamp: number;
  /** Offset in minutes east of UTC settled on during conversion; may be fractional or NaN. */
  offset: number;
}

/** Largest timestamp in milliseconds since 1970-01-01T00:00:00Z supported by Date, on either side of zero. */
const MAX_TIMESTAMP_MS = 8.64e15;

/** Milliseconds in one second. */
const MS_PER_SECOND = 1_000;

/** Milliseconds in one minute. */
const MS_PER_MINUTE = 60_000;

/** Milliseconds in one 24-hour day. */
const MS_PER_DAY = 86_400_000;

/** Length of one 3-day cached offset block in milliseconds. */
export const OFFSET_BLOCK_MS = 259_200_000;

/** Maximum number of 3-day offset blocks kept per `Intl`-backed time zone before clearing and recomputing on demand. */
const MAX_CACHED_BLOCKS = 4096;

/** Lowercased aliases that select the host system time zone. */
const SYSTEM_NAMES = new Set(['local', 'system', 'default']);

/** Lowercased fixed-offset specifier pattern (`utc±H[H][:MM]`), such as `utc+3` or `utc-5:30`. */
const FIXED_SPECIFIER = /^utc([+-])(\d{1,2})(?::(\d{2}))?$/;

/** Lowercased prefix marking UTC offset specifiers excluded from `TimeZone.iana` lookup. */
const UTC_SPECIFIER_PREFIX = /^utc[+-]/;

/**
 * A 3-day cache block of UTC timestamps. The cache assumes at most one UTC offset change occurs within any
 * 3-day block.
 */
interface OffsetBlock {
  /** First UTC millisecond where `after` applies, or Infinity when the offset stays constant across the 3 days. */
  readonly changeAt: number;
  /** Offset in minutes east of UTC for timestamps strictly before `changeAt`. */
  readonly before: number;
  /** Offset in minutes east of UTC for timestamps at or after `changeAt`. */
  readonly after: number;
}

/**
 * A time zone, mapping UTC timestamps to UTC offsets (minutes east of UTC) and converting local dates and
 * times (the date and time shown in the zone) to UTC timestamps.
 */
export abstract class TimeZone {
  /**
   * Cache of `Intl`-backed time zones keyed by the exact string passed to `TimeZone.iana` (case-sensitive).
   * Rejected or unrecognized strings are cached as `null` so repeated lookups do not call `Intl.DateTimeFormat`
   * again.
   */
  static readonly #ianaZones = new Map<string, IanaZone | null>();

  /**
   * Returns the host system time zone, which negates `Date.prototype.getTimezoneOffset()` (minutes west of UTC)
   * live on every call to produce whole minutes east of UTC.
   *
   * @returns {TimeZone} The shared system time zone.
   */
  static get system(): TimeZone {
    return SYSTEM_ZONE;
  }

  /**
   * Returns a fixed-offset time zone. Positive zero shares a single instance, while negative zero returns a
   * separate instance so `-0` keeps its sign when `offset()` is read.
   *
   * @param {number} minutes - Constant offset in minutes east of UTC.
   * @returns {TimeZone} A fixed-offset time zone.
   */
  static fixed(minutes: number): TimeZone {
    return Object.is(minutes, 0) ? UTC_ZONE : new FixedZone(minutes);
  }

  /**
   * Looks up a time zone strictly through the runtime's `Intl.DateTimeFormat`, rejecting system aliases
   * (`local`, `system`, `default`) and `UTC±` offset specifiers. Besides IANA names, this accepts any other
   * identifier the runtime's `Intl` recognizes (for example offset identifiers such as `'+05:30'` on runtimes
   * that support them; availability depends on the runtime). Names such as `'utc'` and `'gmt'` return an
   * `'iana'` zone here rather than a `'fixed'` zone. Results are cached by exact input string, including `null`
   * for rejected or unrecognized strings.
   *
   * @param {string} name - Exact time zone identifier to pass to `Intl.DateTimeFormat`.
   * @returns {TimeZone | null} The cached `'iana'` time zone, or `null` if rejected or unrecognized by `Intl`.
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
   * Resolves a time zone identifier: `undefined`, `null`, or a system alias (`local`, `system`, `default` in
   * any letter case) returns the system zone; `'utc'` or `'gmt'` (any case) returns the fixed zero-offset zone;
   * `UTC±H[H][:MM]` returns a fixed zone (keeping `-0` for `UTC-0`, taking written hour and minute digits as
   * given); any other string (including `''`) falls through to `TimeZone.iana`, which accepts whatever the
   * runtime's `Intl.DateTimeFormat` recognizes.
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

  /** Kind of time zone: `'system'`, `'fixed'`, or `'iana'`. */
  abstract readonly kind: ZoneKind;

  /**
   * Returns this time zone's offset at `timestampMs` in minutes east of UTC (positive east of Greenwich,
   * negative west; may be `-0` for a fixed `-0` zone or the system zone at UTC). `Intl`-backed zones
   * (`kind === 'iana'`) return historical offsets with seconds as fractional minutes (for example `-44.5` for
   * `Africa/Monrovia` on 1971-06-01). The system zone (`kind === 'system'`) negates
   * `Date.prototype.getTimezoneOffset()`, which reports whole minutes west of UTC, so the system zone always
   * returns whole minutes east of UTC (for example, under `TZ=Africa/Monrovia` on 1971-06-01 the native method
   * returns `+44` and the system zone returns `-44`). Fixed zones (`kind === 'fixed'`) return the exact
   * `minutes` value they were constructed with (whole minutes for `UTC±H[H][:MM]` specifiers). The input is
   * truncated toward zero to whole milliseconds; non-finite inputs and timestamps outside `[-8.64e15, 8.64e15]`
   * return `NaN`.
   *
   * @param {number} timestampMs - UTC timestamp in milliseconds since 1970-01-01T00:00:00Z.
   * @returns {number} Offset in minutes east of UTC (may be fractional or `-0`), or `NaN` when `timestampMs` is not finite or outside the `Date` range.
   */
  offset(timestampMs: number): number {
    const wholeMs = toWholeTimestamp(timestampMs);
    return Number.isNaN(wholeMs) ? NaN : this.offsetAt(wholeMs);
  }

  /**
   * Computes this time zone's offset for a whole-millisecond UTC timestamp within `[-8.64e15, 8.64e15]`.
   *
   * @param {number} timestampMs - Whole UTC milliseconds since 1970-01-01T00:00:00Z within the `Date` range.
   * @returns {number} Offset in minutes east of UTC (may be fractional or `-0`).
   * @protected
   */
  protected abstract offsetAt(timestampMs: number): number;

  /**
   * Checks whether this time zone matches `other`. Compares object identity by default; fixed zones override
   * this to compare numeric offsets so `-0` and `+0` match.
   *
   * @param {TimeZone} other - Time zone to compare against.
   * @returns {boolean} True when both zones represent the same time zone.
   */
  equals(other: TimeZone): boolean {
    return this === other;
  }

  /**
   * Converts a local date and time in this zone to a UTC timestamp, starting with a first estimate
   * `localMs - initialOffsetMs` and adjusting once if the offset found there differs.
   *
   * For a skipped local time (when a forward offset change of any length skips over `localMs`), the adjusted
   * lookup crosses the change and the method falls back to `localMs - Math.min(secondOffset, thirdOffset)`,
   * moving forward past the skipped span by the size of the offset change.
   *
   * For a repeated local time (when a backward offset change of any length causes `localMs` to occur twice),
   * an `initialOffsetMs` matching either occurrence's offset returns that occurrence on the first check; an
   * `initialOffsetMs` matching neither occurrence reads the offset at `localMs - initialOffsetMs` and adjusts
   * to whichever occurrence has that offset (or uses the smaller of the two read offsets if they differ).
   *
   * Returns `NaN` when an intermediate offset lookup is invalid (not finite or outside the supported `Date`
   * range `[-8.64e15, 8.64e15]`). Does not range-check the final fallback timestamp; callers check the final
   * timestamp against the `Date` range (`CronDate` turns out-of-range results into `NaN` when storing them).
   *
   * @param {number} localMs - Local date and time encoded as UTC milliseconds since 1970-01-01T00:00:00Z.
   * @param {number} initialOffsetMs - Initial offset estimate in milliseconds east of UTC.
   * @returns {number} UTC timestamp in milliseconds (not range-checked on the fallback path), or `NaN` when an intermediate offset lookup is not finite or outside the `Date` range.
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
   * Converts a local date and time in this zone to a UTC timestamp and settled offset, starting from an
   * initial offset estimate in minutes and adjusting once with the offset found there. Each step scales
   * minutes as `minutes * 60 * 1000` in two subtractions and keeps fractional milliseconds. When the two read
   * offsets differ, the fallback uses `Math.min(secondOffset, thirdOffset)` for `timestamp` and
   * `Math.max(secondOffset, thirdOffset)` for `offset`, so across an offset change the returned `offset` can
   * differ from `this.offset(timestamp)`. Returns `{ timestamp: NaN, offset: NaN }` when an intermediate offset
   * lookup is invalid (not finite or outside the supported `Date` range `[-8.64e15, 8.64e15]`). Does not
   * range-check the final fallback timestamp; callers check the final timestamp against the `Date` range
   * (`DateParser` returns `null` and `CronDate` turns out-of-range results into `NaN` when storing them).
   *
   * @param {number} localMs - Local date and time encoded as UTC milliseconds since 1970-01-01T00:00:00Z.
   * @param {number} initialOffsetMinutes - Initial offset estimate in minutes east of UTC.
   * @returns {ResolvedTime} The UTC timestamp (milliseconds, not range-checked on the fallback path) and settled offset (minutes east of UTC), or `{ timestamp: NaN, offset: NaN }` when an intermediate offset lookup is not finite or outside the `Date` range.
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
 * Host environment time zone backed by live negated `Date.prototype.getTimezoneOffset()` calls.
 */
class SystemZone extends TimeZone {
  /** Time zone kind for the host system zone. */
  readonly kind = 'system' as const;

  /**
   * Reads `Date.prototype.getTimezoneOffset()` live at `timestampMs` (whole minutes west of UTC) and negates
   * it to return whole minutes east of UTC.
   *
   * @param {number} timestampMs - Whole UTC milliseconds within `[-8.64e15, 8.64e15]`.
   * @returns {number} Whole-minute offset east of UTC (may be `-0`).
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
  /** Time zone kind for fixed-offset zones. */
  readonly kind = 'fixed' as const;

  /** Constant offset in minutes east of UTC, keeping `-0` distinct from `+0`. */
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
   * @returns {number} Fixed offset in minutes east of UTC (may be `-0`).
   * @protected
   */
  protected offsetAt(): number {
    return this.#minutes;
  }

  /**
   * Compares by object identity or numeric offset equality against another fixed zone, so `-0` and `+0` match.
   *
   * @param {TimeZone} other - Time zone to compare against.
   * @returns {boolean} True when `other` is the same object or a fixed zone with equal minutes.
   */
  override equals(other: TimeZone): boolean {
    return this === other || (other instanceof FixedZone && this.#minutes === other.#minutes);
  }
}

/**
 * Time zone backed by the runtime's `Intl.DateTimeFormat` and a bounded cache of 3-day offset blocks.
 */
class IanaZone extends TimeZone {
  /** Time zone kind for `Intl`-backed zones. */
  readonly kind = 'iana' as const;

  /** Local-time formatter configured with `en-US` and 24-hour (`h23`) clock for this zone. */
  readonly #formatter: Intl.DateTimeFormat;

  /**
   * Cache of 3-day offset blocks keyed by `Math.floor(timestampMs / OFFSET_BLOCK_MS)`.
   * Cleared whenever adding a new block would exceed `MAX_CACHED_BLOCKS` (4096 blocks); cleared blocks are
   * recomputed on demand without changing results.
   */
  readonly #blocks = new Map<number, OffsetBlock>();

  /**
   * Creates an `Intl`-backed time zone wrapping a validated `Intl.DateTimeFormat`.
   *
   * @param {Intl.DateTimeFormat} formatter - Formatter configured for the time zone.
   * @private
   */
  private constructor(formatter: Intl.DateTimeFormat) {
    super();
    this.#formatter = formatter;
  }

  /**
   * Attempts to construct an `IanaZone` for `name` using `Intl.DateTimeFormat` with the `en-US` locale.
   * Accepts IANA names and any other identifiers (such as offset strings like `'+05:30'`) supported by the
   * host runtime's `Intl`.
   *
   * @param {string} name - Candidate time zone identifier for `Intl.DateTimeFormat`.
   * @returns {IanaZone | null} A new `IanaZone`, or `null` when `Intl.DateTimeFormat` rejects `name`.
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
   * Looks up the offset at `timestampMs` in the 3-day block cache, clearing the cache at 4096 entries before
   * reading and caching a missing block.
   *
   * @param {number} timestampMs - Whole UTC milliseconds within `[-8.64e15, 8.64e15]`.
   * @returns {number} Offset in minutes east of UTC (may be fractional).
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
   * Reads the offsets at both ends of 3-day block `blockIndex` (limited to the supported `Date` range) and,
   * when they differ, binary-searches to the exact first millisecond of the new offset.
   *
   * @param {number} blockIndex - Block index computed as `Math.floor(timestampMs / OFFSET_BLOCK_MS)`.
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
   * Reads the UTC offset at `timestampMs` directly from `Intl.DateTimeFormat.prototype.formatToParts` and
   * Gregorian day counts, supporting sub-minute offsets and both ends of the `Date` range.
   *
   * @param {number} timestampMs - Whole UTC milliseconds within `[-8.64e15, 8.64e15]`.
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

/** Shared instance for the host system time zone, created after `SystemZone` is defined. */
const SYSTEM_ZONE = new SystemZone();

/** Shared instance for the fixed `+0` UTC time zone, created after `FixedZone` is defined. */
const UTC_ZONE = new FixedZone(0);

/**
 * Truncates `timestampMs` toward zero to whole milliseconds and checks that it fits within the `Date` range.
 *
 * @param {number} timestampMs - Candidate UTC timestamp in milliseconds.
 * @returns {number} Whole milliseconds within `[-8.64e15, 8.64e15]`, or `NaN` for out-of-range or non-finite inputs.
 */
function toWholeTimestamp(timestampMs: number): number {
  const wholeMs = Math.trunc(timestampMs);
  return Math.abs(wholeMs) <= MAX_TIMESTAMP_MS ? wholeMs : NaN;
}

/**
 * Limits a finite millisecond timestamp to the inclusive `Date` range `[-8.64e15, 8.64e15]`.
 *
 * @param {number} timestampMs - Finite millisecond timestamp to limit.
 * @returns {number} Timestamp within `[-8.64e15, 8.64e15]`.
 */
function limitTimestamp(timestampMs: number): number {
  return Math.max(-MAX_TIMESTAMP_MS, Math.min(MAX_TIMESTAMP_MS, timestampMs));
}

/**
 * Parses a lowercased fixed-offset specifier such as `utc+3` or `utc-5:30` into minutes east of UTC.
 * A leading minus sign applies to both hours and minutes, so `utc-0` and `utc-00:00` return `-0`. Written
 * hour digits (`0` to `99`) and optional minute digits (`00` to `99`) are taken as given without range limits.
 *
 * @param {string} lowered - Lowercased zone specifier string.
 * @returns {number | null} Offset in minutes east of UTC (may be `-0`), or `null` if `lowered` does not match.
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
 * Counts days from 1970-01-01 to a Gregorian calendar date. Exact even beyond the `Date` range so local
 * timestamps at either extreme of `[-8.64e15, 8.64e15]` stay finite numbers.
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
