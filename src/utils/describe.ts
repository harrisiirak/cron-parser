import type { CronFields, FieldRange } from '../CronFieldCollection';
import type { CronDayOfWeek } from '../fields/CronDayOfWeek';
import { CronMonth } from '../fields/CronMonth';

type Entry = { text: string; single: boolean };
type Unit = { name: string; min: number; length?: number; label?: (value: number) => string };
type Compact = (values: number[]) => FieldRange[];

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SECOND: Unit = { name: 'second', min: 0, length: 60 };
const MINUTE: Unit = { name: 'minute', min: 0, length: 60 };
const HOUR: Unit = { name: 'hour', min: 0, length: 24 };
const MONTH: Unit = { name: 'month', min: 1, length: 12, label: (value) => MONTH_NAMES[value - 1] };
const DAY_OF_MONTH: Unit = { name: 'day-of-month', min: 1 };

const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/**
 * Describes the parsed fields in one English sentence, such as "At 04:05.".
 * @param {CronFields} fields - The parsed cron fields
 * @param {Compact} compact - Compacts a list of values into ranges
 * @returns {string} The sentence
 */
export function describeFields(fields: CronFields, compact: Compact): string {
  return `At ${describeTime(fields, compact)}${describeDays(fields, compact)}${describeMonths(fields, compact)}.`;
}

function describeTime(fields: CronFields, compact: Compact): string {
  const seconds = fields.second.values as number[];
  const minutes = fields.minute.values as number[];
  const hours = fields.hour.values as number[];

  const singleHours = toEntries(hours, HOUR, compact).every((entry) => entry.single);
  if (seconds.length === 1 && minutes.length === 1 && singleHours) {
    return joinList(hours.map((hour) => clockTime(hour, minutes[0], seconds[0])));
  }

  const secondPart = !(seconds.length === 1 && seconds[0] === 0);
  const minuteEvery = minutes.length === MINUTE.length;
  const hourEvery = hours.length === HOUR.length;
  const minuteLeftOut = minuteEvery && hourEvery && secondPart;

  const parts: string[] = [];
  if (secondPart) {
    parts.push(describeValues(seconds, SECOND, compact));
  }
  if (!minuteLeftOut) {
    parts.push(describeValues(minutes, MINUTE, compact));
  }
  if (!hourEvery) {
    parts.push(describeValues(hours, HOUR, compact));
  }
  return parts.join(' past ');
}

function describeMonths(fields: CronFields, compact: Compact): string {
  const months = fields.month.values as number[];
  if (months.length === MONTH.length) {
    return '';
  }
  return ` in ${joinEntries(toEntries(months, MONTH, compact), MONTH)}`;
}

function describeDays(fields: CronFields, compact: Compact): string {
  const { dayOfMonth, dayOfWeek } = fields;
  if (dayOfMonth.isWildcard && dayOfWeek.isWildcard) {
    return '';
  }
  if (dayOfWeek.isWildcard) {
    return coversEveryDayOfMonth(fields) ? '' : ` on ${describeDayOfMonth(fields, compact)}`;
  }
  if (dayOfMonth.isWildcard) {
    return coversEveryDayOfWeek(dayOfWeek) ? '' : ` on ${describeDayOfWeek(dayOfWeek)}`;
  }
  if (coversEveryDayOfMonth(fields) || coversEveryDayOfWeek(dayOfWeek)) {
    return '';
  }
  return ` on ${describeDayOfMonth(fields, compact)} or on ${describeDayOfWeek(dayOfWeek)}`;
}

function coversEveryDayOfMonth(fields: CronFields): boolean {
  const longestMonth = Math.max(...fields.month.values.map((month) => CronMonth.daysInMonth[month - 1]));
  const days = new Set(numbersOf(fields.dayOfMonth.values));
  return Array.from({ length: longestMonth }, (_, index) => index + 1).every((day) => days.has(day));
}

function coversEveryDayOfWeek(dayOfWeek: CronDayOfWeek): boolean {
  return dayOfWeek.nthDay <= 0 && new Set(numbersOf(dayOfWeek.values).map(weekdayPosition)).size === 7;
}

function describeDayOfMonth(fields: CronFields, compact: Compact): string {
  const values = fields.dayOfMonth.values;
  const entries = toEntries(numbersOf(values), DAY_OF_MONTH, compact);
  if (values.includes('L')) {
    entries.push({ text: 'the last day of the month', single: false });
  }
  if (values.includes('LW')) {
    entries.push({ text: 'the last weekday of the month', single: false });
  }
  return joinEntries(entries, DAY_OF_MONTH);
}

function describeDayOfWeek(dayOfWeek: CronDayOfWeek): string {
  const values = dayOfWeek.values;
  const positions = sortedUnique(numbersOf(values).map(weekdayPosition));
  const lastPositions = sortedUnique(stringsOf(values).map((value) => weekdayPosition(parseInt(value, 10))));
  const nth = dayOfWeek.nthDay;

  const parts: string[] = [];
  if (nth > 0) {
    if (positions.length > 0) {
      parts.push(`the ${ordinal(nth)} ${joinList(positions.map(weekdayName))}`);
    }
  } else {
    parts.push(...weekdayEntries(positions));
  }
  parts.push(...lastPositions.map((position) => `the last ${weekdayName(position)}`));

  const text = joinList(parts);
  return nth > 0 || lastPositions.length > 0 ? `${text} of the month` : text;
}

/**
 * Lists the weekdays that run, Monday first. A run of three or more days in
 * a row (Sunday next to Monday) becomes one range; shorter runs are listed.
 * @param {number[]} positions - Weekday positions, sorted, from 0 (Monday) to 6 (Sunday)
 * @returns {string[]} The entries in order
 */
function weekdayEntries(positions: number[]): string[] {
  const present = new Set(positions);
  const entries: { position: number; text: string }[] = [];
  for (const start of positions) {
    if (present.has((start + 6) % 7)) {
      continue;
    }
    let count = 1;
    while (present.has((start + count) % 7)) {
      count++;
    }
    if (count >= 3) {
      const end = (start + count - 1) % 7;
      const text = `every day-of-week from ${weekdayName(start)} through ${weekdayName(end)}`;
      entries.push({ position: start, text });
    } else {
      for (let offset = 0; offset < count; offset++) {
        const position = (start + offset) % 7;
        entries.push({ position, text: weekdayName(position) });
      }
    }
  }
  return entries.sort((a, b) => a.position - b.position).map((entry) => entry.text);
}

/**
 * Maps a day of the week to its position in a Monday-first week, 0 for Monday
 * to 6 for Sunday. Day 7 is Sunday too, so it gives the same position as 0.
 * @param {number} day - A day of the week from 0 to 7
 * @returns {number} The position from 0 to 6
 */
function weekdayPosition(day: number): number {
  return (day + 6) % 7;
}

function weekdayName(position: number): string {
  return WEEKDAY_NAMES[position];
}

function numbersOf(values: readonly (number | string)[]): number[] {
  return values.filter((value): value is number => typeof value === 'number');
}

function stringsOf(values: readonly (number | string)[]): string[] {
  return values.filter((value): value is string => typeof value === 'string');
}

function sortedUnique(values: number[]): number[] {
  return [...new Set(values)].sort((a, b) => a - b);
}

function describeValues(values: number[], unit: Unit, compact: Compact): string {
  if (values.length === unit.length) {
    return `every ${unit.name}`;
  }
  return joinEntries(toEntries(values, unit, compact), unit);
}

function clockTime(hour: number, minute: number, second: number): string {
  const time = `${pad(hour)}:${pad(minute)}`;
  return second === 0 ? time : `${time}:${pad(second)}`;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function toEntries(values: number[], unit: Unit, compact: Compact): Entry[] {
  const ranges = compact(values);
  const onlyRange = ranges.length === 1;
  return ranges.flatMap((range) => rangeEntries(range, unit, onlyRange));
}

function rangeEntries(range: FieldRange, unit: Unit, onlyRange: boolean): Entry[] {
  const start = range.start as number;
  if (range.count === 1) {
    return [valueEntry(start, unit)];
  }
  if (range.count === 2) {
    return [valueEntry(start, unit), valueEntry(range.end as number, unit)];
  }

  const end = range.end as number;
  const step = range.step as number;
  if (step === 1) {
    return [spanEntry(`every ${unit.name}`, start, end, unit)];
  }
  // The short form needs the whole field as one range; another range breaks the step.
  if (onlyRange && isWholeFieldInSteps(range, unit)) {
    return [{ text: `every ${ordinal(step)} ${unit.name}`, single: false }];
  }
  if (range.count === 3) {
    return [valueEntry(start, unit), valueEntry(start + step, unit), valueEntry(end, unit)];
  }
  return [spanEntry(`every ${ordinal(step)} ${unit.name}`, start, end, unit)];
}

function isWholeFieldInSteps(range: FieldRange, unit: Unit): boolean {
  const step = range.step as number;
  return (
    range.start === unit.min &&
    unit.length !== undefined &&
    unit.length % step === 0 &&
    range.count === unit.length / step
  );
}

function valueEntry(value: number, unit: Unit): Entry {
  return { text: valueText(value, unit), single: true };
}

function spanEntry(lead: string, start: number, end: number, unit: Unit): Entry {
  return { text: `${lead} from ${valueText(start, unit)} through ${valueText(end, unit)}`, single: false };
}

function valueText(value: number, unit: Unit): string {
  return unit.label ? unit.label(value) : String(value);
}

function joinEntries(entries: Entry[], unit: Unit): string {
  if (entries.every((entry) => entry.single)) {
    const texts = entries.map((entry) => entry.text);
    return unit.label ? joinList(texts) : `${unit.name} ${joinList(texts)}`;
  }
  return joinList(entries.map((entry) => (entry.single && !unit.label ? `${unit.name} ${entry.text}` : entry.text)));
}

function joinList(items: string[]): string {
  if (items.length <= 2) {
    return items.join(' and ');
  }
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

function ordinal(value: number): string {
  const lastTwoDigits = value % 100;
  if (lastTwoDigits >= 11 && lastTwoDigits <= 13) {
    return `${value}th`;
  }
  switch (value % 10) {
    case 1:
      return `${value}st`;
    case 2:
      return `${value}nd`;
    case 3:
      return `${value}rd`;
    default:
      return `${value}th`;
  }
}
