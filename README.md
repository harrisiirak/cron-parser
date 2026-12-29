# cron-parser

[![Build Status](https://github.com/harrisiirak/cron-parser/actions/workflows/push.yml/badge.svg?branch=master)](https://github.com/harrisiirak/cron-parser/actions/workflows/push.yml)
[![NPM version](https://badge.fury.io/js/cron-parser.png)](http://badge.fury.io/js/cron-parser)
![Statements](https://harrisiirak.github.io/cron-parser/badge-statements.svg)

A JavaScript library for parsing and manipulating cron expressions. Features timezone support, DST handling, and iterator capabilities.

[API documentation](https://harrisiirak.github.io/cron-parser/)

## Requirements

- Node.js >= 18
- TypeScript >= 5

## Installation

```bash
npm install cron-parser
```

## Upgrading from v5 to v6

| Change                                                                                                                 | What to do                                                                                                             |
| ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| The [first `next()` or `prev()`](#date-range-handling) includes a matching `currentDate`.                              | When resuming from a previous run, pass its time plus 1 ms for `next()` or minus 1 ms for `prev()`.                    |
| A search into a [date range](#date-range-handling) can return the matching bound.                                      | To exclude that bound, start at `startDate` plus 1 ms for `next()` or `endDate` minus 1 ms for `prev()`.               |
| `stringify()` keeps explicit seconds, including `0`.                                                                   | Use `stringify(false)` for the old five-field output.                                                                  |
| `7` now means Sunday in hand-built weekday fields, too.                                                                | If `[1, 7]` was meant to run on Mondays only, use `[1]`.                                                               |
| The `DayOfWeekRange` type now accepts values like `'5L'` and rejects standalone `'L'`, which already threw at runtime. | Remove casts for [last-weekday values](#last-day-of-monthweek-support) such as `'5L'`.                                 |
| `NaN` and `''` are no longer accepted as dates.                                                                        | Omit a missing `currentDate` to use `startDate` if set, otherwise now. Pass `Date.now()` to start from now explicitly. |
| Luxon's global `Settings` no longer apply.                                                                             | Pass [`tz` and `currentDate`](#options) explicitly instead of setting the default zone or mocking time through Luxon.  |

```typescript
import { CronExpressionParser } from 'cron-parser';

function nextAfter(cron: string, lastRun: Date, tz: string) {
  return CronExpressionParser.parse(cron, { currentDate: lastRun.getTime() + 1, tz }).next();
}

const lastRun = new Date('2026-01-01T12:00:00Z');
console.log(nextAfter('0 * * * *', lastRun, 'UTC').toISOString()); // 2026-01-01T13:00:00.000Z
```

## Cron Format

```
*    *    *    *    *    *
┬    ┬    ┬    ┬    ┬    ┬
│    │    │    │    │    │
│    │    │    │    │    └─ day of week (0-7, 1L-7L) (0 or 7 is Sun)
│    │    │    │    └────── month (1-12, JAN-DEC)
│    │    │    └─────────── day of month (1-31, L)
│    │    └──────────────── hour (0-23)
│    └───────────────────── minute (0-59)
└────────────────────────── second (0-59, optional)
```

### Special Characters

| Character | Description               | Example                                                                |
| --------- | ------------------------- | ---------------------------------------------------------------------- |
| `*`       | Any value                 | `* * * * *` (every minute)                                             |
| `?`       | Any value (alias for `*`) | `? * * * *` (every minute)                                             |
| `,`       | Value list separator      | `1,2,3 * * * *` (1st, 2nd, and 3rd minute)                             |
| `-`       | Range of values           | `1-5 * * * *` (every minute from 1 through 5)                          |
| `/`       | Step values               | `*/5 * * * *` (every 5th minute)                                       |
| `L`       | Last day of month/week    | `0 0 L * *` (midnight on last day of month)                            |
| `LW`      | Last weekday of month     | `0 0 LW * *` (midnight on last Mon-Fri day of month)                   |
| `#`       | Nth day of month          | `0 0 * * 1#1` (first Monday of month)                                  |
| `H`       | Randomized value          | `H * * * *` (every n minute where n is randomly picked within [0, 59]) |

The value after `#` must be a decimal integer from 1 to 5, specifying the occurrence of the weekday within the month.

### Predefined Expressions

| Expression  | Description                               | Equivalent      |
| ----------- | ----------------------------------------- | --------------- |
| `@yearly`   | Once a year at midnight of January 1      | `0 0 0 1 1 *`   |
| `@annually` | Once a year at midnight of January 1      | `0 0 0 1 1 *`   |
| `@monthly`  | Once a month at midnight of first day     | `0 0 0 1 * *`   |
| `@weekly`   | Once a week at midnight on Sunday         | `0 0 0 * * 0`   |
| `@daily`    | Once a day at midnight                    | `0 0 0 * * *`   |
| `@midnight` | Once a day at midnight                    | `0 0 0 * * *`   |
| `@hourly`   | Once an hour at the beginning of the hour | `0 0 * * * *`   |
| `@minutely` | Once a minute                             | `0 * * * * *`   |
| `@secondly` | Once a second                             | `* * * * * *`   |
| `@weekdays` | Every weekday at midnight                 | `0 0 0 * * 1-5` |
| `@weekends` | Every weekend at midnight                 | `0 0 0 * * 0,6` |

### Field Values

| Field        | Values | Special Characters              | Aliases                        |
| ------------ | ------ | ------------------------------- | ------------------------------ |
| second       | 0-59   | `*` `?` `,` `-` `/` `H`         |                                |
| minute       | 0-59   | `*` `?` `,` `-` `/` `H`         |                                |
| hour         | 0-23   | `*` `?` `,` `-` `/` `H`         |                                |
| day of month | 1-31   | `*` `?` `,` `-` `/` `H` `L`     |                                |
| month        | 1-12   | `*` `?` `,` `-` `/` `H`         | `JAN`-`DEC`                    |
| day of week  | 0-7    | `*` `?` `,` `-` `/` `H` `L` `#` | `SUN`-`SAT` (0 or 7 is Sunday) |

## Options

| Option      | Type                     | Description                                                                                                                 |
| ----------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| currentDate | Date \| string \| number | Current date. Defaults to current local time in UTC. If not provided but startDate is set, startDate is used as currentDate |
| endDate     | Date \| string \| number | End date of iteration range. Sets iteration range end point                                                                 |
| startDate   | Date \| string \| number | Start date of iteration range. Set iteration range start point                                                              |
| tz          | string                   | Timezone (e.g., 'Europe/London')                                                                                            |
| hashSeed    | string                   | A seed to be used in conjunction with the `H` special character                                                             |
| strict      | boolean                  | Enable strict mode validation                                                                                               |

When using string dates, the following formats are supported:

- ISO8601
- HTTP and RFC2822
- SQL

## Basic Usage

### Expression Parsing

```typescript
import { CronExpressionParser } from 'cron-parser';

try {
  const interval = CronExpressionParser.parse('*/2 * * * *');

  // Get next date
  console.log('Next:', interval.next().toString());
  // Get next 3 dates
  console.log(
    'Next 3:',
    interval.take(3).map((date) => date.toString()),
  );

  // Get previous date
  console.log('Previous:', interval.prev().toString());
} catch (err) {
  console.log('Error:', err.message);
}
```

### With Options

```typescript
import { CronExpressionParser } from 'cron-parser';

const options = {
  currentDate: '2023-01-01T00:00:00Z',
  endDate: '2024-01-01T00:00:00Z',
  tz: 'Europe/London',
};

try {
  const interval = CronExpressionParser.parse('0 0 * * *', options);
  console.log('Next:', interval.next().toString());
} catch (err) {
  console.log('Error:', err.message);
}
```

### Date Range Handling

The library applies date bounds while searching for matching occurrences.

The first `next()` or `prev()` call includes `currentDate` when it falls exactly on a scheduled second. Later calls advance past the last returned occurrence. Calling `reset()` starts inclusive iteration again from the reset date.

**startDate as fallback**: If `currentDate` is omitted, it defaults to `startDate` when set, otherwise to the current time.

```typescript
const options = {
  startDate: '2023-01-01T00:00:00Z', // No currentDate provided
};
// currentDate will be set to 2023-01-01T00:00:00Z automatically
const interval = CronExpressionParser.parse('0 0 * * *', options);
```

**Searching towards the range**: If `currentDate` is before `startDate`, `next()` searches from `startDate`. If `currentDate` is after `endDate`, `prev()` searches from `endDate`. In either case a matching bound can be returned. Searching in the opposite direction is out of bounds.

```typescript
const options = {
  currentDate: '2022-01-01T00:00:00Z', // Before startDate
  startDate: '2023-01-01T00:00:00Z',
  endDate: '2024-01-01T00:00:00Z',
};
// next() will search from startDate (2023-01-01T00:00:00Z)
const interval = CronExpressionParser.parse('0 0 * * *', options);
```

**Validation during iteration**: The library validates date bounds during iteration:

```typescript
const options = {
  currentDate: '2024-01-01T00:00:00Z',
  endDate: '2024-01-01T00:00:00Z', // Very close end date
};

const interval = CronExpressionParser.parse('0 0 * * *', options);
console.log('Next:', interval.next().toString()); // Works fine

// This will throw an error because it would exceed endDate
try {
  console.log('Next:', interval.next().toString());
} catch (err) {
  console.log('Error:', err instanceof Error ? err.message : err); // "Out of the time span range"
}
```

### Crontab File Operations

For working with crontab files, use the CronFileParser:

```typescript
import { CronFileParser } from 'cron-parser';

// Async file parsing
try {
  const result = await CronFileParser.parseFile('/path/to/crontab');
  console.log('Variables:', result.variables);
  console.log('Expressions:', result.expressions);
  console.log('Errors:', result.errors);
} catch (err) {
  console.log('Error:', err.message);
}

// Sync file parsing
try {
  const result = CronFileParser.parseFileSync('/path/to/crontab');
  console.log('Variables:', result.variables);
  console.log('Expressions:', result.expressions);
  console.log('Errors:', result.errors);
} catch (err) {
  console.log('Error:', err.message);
}
```

## Advanced Features

### Strict Mode

In several implementations of CRON, it's ambiguous to specify both the Day Of Month and Day Of Week parameters simultaneously, as it's unclear which one should take precedence. Despite this ambiguity, this library allows both parameters to be set by default, although the resultant behavior might not align with your expectations.

To resolve this ambiguity, you can activate the strict mode of the library. When strict mode is enabled, the library enforces several validation rules:

1. **Day Of Month and Day Of Week**: Prevents the simultaneous setting of both Day Of Month and Day Of Week fields
2. **Complete Expression**: Requires all 6 fields to be present in the expression (second, minute, hour, day of month, month, day of week)
3. **Non-empty Expression**: Rejects empty expressions that would otherwise default to '0 \* \* \* \* \*'
4. **Usable Hashed Range and Step**: Rejects a hash the field cannot satisfy - a range reaching outside the field, such as `H(0-5)` in day of month, or a step wider than the range it applies to, such as `H(1-5)/10` (see [Hash support](#hash-support))

These validations help ensure that your cron expressions are unambiguous and correctly formatted.

```typescript
import { CronExpressionParser } from 'cron-parser';

// This will throw an error in strict mode because it uses both dayOfMonth and dayOfWeek
const options = {
  currentDate: new Date('Mon, 12 Sep 2022 14:00:00'),
  strict: true,
};

try {
  // This will throw an error in strict mode
  CronExpressionParser.parse('0 0 12 1-31 * 1', options);
} catch (err) {
  console.log('Error:', err.message);
  // Error: Cannot use both dayOfMonth and dayOfWeek together in strict mode!
}

// This will also throw an error in strict mode because it has fewer than 6 fields
try {
  CronExpressionParser.parse('0 20 15 * *', { strict: true });
} catch (err) {
  console.log('Error:', err.message);
  // Error: Invalid cron expression, expected 6 fields
}

// This will also throw an error in strict mode because a step of 10 cannot fit the range 1-5
try {
  CronExpressionParser.parse('0 H(1-5)/10 * * * *', { strict: true });
} catch (err) {
  console.log('Error:', err.message);
  // Error: Invalid step: 10, wider than the 1-5 range of the minute field
}
```

### Last Day of Month/Week Support

The library supports parsing the range `0L - 7L` in the `weekday` position of the cron expression, where the `L` means "last occurrence of this weekday for the month in progress".

For example, the following expression will run on the last Monday of the month at midnight:

```typescript
import { CronExpressionParser } from 'cron-parser';

// Last Monday of every month at midnight
const lastMonday = CronExpressionParser.parse('0 0 0 * * 1L');

// You can also combine L expressions with other weekday expressions
// This will run every Monday and the last Wednesday of the month
const mixedWeekdays = CronExpressionParser.parse('0 0 0 * * 1,3L');

// Last day of every month
const lastDay = CronExpressionParser.parse('0 0 L * *');

// Last weekday (Monday to Friday) of every month
const lastWeekday = CronExpressionParser.parse('0 0 LW * *');
```

### Using Iterator

```typescript
import { CronExpressionParser } from 'cron-parser';

const interval = CronExpressionParser.parse('0 */2 * * *');

// Using for...of
for (const date of interval) {
  console.log('Iterator value:', date.toString());
  if (someCondition) break;
}

// Using take() for a specific number of iterations
const nextFiveDates = interval.take(5);
console.log(
  'Next 5 dates:',
  nextFiveDates.map((date) => date.toString()),
);
```

### Timezone Support

The library provides robust timezone support, handling DST transitions correctly:

```typescript
import { CronExpressionParser } from 'cron-parser';

const options = {
  currentDate: '2023-03-26T01:00:00',
  tz: 'Europe/London',
};

const interval = CronExpressionParser.parse('0 * * * *', options);

// Will correctly handle DST transition
console.log('Next dates during DST transition:');
console.log(interval.next().toString());
console.log(interval.next().toString());
console.log(interval.next().toString());
```

### Field Manipulation

You can modify cron fields programmatically using `CronFieldCollection.from` and construct a new expression:

```typescript
import { CronExpressionParser, CronFieldCollection, CronHour, CronMinute } from 'cron-parser';

// Parse original expression
const interval = CronExpressionParser.parse('0 7 * * 1-5');

// Create new collection with modified fields using raw values
const modified = CronFieldCollection.from(interval.fields, {
  hour: [8],
  minute: [30],
  dayOfWeek: [1, 3, 5],
});

console.log(modified.stringify()); // "30 8 * * 1,3,5"

// You can also use CronField instances
const modified2 = CronFieldCollection.from(interval.fields, {
  hour: new CronHour([15]),
  minute: new CronMinute([30]),
});

console.log(modified2.stringify()); // "30 15 * * 1-5"
```

The `CronFieldCollection.from` method accepts either CronField instances or raw values that would be valid for creating new CronField instances. This is particularly useful when you need to modify only specific fields while keeping others unchanged.

### Describing an Expression

`describe()` returns a sentence that says when an expression runs:

```typescript
import { CronExpressionParser } from 'cron-parser';

CronExpressionParser.parse('5 4 * * *').describe(); // "At 04:05."
CronExpressionParser.parse('*/15 9-17 * * *').describe(); // "At every 15th minute past every hour from 9 through 17."
CronExpressionParser.parse('0 22 * * 1-5').describe(); // "At 22:00 on every day-of-week from Monday through Friday."
CronExpressionParser.parse('0 0 1 * 1').describe(); // "At 00:00 on day-of-month 1 or on Monday."
```

When both day of month and day of week are restricted, the expression runs on days that match either one, so the sentence joins them with "or" - unless one of them already covers every day, in which case no day is mentioned.

The sentence is built from the parsed fields, so `H` shows the value it was given, and a collection made with `CronFieldCollection.from` can be described too. It is in English with a 24-hour clock, and does not mention the timezone.

### Hash support

The library supports adding [jitter](https://en.wikipedia.org/wiki/Jitter) to the returned intervals using the `H` special character in a field. When `H` is specified instead of `*`, a random value is used (`H` is replaced by `23`, where 23 is picked randomly, within the valid range of the field).

This jitter allows to spread the load when it comes to job scheduling. This feature is inspired by Jenkins's cron syntax.

```typescript
import { CronExpressionParser } from 'cron-parser';

// At 23:<randomized> on every day-of-week from Monday through Friday.
const interval = CronExpressionParser.parse('H 23 * * 1-5');

// At <randomized>:30 everyday.
const interval = CronExpressionParser.parse('30 H * * *');

// At every minutes of <randomized> hour at <randomized> second everyday.
const interval = CronExpressionParser.parse('H * H * * *');

// At every 5th minute starting from a random offset.
// For example, if the random offset is 3, it will run at minutes 3, 8, 13, 18, etc.
const interval = CronExpressionParser.parse('H/5 * * * *');

// At a random minute within the range 0-10 everyday.
const interval = CronExpressionParser.parse('H(0-10) * * * *');

// At every 5th minute starting from a random offset within the range 0-4.
// For example, if the random offset is 2, it will run at minutes 2, 7, 12, 17, etc.
// The random offset is constrained to be less than the step value.
const interval = CronExpressionParser.parse('H(0-29)/5 * * * *');

// At every minute of the third <randomized> day-of-week of the month (e.g. the third Tuesday).
const interval = CronExpressionParser.parse('* * * * H#3');
```

A step only produces several occurrences while it is narrow enough to fit the range more than once. When the step is wider than the range - as in `H(1-5)/10`, or `H/60` in a field whose constraints are narrower than 60 - no step-aligned value is guaranteed to land inside the range, so the field falls back to a single random occurrence within it, exactly as `H(1-5)` would give:

```typescript
import { CronExpressionParser } from 'cron-parser';

// A step of 10 cannot fit the range 1-5, so this behaves like 'H(1-5)':
// one random minute between 1 and 5.
const interval = CronExpressionParser.parse('H(1-5)/10 * * * *');
```

A range is first narrowed to what the field can hold, so `H(0-5)` in day of month picks a day between 1 and 5, and `H(50-100)/60` in the minute field steps across 50-59 rather than the 50-100 that was written. A range with nothing left after narrowing, such as `H(0-0)/40` in day of month, is rejected.

Whether such an expression is a mistake is up to you: enable [strict mode](#strict-mode) to have it rejected instead of falling back.

The randomness is seed-able using the `hashSeed` option of `CronExpressionOptions`:

```typescript
import { CronExpressionParser } from 'cron-parser';

const options = {
  currentDate: '2023-03-26T01:00:00',
  hashSeed: 'main-backup', // Generally, hashSeed would be a job name for example
};

const interval = CronExpressionParser.parse('H * * * H', options);

console.log(interval.stringify()); // "23 * * * 0"

const otherInterval = CronExpressionParser.parse('H * * * H', options);

// Using the same seed will always return the same jitter
console.log(otherInterval.stringify()); // "23 * * * 0"
```

## Contributing

We welcome contributions! Please see our [Contributing Guide](CONTRIBUTING.md) for details on:

- Setting up the development environment
- Code style and standards
- Testing requirements
- Pull request process
- Reporting bugs and requesting features

Participation is governed by the [Code of Conduct](CODE_OF_CONDUCT.md).

## Sponsoring

To support the maintenance of cron-parser, sponsor it on [Ko-fi](https://ko-fi.com/harrisiirak) or [Patreon](https://www.patreon.com/harrisiirak).

## Security

To report a security vulnerability, please follow the [Security Policy](SECURITY.md) rather than opening a public issue.

## License

MIT
