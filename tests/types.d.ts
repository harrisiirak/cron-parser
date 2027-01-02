import { expectAssignable, expectNotAssignable, expectType } from 'tsd';
import {
  CronExpressionOptions,
  CronFieldCollection,
  CronSyntaxError,
  CronSyntaxFeature,
  CronSyntaxOption,
  CronSyntaxPreset,
  CronYear,
  DayOfMonthRange,
  DayOfWeekLast,
  DayOfWeekRange,
  HourRange,
  MonthRange,
  SixtyRange,
  YearRange,
} from '../src/index.js';
import { Months } from '../src/CronExpressionParser.js';

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
expectAssignable<number>(5);

// Assert that SixtyRange includes 0 and 59
expectAssignable<SixtyRange>(0);
expectAssignable<SixtyRange>(59);

// Assert that SixtyRange does not include -1 and 60
expectNotAssignable<SixtyRange>(-1);
expectNotAssignable<SixtyRange>(60);

// Assert that SixtyRange does not include 0.5 and 58.5
expectNotAssignable<SixtyRange>(0.5);
expectNotAssignable<SixtyRange>(58.5);

// Assert that HourRange includes 0 and 23
expectAssignable<HourRange>(0);
expectAssignable<HourRange>(23);

// Assert that HourRange does not include -1 and 24
expectNotAssignable<HourRange>(-1);
expectNotAssignable<HourRange>(24);

// Assert that HourRange does not include 0.5 and 22.5
expectNotAssignable<HourRange>(0.5);
expectNotAssignable<HourRange>(22.5);

// Assert that DayOfMonthRange includes 1, 31, and 'L'
expectAssignable<DayOfMonthRange>(1);
expectAssignable<DayOfMonthRange>(31);
expectAssignable<DayOfMonthRange>('L');

// Assert that DayOfMonthRange does not include 0 and 32
expectNotAssignable<DayOfMonthRange>(0);
expectNotAssignable<DayOfMonthRange>(32);

// Assert that DayOfMonthRange does not include 0.5 and 30.5
expectNotAssignable<DayOfMonthRange>(0.5);
expectNotAssignable<DayOfMonthRange>(30.5);

// Assert that DayOfMonthRange does not include 'l'
expectNotAssignable<DayOfMonthRange>('l');

// Assert that MonthRange includes 1 and 12
expectAssignable<MonthRange>(1);
expectAssignable<MonthRange>(12);

// Assert that MonthRange does not include 0 and 13
expectNotAssignable<MonthRange>(0);
expectNotAssignable<MonthRange>(13);

// Assert that MonthRange does not include 0.5 and 11.5
expectNotAssignable<MonthRange>(0.5);
expectNotAssignable<MonthRange>(11.5);

// Assert that DayOfWeekRange includes 0 and 7
expectAssignable<DayOfWeekRange>(0);
expectAssignable<DayOfWeekRange>(7);

// Assert that DayOfWeekRange does not include -1 and 8
expectNotAssignable<DayOfWeekRange>(-1);
expectNotAssignable<DayOfWeekRange>(8);

// Assert that DayOfWeekRange does not include 0.5 and 6.5
expectNotAssignable<DayOfWeekRange>(0.5);
expectNotAssignable<DayOfWeekRange>(6.5);

// Assert that DayOfWeekRange includes the last-weekday forms the parser produces
expectAssignable<DayOfWeekRange>('0L');
expectAssignable<DayOfWeekRange>('5L');
expectAssignable<DayOfWeekRange>('7L');

// Assert that DayOfWeekRange does not include a standalone L or out-of-range forms
expectNotAssignable<DayOfWeekRange>('L');
expectNotAssignable<DayOfWeekRange>('8L');
expectNotAssignable<DayOfWeekRange>('l');

// Assert that DayOfWeekLast is only the last-weekday forms
expectAssignable<DayOfWeekLast>('5L');
expectNotAssignable<DayOfWeekLast>('L');
expectNotAssignable<DayOfWeekLast>('8L');
expectNotAssignable<DayOfWeekLast>(5);

// Assert the MonthsEnum
expectAssignable<keyof typeof Months>('jan');

// Assert that the syntax option accepts a preset and rejects any other name
expectAssignable<CronSyntaxOption>('crontab');
expectAssignable<CronSyntaxOption>(CronSyntaxPreset.Posix);
expectNotAssignable<CronSyntaxOption>('crontba');
expectNotAssignable<CronSyntaxOption>({ extends: 'crontba' });
expectNotAssignable<CronSyntaxOption>(Symbol('backend'));

// Assert that the syntax option accepts definition objects
expectAssignable<CronSyntaxOption>({});
expectAssignable<CronSyntaxOption>({ allow: ['stepValues'] });
expectAssignable<CronSyntaxOption>({ allow: [CronSyntaxFeature.StepValues] });
expectAssignable<CronSyntaxOption>({ allow: ['yearField'] });
expectAssignable<CronSyntaxOption>({ allow: [CronSyntaxFeature.YearField] });
expectAssignable<CronSyntaxOption>({ extends: 'crontab', deny: ['sundayAsSeven'] });
expectAssignable<CronSyntaxOption>({ extends: { extends: 'crontab', deny: ['stepValues'] }, allow: [], deny: [] });
expectAssignable<CronSyntaxOption>({ extends: undefined, allow: undefined, deny: undefined });

// Assert that a feature and a preset can be written as a plain string
expectAssignable<CronSyntaxFeature>('lastDay');
expectAssignable<CronSyntaxPreset>('crontab');
expectNotAssignable<CronSyntaxFeature>('stepValue');

// Assert that the syntax option rejects a misspelt feature and deny without extends
expectNotAssignable<CronSyntaxOption>({ allow: ['stepValue'] });
expectNotAssignable<CronSyntaxOption>({ extends: 'crontab', deny: ['stepValue'] });
expectNotAssignable<CronSyntaxOption>({ deny: ['secondsField'] });
expectNotAssignable<CronSyntaxOption>({ extends: undefined, deny: [] });

// Assert that the parser options accept an undefined syntax
expectAssignable<CronExpressionOptions>({ syntax: undefined });

// Assert that the year field of a collection is a CronYear or undefined
declare const year: CronFieldCollection['year'];
expectType<CronYear | undefined>(year);

// Assert that a syntax error can name the year as its field
expectAssignable<CronSyntaxError['field']>('year');

// Assert that a year is a number
expectAssignable<YearRange>(2027);
