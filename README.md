# cron-parser

[![Build Status](https://github.com/harrisiirak/cron-parser/actions/workflows/push.yml/badge.svg?branch=master)](https://github.com/harrisiirak/cron-parser/actions/workflows/push.yml)
[![NPM version](https://badge.fury.io/js/cron-parser.png)](http://badge.fury.io/js/cron-parser)
![Statements](https://harrisiirak.github.io/cron-parser/badge-statements.svg)

A JavaScript library for parsing and manipulating cron expressions. Features timezone support, DST handling, and iterator capabilities.

[API documentation](https://harrisiirak.github.io/cron-parser/)

## Requirements

- Node.js ^20.19.0 || >=22.12.0
- TypeScript >= 5

## Installation

```bash
npm install cron-parser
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

A seventh field, the year, is off by default. See [Year Field](#year-field).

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

When stringifying fields with an nth occurrence, a whole week is written as `*#n`. A partial list of multiple weekdays with `nthDayOfWeek` cannot be represented and throws instead of changing the schedule.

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

| Field              | Values    | Special Characters              | Aliases                        |
| ------------------ | --------- | ------------------------------- | ------------------------------ |
| second             | 0-59      | `*` `?` `,` `-` `/` `H`         |                                |
| minute             | 0-59      | `*` `?` `,` `-` `/` `H`         |                                |
| hour               | 0-23      | `*` `?` `,` `-` `/` `H`         |                                |
| day of month       | 1-31      | `*` `?` `,` `-` `/` `H` `L`     |                                |
| month              | 1-12      | `*` `?` `,` `-` `/` `H`         | `JAN`-`DEC`                    |
| day of week        | 0-7       | `*` `?` `,` `-` `/` `H` `L` `#` | `SUN`-`SAT` (0 or 7 is Sunday) |
| year (`yearField`) | 1970-2199 | `*` `,` `-` `/`                 |                                |

In a day-of-week range, `05-SUN` and `FRI-SUN` both mean `5-7`. The ranges `0-SUN` and `7-SUN` both select only Sunday.

## Options

| Option      | Type                     | Description                                                                                                                 |
| ----------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| currentDate | Date \| string \| number | Current date. Defaults to current local time in UTC. If not provided but startDate is set, startDate is used as currentDate |
| endDate     | Date \| string \| number | End date of iteration range. Sets iteration range end point                                                                 |
| startDate   | Date \| string \| number | Start date of iteration range. Set iteration range start point                                                              |
| tz          | string                   | Timezone (e.g., 'Europe/London')                                                                                            |
| hashSeed    | string                   | A seed to be used in conjunction with the `H` special character                                                             |
| strict      | boolean                  | Enable strict mode validation                                                                                               |
| syntax      | string \| object         | Restricts the accepted cron syntax, see [Restricting Syntax](#restricting-syntax)                                           |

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

The library provides handling of date ranges with automatic adjustment of the `currentDate`:

The first `next()` or `prev()` call includes `currentDate` when it falls exactly on a scheduled second. Later calls advance past the last returned occurrence. Calling `reset()` starts inclusive iteration again from the reset date.

**startDate as fallback**: If `currentDate` is not provided but `startDate` is, the `startDate` will be used as the `currentDate`.

```typescript
const options = {
  startDate: '2023-01-01T00:00:00Z', // No currentDate provided
};
// currentDate will be set to 2023-01-01T00:00:00Z automatically
const interval = CronExpressionParser.parse('0 0 * * *', options);
```

**Automatic clamping**: If `currentDate` is outside the bounds defined by `startDate` and `endDate`, it will be automatically adjusted:

```typescript
const options = {
  currentDate: '2022-01-01T00:00:00Z', // Before startDate
  startDate: '2023-01-01T00:00:00Z',
  endDate: '2024-01-01T00:00:00Z',
};
// currentDate will be clamped to startDate (2023-01-01T00:00:00Z)
const interval = CronExpressionParser.parse('0 0 * * *', options);
```

**Validation during iteration**: While the initial `currentDate` is automatically adjusted, the library still validates date bounds during iteration:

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
  console.log('Error:', err.message); // "Out of the time span range"
}
```

This behavior simplifies working with date ranges by removing the need to manually ensure that `currentDate` is within bounds, reducing confusion and making the API more intuitive.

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
2. **Complete Expression**: Requires all 6 fields to be present in the expression (second, minute, hour, day of month, month, day of week), or 5 fields when the `syntax` option does not allow a seconds field (see [Restricting Syntax](#restricting-syntax)). When the syntax allows `yearField`, the expression may have a seventh field, the year, after those six. A predefined expression such as `@daily` passes, because it stands for all 6 fields.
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

### Restricting Syntax

The `syntax` option makes `parse()` accept only part of the cron syntax and throw for everything else. A form that previews run times for a backend that takes plain cron can use `syntax: 'posix'` to reject `@weekly`, a seconds field or `5L`, which that backend would refuse. Leaving the option out is the same as `default`, which accepts everything except a year field. A year needs the `yearField` feature (see [Year Field](#year-field)).

A preset is one name for a common syntax:

| `CronSyntaxPreset` member | String    | Allowed features                                                               |
| ------------------------- | --------- | ------------------------------------------------------------------------------ |
| `Posix`                   | `posix`   | none                                                                           |
| `Crontab`                 | `crontab` | `predefinedExpressions`, `monthAndWeekdayNames`, `stepValues`, `sundayAsSeven` |
| `Default`                 | `default` | every feature but the year field                                               |

`posix` allows no feature, so it is the POSIX minimum: exactly five fields holding numbers, `*`, lists with `,` and ranges with `-`, and a day of week from 0 to 6.

`default` accepts what the parser accepts without the option, which is every feature but the year field, so it is the base to extend with `deny`.

A feature can be given as the `CronSyntaxFeature` member or as its string. Both mean the same, and the same goes for the presets:

| `CronSyntaxFeature` member   | String                       | Accepts                                                                                                     | Example                                          |
| ---------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `SecondsField`               | `secondsField`               | a sixth field in front, for seconds                                                                         | `0 0 12 * * *`                                   |
| `YearField`                  | `yearField`                  | a seventh field at the end, for years; it has to be allowed by name                                         | `0 0 12 25 12 * 2027`                            |
| `MissingFields`              | `missingFields`              | fewer than five fields, or an empty expression; the missing ones are filled in                              | `0 12 * *`, `''`                                 |
| `PredefinedExpressions`      | `predefinedExpressions`      | the names Linux cron knows: `@yearly`, `@annually`, `@monthly`, `@weekly`, `@daily`, `@midnight`, `@hourly` | `@daily`                                         |
| `ExtraPredefinedExpressions` | `extraPredefinedExpressions` | the names only this library knows: `@minutely`, `@secondly`, `@weekdays`, `@weekends`                       | `@weekdays`                                      |
| `MonthAndWeekdayNames`       | `monthAndWeekdayNames`       | `JAN`-`DEC` and `SUN`-`SAT`, in any case                                                                    | `0 0 * JAN MON-FRI`                              |
| `StepValues`                 | `stepValues`                 | a step after `*`, `?` or a range                                                                            | `*/5 * * * *`, `10-40/10 * * * *`                |
| `StepFromSingleValue`        | `stepFromSingleValue`        | a step after a single value, read as "from this value to the end"                                           | `5/10 * * * *`                                   |
| `SundayAsSeven`              | `sundayAsSeven`              | `7` for Sunday in the day of week                                                                           | `0 0 * * 7`, `0 0 * * 5-7`                       |
| `QuestionMark`               | `questionMark`               | `?` in place of `*`                                                                                         | `0 0 ? * 1`                                      |
| `LastDay`                    | `lastDay`                    | `L` in the day of month, and a weekday followed by `L` in the day of week                                   | `0 0 L * *`, `0 0 * * 5L`                        |
| `LastWeekday`                | `lastWeekday`                | `LW` in the day of month: the last weekday of the month                                                     | `0 0 LW * *`                                     |
| `NthWeekday`                 | `nthWeekday`                 | `#` in the day of week                                                                                      | `0 0 * * 1#2`                                    |
| `HashedValues`               | `hashedValues`               | `H` in any of its forms                                                                                     | `H * * * *`, `H(0-29)/10 * * * *`, `H/5 * * * *` |

An expression is accepted when every feature it uses is allowed. A token that uses two features needs both, so `MON-FRI/2` needs `monthAndWeekdayNames` and `stepValues`. `LW` is a feature of its own, so denying `lastDay` does not reject it. A predefined expression is checked by its name, so `@secondly` also needs `secondsField`.

A definition object builds a syntax inline. `extends` is the syntax to start from, a preset or another definition, `allow` adds features and `deny` removes them. Without `extends` the definition starts from nothing, which is the same as `posix`:

```typescript
import { CronExpressionParser } from 'cron-parser';

// From scratch: steps and nothing else on top of plain cron
CronExpressionParser.parse('*/5 * * * *', { syntax: { allow: ['stepValues'] } });

// From crontab, with seconds added
CronExpressionParser.parse('0 0 12 * * *', { syntax: { extends: 'crontab', allow: ['secondsField'] } });

// From crontab, without Sunday as 7: 0 0 * * 7 would throw
CronExpressionParser.parse('0 0 * * 1', { syntax: { extends: 'crontab', deny: ['sundayAsSeven'] } });

// Everything except seconds and missing fields: 0 12 * * would throw
CronExpressionParser.parse('0 0 L * *', { syntax: { extends: 'default', deny: ['secondsField', 'missingFields'] } });
```

The same kind of definition with the named members only:

```typescript
import { CronExpressionParser, CronSyntaxFeature, CronSyntaxPreset, type CronSyntaxOption } from 'cron-parser';

// From crontab, with seconds and the last day added, and without Sunday as 7
const syntax: CronSyntaxOption = {
  extends: CronSyntaxPreset.Crontab,
  allow: [CronSyntaxFeature.SecondsField, CronSyntaxFeature.LastDay],
  deny: [CronSyntaxFeature.SundayAsSeven],
};

CronExpressionParser.parse('0 0 12 L * *', { syntax });
```

`deny` needs `extends`, so `{ deny: ['stepValues'] }` throws. A feature in both `allow` and `deny` throws too, and so does a key other than `extends`, `allow` and `deny`. In TypeScript a misspelt feature or preset does not compile.

To use a syntax in more than one place, keep the definition in a constant. `satisfies` makes TypeScript check it, and another definition can extend it:

```typescript
import { CronExpressionParser, type CronSyntaxDefinition } from 'cron-parser';

const BACKEND = { extends: 'crontab', allow: ['secondsField'] } satisfies CronSyntaxDefinition;

CronExpressionParser.parse('0 0 12 * * *', { syntax: BACKEND });

// The same without Sunday as 7: 0 0 12 * * 7 would throw
CronExpressionParser.parse('0 0 12 * * 1', { syntax: { extends: BACKEND, deny: ['sundayAsSeven'] } });
```

An expression that uses a feature the syntax does not allow throws a `CronSyntaxError`. It has the `feature` that is not allowed, the `field` it was written in and the `value` as typed. `field` is absent when the feature is not in one field, such as a missing field or a predefined expression. When an expression uses more than one feature the syntax does not allow, only the first one is reported.

A year that the syntax does not allow is reported before the other features that are not allowed, as `yearField` in the field `year`, even when it is not a valid year. The same happens without the `syntax` option, because that is `default`. More than seven fields throw a plain `Error`, `Invalid cron expression, too many fields`.

```typescript
import { CronExpressionParser, CronSyntaxError } from 'cron-parser';

try {
  CronExpressionParser.parse('0 0 * * 5L', { syntax: 'crontab' });
} catch (err) {
  if (err instanceof CronSyntaxError) {
    console.log(err.feature); // "lastDay"
    console.log(err.field); // "dayOfWeek"
    console.log(err.value); // "5L"
    console.log(err.message); // "Syntax error, last day (L) is not allowed in the dayOfWeek field, got value: 5L"
  }
}
```

A wrong `syntax` option throws a plain `Error`, not a `CronSyntaxError`. The syntax is checked after the fields are parsed, so an invalid expression gives its own error first. Only a year that the syntax does not allow is not parsed. A `CronSyntaxError` comes before an error about a time zone or a date. In [strict mode](#strict-mode) the field count is five instead of six when the syntax does not allow a seconds field.

`crontab` follows Vixie cron and cronie, the cron of most Linux systems, but it does not copy them bug for bug. These are the known differences from real cron:

- `@reboot` is never accepted, because it is not a schedule.
- A value that a list names twice is rejected as a duplicate, with or without `syntax`. That covers `0,7` in the day of week, where both name Sunday, and `1-5,3`. Real cron accepts these. The one exception is a day of month that the only listed month never has, when another listed day of the month occurs in it: `0 0 1,31,31 2 *` drops both 31s and is accepted.
- An expression whose days of the month never occur in the listed months is rejected, with or without `syntax`, when the day of week is `*`. That covers `0 0 31 2 *`, which real cron accepts and never runs. A day of week keeps it: `0 0 31 2 1` runs on the Mondays of February, so it is accepted.
- cronie's `~` is not supported.
- Real cron joins the day of month and day of week with AND when either one starts with `*`, so `0 0 */2 * 1` runs only on Mondays that fall on an odd day of the month. This library runs it on every odd day and on every Monday, with or without `syntax`, because the option only accepts or rejects text and does not change what an expression means.

A validator is best built from scratch or from `crontab`. When an update makes the parser accept more on its own, `default` accepts it too.

`stringify()` can return text outside the syntax. `0,15,30,45 * * * *` passes `posix`, and it stringifies to `*/15 * * * *`, which uses steps:

```typescript
import { CronExpressionParser } from 'cron-parser';

CronExpressionParser.parse('0,15,30,45 * * * *', { syntax: 'posix' }).stringify(); // "*/15 * * * *"
```

Fields built without the parser are not checked, such as the ones made with `CronFieldCollection.from`, because there is no text to check.

#### Year Field

A seventh field at the end holds the years that a schedule runs in. It is off by default, so seven fields are rejected unless the `syntax` option allows `yearField`. A year needs the seconds field too, so the syntax also has to allow `secondsField`, as `default` does. The years are 1970 to 2199.

This example allows the year on top of `default`. It runs at noon every day, in 2027 only:

```typescript
import { CronExpressionParser } from 'cron-parser';

const interval = CronExpressionParser.parse('0 0 12 * * * 2027', {
  currentDate: '2027-12-31T00:00:00Z',
  tz: 'UTC',
  syntax: { extends: 'default', allow: ['yearField'] },
});

console.log(interval.next().toISOString()); // 2027-12-31T12:00:00.000Z, the last run
console.log(interval.hasNext()); // false, no year is left
// interval.next() now throws "Out of the time span range"
```

When no year is left, `hasNext()` is false and `next()` throws `Out of the time span range`, the same error as after `endDate`.

A year of `*` restricts nothing, so such a schedule also runs before 1970 and after 2199.

A year of `1970-2199` or `*/1` is not the same as `*`: it names only the years 1970 to 2199, so no run comes after 2199 or before 1970.

`stringify()` writes the year, and the seconds with it. `stringify(false)` leaves out the seconds and a `*` year, but it throws for a restricted year, because that year cannot be left out.

`fields.year` is a `CronYear` when the expression has a year, and `undefined` when it has none. `CronFieldCollection.from(fields, { year: null })` makes a copy of the fields without the year.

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

When reusing all weekday values, `new CronDayOfWeek(values, { nthDayOfWeek: 2 })` matches the second occurrence of each weekday (days 8–14 of the month), just like `*#2`.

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
