import type { CronChars, DayOfWeekLast } from './fields/types';

export type FieldRangeValue = number | CronChars | DayOfWeekLast;

export type FieldRange = {
  start: FieldRangeValue;
  count: number;
  end?: number;
  step?: number;
};

/**
 * Finds the evenly stepped ranges in a list of cron field values.
 */
export class FieldRangeCompactor {
  /**
   * Groups sorted field values into evenly stepped ranges.
   *
   * @param {readonly FieldRangeValue[]} input - Sorted field values, which may include L, W, LW and last-weekday forms such as 5L.
   * @returns {FieldRange[]} The ranges, in the order of the input.
   */
  static compact(input: readonly FieldRangeValue[]): FieldRange[] {
    if (input.length === 0) {
      return [];
    }

    // Initialize the output array and current IFieldRange
    const output: FieldRange[] = [];
    let current: FieldRange | undefined = undefined;

    input.forEach((item, i, arr) => {
      // If the current FieldRange is undefined, create a new one with the current item as the start.
      if (current === undefined) {
        current = { start: item, count: 1 };
        return;
      }

      // Cache the previous and next items in the array.
      const prevItem = arr[i - 1] || current.start;
      const nextItem = arr[i + 1];

      // String values ('L', 'W', 'LW' and last-weekday forms such as '5L') are
      // special cases: flush the current FieldRange to the output and push the
      // string as its own FieldRange. Before a last-weekday value, a two-value
      // range is flushed as two single values, as a trailing pair is below, so
      // [0, 1, '5L'] stringifies as '0,1,5L' rather than '0-1,5L'.
      if (typeof item === 'string') {
        if (current.count === 2 && item !== 'L' && item !== 'W' && item !== 'LW') {
          output.push({ start: current.start, count: 1 });
          output.push({
            start: current.end ?? /* istanbul ignore next - a count of 2 always sets end */ prevItem,
            count: 1,
          });
        } else {
          output.push(current);
        }
        output.push({ start: item, count: 1 });
        current = undefined;
        return;
      }

      // If the current step is undefined and there is a next item, update the current IFieldRange.
      // This block checks if the current step needs to be updated and does so if needed.
      if (current.step === undefined && nextItem !== undefined) {
        const step = item - (prevItem as number);
        const nextStep = (nextItem as number) - item;

        // If the current step is less or equal to the next step, update the current FieldRange to include the current item.
        if (step <= nextStep) {
          current = { ...current, count: 2, end: item, step };
          return;
        }
        current.step = 1;
      }

      // If the difference between the current item and the current end is equal to the current step,
      // update the current IFieldRange's count and end.
      // This block checks if the current item is part of the current range and updates the range accordingly.
      if (item - (current.end ?? 0) === current.step) {
        current.count++;
        current.end = item;
      } else {
        // If the count is 1, push a new FieldRange with the current start.
        // This handles the case where the current range has only one element.
        if (current.count === 1) {
          // If the count is 2, push two separate IFieldRanges, one for each element.
          output.push({ start: current.start, count: 1 });
        } else if (current.count === 2) {
          output.push({ start: current.start, count: 1 });
          // current.end can never be undefined here but typescript doesn't know that
          // this is why we ?? it and then ignore the prevItem in the coverage
          output.push({
            start: current.end ?? /* istanbul ignore next - see above */ prevItem,
            count: 1,
          });
        } else {
          // Otherwise, push the current FieldRange to the output.
          output.push(current);
        }
        // Reset the current FieldRange with the current item as the start.
        current = { start: item, count: 1 };
      }
    });

    // Push the final IFieldRange, if any, to the output array.
    if (current) {
      output.push(current);
    }
    return output;
  }
}
