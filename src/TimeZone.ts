/**
 * Classification of a time zone's offset source: host environment (`system`), constant offset (`fixed`), or
 * IANA time zone database (`iana`).
 */
export type ZoneKind = 'system' | 'fixed' | 'iana';

/**
 * A resolved instant paired with the UTC offset in minutes settled on during wall-clock resolution.
 */
export interface FixedInstant {
  /** Resolved instant in milliseconds since the Unix epoch; may be fractional or NaN. */
  instant: number;
  /** Offset in minutes east of UTC settled on during resolution; may be fractional or NaN. */
  offset: number;
}

/** Largest instant in milliseconds since the epoch representable by Date, on either side of zero. */
const MAX_INSTANT_MS = 8.64e15;

/** Milliseconds in one second. */
const MS_PER_SECOND = 1_000;

/** Milliseconds in one minute. */
const MS_PER_MINUTE = 60_000;

/** Milliseconds in one 24-hour day. */
const MS_PER_DAY = 86_400_000;

/** Length of one 3-day cell in the IANA offset cache, in milliseconds. */
export const OFFSET_CELL_MS = 259_200_000;

/** Maximum number of 3-day cells retained per IANA zone before clearing and recomputing on demand. */
const MAX_CACHED_CELLS = 4096;

/** Lowercased aliases that resolve to the host system time zone. */
const SYSTEM_NAMES = new Set(['local', 'system', 'default']);

/** Lowercased fixed-offset specifier pattern such as `utc+3` or `utc-5:30`. */
const FIXED_SPECIFIER = /^utc([+-])(\d{1,2})(?::(\d{2}))?$/;

/** Lowercased prefix identifying UTC offset specifiers excluded from IANA lookup. */
const UTC_SPECIFIER_PREFIX = /^utc[+-]/;

/**
 * A 3-day span of instants containing at most one UTC offset change.
 */
interface Cell {
  /** First millisecond where `after` applies, or Infinity when the offset is constant across the cell. */
  readonly split: number;
  /** Offset in minutes east of UTC for instants strictly before `split`. */
  readonly before: number;
  /** Offset in minutes east of UTC for instants at or after `split`. */
  readonly after: number;
}

/**
 * Base time zone mapping instants to UTC offsets and resolving wall-clock times to instants.
 */
export abstract class TimeZone {
  /**
   * Cache of IANA zones keyed by the exact name string passed to `TimeZone.iana` (case-sensitive).
   * Invalid names are cached as null so repeated lookups do not re-invoke Intl.
   */
  static readonly #ianaZones = new Map<string, IanaZone | null>();

  /**
   * Returns the host system time zone, which reads `Date.prototype.getTimezoneOffset()` live on every lookup.
   *
   * @returns {TimeZone} The shared system time zone instance.
   */
  static get system(): TimeZone {
    return SYSTEM_ZONE;
  }

  /**
   * Returns a fixed-offset time zone. Positive zero shares a singleton, while negative zero produces a distinct
   * instance so `-0` preserves its sign on offset reads.
   *
   * @param {number} minutes - Fixed offset in minutes east of UTC.
   * @returns {TimeZone} A fixed-offset time zone instance.
   */
  static fixed(minutes: number): TimeZone {
    return Object.is(minutes, 0) ? UTC_ZONE : new FixedZone(minutes);
  }

  /**
   * Looks up a time zone strictly through `Intl.DateTimeFormat`, rejecting system aliases (`local`, `system`,
   * `default`) and `UTC±` offset specifiers. Names like `'utc'` and `'gmt'` return an `'iana'` zone here rather
   * than a `'fixed'` zone. Lookups are cached by exact input string, including `null` for invalid names.
   *
   * @param {string} name - Exact IANA zone name to look up.
   * @returns {TimeZone | null} The cached IANA time zone, or `null` if rejected or unrecognized by Intl.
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
   * Resolves a zone name according to cron-parser rules: `undefined`, `null`, or a system alias (`local`,
   * `system`, `default` in any case) returns the system zone; `'utc'` or `'gmt'` (any case) returns the fixed
   * zero-offset zone; `UTC±H[H][:MM]` returns a fixed zone (preserving `-0` for `UTC-0`); any other non-empty
   * string falls through to `TimeZone.iana`.
   *
   * @param {string | null} [name] - Zone name, alias, fixed specifier, or omitted for the system zone.
   * @returns {TimeZone | null} The resolved time zone, or `null` for an empty or unrecognized name.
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

  /** Discriminator identifying whether this zone is `'system'`, `'fixed'`, or `'iana'`. */
  abstract readonly kind: ZoneKind;

  /**
   * Returns this zone's UTC offset at `ms` in minutes east of UTC. The offset may be fractional when historical
   * local mean time includes seconds. Input is truncated toward zero to whole milliseconds; non-finite values
   * and instants outside `[-8.64e15, 8.64e15]` return `NaN`.
   *
   * @param {number} ms - Instant in milliseconds since the Unix epoch.
   * @returns {number} Offset in minutes east of UTC, or `NaN` when `ms` is outside the `Date` range.
   */
  offset(ms: number): number {
    const instant = dateInstant(ms);
    return Number.isNaN(instant) ? NaN : this.offsetAt(instant);
  }

  /**
   * Computes this zone's UTC offset for a validated whole-millisecond instant within `[-8.64e15, 8.64e15]`.
   *
   * @param {number} instant - Whole milliseconds since the Unix epoch within the `Date` range.
   * @returns {number} Offset in minutes east of UTC (may be fractional or `-0`).
   * @protected
   */
  protected abstract offsetAt(instant: number): number;

  /**
   * Checks whether this zone represents the same zone as `other`. By default compares object identity; fixed
   * zones override this to compare numeric offsets so `-0` and `+0` match.
   *
   * @param {TimeZone} other - Zone to compare against.
   * @returns {boolean} True when both zones are considered equal.
   */
  equals(other: TimeZone): boolean {
    return this === other;
  }

  /**
   * Resolves a wall-clock time in this zone to a UTC instant using an initial offset guess in milliseconds.
   * A wall-clock time in a forward transition gap advances by the gap; a repeated wall-clock time follows the
   * occurrence selected by `guessOffsetMs`.
   *
   * @param {number} localMs - Wall-clock time encoded as UTC milliseconds since the epoch.
   * @param {number} guessOffsetMs - Initial offset guess in milliseconds east of UTC.
   * @returns {number} Resolved instant in milliseconds since the Unix epoch, or `NaN` when out of range.
   */
  resolveLocal(localMs: number, guessOffsetMs: number): number {
    const first = localMs - guessOffsetMs;
    const secondOffset = this.offset(first) * MS_PER_MINUTE;
    if (secondOffset === guessOffsetMs) {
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
   * Resolves a wall-clock time in this zone to an instant and settled offset using a guess in minutes.
   * Corrections scale minutes by `* 60 * 1000` in two subtraction steps and retain fractional milliseconds.
   * Across an offset transition, the returned `offset` is the value the correction settled on, which can differ
   * from `this.offset(instant)`.
   *
   * @param {number} localMs - Wall-clock time encoded as UTC milliseconds since the epoch.
   * @param {number} guessMinutes - Initial offset guess in minutes east of UTC.
   * @returns {FixedInstant} The resolved instant (milliseconds) and settled offset (minutes east of UTC).
   */
  fixOffset(localMs: number, guessMinutes: number): FixedInstant {
    let utcGuess = localMs - guessMinutes * 60 * 1000;
    const secondOffset = this.offset(utcGuess);
    if (secondOffset === guessMinutes) {
      return { instant: utcGuess, offset: guessMinutes };
    }
    utcGuess -= (secondOffset - guessMinutes) * 60 * 1000;
    const thirdOffset = this.offset(utcGuess);
    if (secondOffset === thirdOffset) {
      return { instant: utcGuess, offset: secondOffset };
    }
    return {
      instant: localMs - Math.min(secondOffset, thirdOffset) * 60 * 1000,
      offset: Math.max(secondOffset, thirdOffset),
    };
  }
}

/**
 * Host environment time zone backed by live `Date.prototype.getTimezoneOffset()` queries.
 */
class SystemZone extends TimeZone {
  /** Zone discriminator for the host system zone. */
  readonly kind = 'system' as const;

  /**
   * Reads the host environment's UTC offset live at `instant`.
   *
   * @param {number} instant - Whole milliseconds since the Unix epoch within the `Date` range.
   * @returns {number} Offset in minutes east of UTC.
   * @protected
   */
  protected offsetAt(instant: number): number {
    return -new Date(instant).getTimezoneOffset();
  }
}

/**
 * Time zone with a constant UTC offset in minutes.
 */
class FixedZone extends TimeZone {
  /** Zone discriminator for fixed-offset zones. */
  readonly kind = 'fixed' as const;

  /** Constant offset in minutes east of UTC, preserving signed zero (`-0`). */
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
   * @param {TimeZone} other - Zone to compare against.
   * @returns {boolean} True when `other` is the same object or a fixed zone with numerically equal minutes.
   */
  override equals(other: TimeZone): boolean {
    return this === other || (other instanceof FixedZone && this.#minutes === other.#minutes);
  }
}

/**
 * IANA time zone backed by an `Intl.DateTimeFormat` instance and a bounded 3-day cell offset cache.
 */
class IanaZone extends TimeZone {
  /** Zone discriminator for IANA zones. */
  readonly kind = 'iana' as const;

  /** Wall-clock formatter configured with `en-US` and `h23` for this IANA zone. */
  readonly #formatter: Intl.DateTimeFormat;

  /**
   * Offset cache keyed by 3-day cell index (`Math.floor(instant / OFFSET_CELL_MS)`).
   * Cleared whenever inserting a new cell would exceed `MAX_CACHED_CELLS` (4096 cells); evicted cells are
   * recomputed on demand without changing results.
   */
  readonly #cells = new Map<number, Cell>();

  /**
   * Creates an IANA zone wrapping a validated `Intl.DateTimeFormat`.
   *
   * @param {Intl.DateTimeFormat} formatter - Formatter configured for the zone.
   * @private
   */
  private constructor(formatter: Intl.DateTimeFormat) {
    super();
    this.#formatter = formatter;
  }

  /**
   * Attempts to construct an `IanaZone` for `name` using `Intl.DateTimeFormat` with the `en-US` locale.
   *
   * @param {string} name - Candidate IANA time zone name.
   * @returns {IanaZone | null} A new `IanaZone`, or `null` if `Intl.DateTimeFormat` rejects `name`.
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
   * Looks up the offset at `instant` in the 3-day cell cache, clearing the map at 4096 entries before
   * probing and caching a missing cell.
   *
   * @param {number} instant - Whole milliseconds since the Unix epoch within the `Date` range.
   * @returns {number} Offset in minutes east of UTC (may be fractional).
   * @protected
   */
  protected offsetAt(instant: number): number {
    const index = Math.floor(instant / OFFSET_CELL_MS);
    let cell = this.#cells.get(index);
    if (cell === undefined) {
      if (this.#cells.size >= MAX_CACHED_CELLS) {
        this.#cells.clear();
      }
      cell = this.#buildCell(index);
      this.#cells.set(index, cell);
    }
    return instant < cell.split ? cell.before : cell.after;
  }

  /**
   * Probes both clamped endpoints of 3-day cell `index` and, when their offsets differ, binary-searches down
   * to the exact first millisecond of the new offset.
   *
   * @param {number} index - Cell index computed as `Math.floor(instant / OFFSET_CELL_MS)`.
   * @returns {Cell} Cell record covering the 3-day span.
   * @private
   */
  #buildCell(index: number): Cell {
    const first = clampInstant(index * OFFSET_CELL_MS);
    const last = clampInstant((index + 1) * OFFSET_CELL_MS - 1);
    const firstOffset = this.#directOffset(first);
    const lastOffset = this.#directOffset(last);
    if (firstOffset === lastOffset) {
      return { split: Infinity, before: firstOffset, after: firstOffset };
    }

    let low = first;
    let high = last;
    while (high - low > 1) {
      const middle = low + Math.floor((high - low) / 2);
      if (this.#directOffset(middle) === firstOffset) {
        low = middle;
      } else {
        high = middle;
      }
    }
    return { split: high, before: firstOffset, after: lastOffset };
  }

  /**
   * Computes the UTC offset at `instant` directly from `Intl.DateTimeFormat.prototype.formatToParts` and
   * proleptic Gregorian day counts, supporting sub-minute offsets and both ends of the `Date` range.
   *
   * @param {number} instant - Whole milliseconds since the Unix epoch within `[-8.64e15, 8.64e15]`.
   * @returns {number} Offset in minutes east of UTC (may be fractional).
   * @private
   */
  #directOffset(instant: number): number {
    const fields: Record<string, string> = {};
    for (const part of this.#formatter.formatToParts(new Date(instant))) {
      fields[part.type] = part.value;
    }
    const year = fields.era === 'BC' ? 1 - Number(fields.year) : Number(fields.year);
    const secondsOfDay = Number(fields.hour) * 3600 + Number(fields.minute) * 60 + Number(fields.second);
    const wallMs =
      dayNumber(year, Number(fields.month), Number(fields.day)) * MS_PER_DAY + secondsOfDay * MS_PER_SECOND;

    const wholeSecond = instant - (((instant % MS_PER_SECOND) + MS_PER_SECOND) % MS_PER_SECOND);
    return (wallMs - wholeSecond) / MS_PER_MINUTE;
  }
}

/** Shared singleton for the host system time zone, initialized after `SystemZone` is defined. */
const SYSTEM_ZONE = new SystemZone();

/** Shared singleton for the fixed `+0` UTC time zone, initialized after `FixedZone` is defined. */
const UTC_ZONE = new FixedZone(0);

/**
 * Truncates `ms` toward zero to whole milliseconds and checks that it falls within the `Date` range.
 *
 * @param {number} ms - Candidate timestamp in milliseconds since the Unix epoch.
 * @returns {number} Whole milliseconds within `[-8.64e15, 8.64e15]`, or `NaN` for out-of-range or non-finite values.
 */
function dateInstant(ms: number): number {
  const instant = Math.trunc(ms);
  return Math.abs(instant) <= MAX_INSTANT_MS ? instant : NaN;
}

/**
 * Clamps a millisecond instant to the inclusive `Date` range `[-8.64e15, 8.64e15]`.
 *
 * @param {number} ms - Millisecond instant to clamp.
 * @returns {number} Clamped instant within `[-8.64e15, 8.64e15]`.
 */
function clampInstant(ms: number): number {
  return Math.max(-MAX_INSTANT_MS, Math.min(MAX_INSTANT_MS, ms));
}

/**
 * Parses a lowercased fixed-offset specifier such as `utc+3` or `utc-5:30` into minutes east of UTC.
 * A leading minus sign applies to both hours and minutes, so `utc-0` and `utc-00:00` return `-0`.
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
 * Counts days from 1970-01-01 to a proleptic Gregorian calendar date. Exact even beyond the `Date` range so
 * wall-clock timestamps at either extreme of `[-8.64e15, 8.64e15]` remain finite numbers.
 *
 * @param {number} year - Astronomical year (1 BC is 0, 2 BC is -1).
 * @param {number} month - One-based month (1 to 12).
 * @param {number} day - One-based day of month.
 * @returns {number} Signed day count relative to 1970-01-01.
 */
function dayNumber(year: number, month: number, day: number): number {
  const shifted = month <= 2 ? year - 1 : year;
  const era = Math.floor(shifted / 400);
  const yearOfEra = shifted - era * 400;
  const dayOfYear = Math.floor((153 * (month > 2 ? month - 3 : month + 9) + 2) / 5) + day - 1;
  const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146097 + dayOfEra - 719468;
}
