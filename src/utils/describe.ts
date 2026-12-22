import type { CronFields, FieldRange } from '../CronFieldCollection';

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

/**
 * Describes the parsed fields in one English sentence, such as "At 04:05.".
 * @param {CronFields} fields - The parsed cron fields
 * @param {Compact} compact - Compacts a list of values into ranges
 * @returns {string} The sentence
 */
export function describeFields(fields: CronFields, compact: Compact): string {
  return `At ${describeTime(fields, compact)}${describeMonths(fields, compact)}.`;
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
  return compact(values).flatMap((range) => rangeEntries(range, unit));
}

function rangeEntries(range: FieldRange, unit: Unit): Entry[] {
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
  if (isWholeFieldInSteps(range, unit)) {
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
