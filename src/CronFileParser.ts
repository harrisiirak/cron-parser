import { CronExpression } from './CronExpression.js';
import { CronExpressionParser } from './CronExpressionParser.js';

export type CronFileParserResult = {
  variables: { [key: string]: string };
  expressions: CronExpression[];
  errors: { [key: string]: unknown };
};

/**
 * Parser for crontab files that handles both synchronous and asynchronous operations.
 */
export class CronFileParser {
  /**
   * Parse a crontab file asynchronously
   * @param filePath Path to crontab file
   * @returns Promise resolving to parse results
   * @throws If file cannot be read
   */
  static async parseFile(filePath: string): Promise<CronFileParserResult> {
    const { readFile } = process.getBuiltinModule('fs').promises;
    const data = await readFile(filePath, 'utf8');
    return CronFileParser.#parseContent(data);
  }

  /**
   * Parse a crontab file synchronously
   * @param filePath Path to crontab file
   * @returns Parse results
   * @throws If file cannot be read
   */
  static parseFileSync(filePath: string): CronFileParserResult {
    // Loaded on demand so that the module can still be imported where `fs` does not exist (e.g. browsers)
    const { readFileSync } = process.getBuiltinModule('fs');
    const data = readFileSync(filePath, 'utf8');
    return CronFileParser.#parseContent(data);
  }

  /**
   * Internal method to parse crontab file content
   * @private
   */
  static #parseContent(data: string): CronFileParserResult {
    const blocks = data.split('\n');
    const result: CronFileParserResult = {
      variables: {},
      expressions: [],
      errors: {},
    };

    for (const block of blocks) {
      const entry = block.trim();
      if (entry.length === 0 || entry.startsWith('#')) {
        continue;
      }

      // A variable line is `NAME=value` (spaces around the `=` are allowed). The name has no whitespace, so a
      // schedule whose command contains an `=` is still treated as an entry, and the value keeps any later `=`.
      const variableMatch = entry.match(/^([^\s=]+)\s*=\s*(.*)$/);
      if (variableMatch) {
        const [, key, value] = variableMatch;
        // Define an own property so that a key such as `__proto__` cannot replace the prototype
        Object.defineProperty(result.variables, key, {
          value: value.replace(/^(["'])(.*)\1$/, '$2'), // Remove one matching pair of quotes around the value
          enumerable: true,
          writable: true,
          configurable: true,
        });
        continue;
      }

      try {
        const parsedEntry = CronFileParser.#parseEntry(entry);
        result.expressions.push(parsedEntry.interval);
      } catch (err: unknown) {
        Object.defineProperty(result.errors, entry, {
          value: err,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
    }

    return result;
  }

  /**
   * Parse a single crontab entry
   * @private
   */
  static #parseEntry(entry: string): { interval: CronExpression; command?: string[] } {
    const atoms = entry.split(/\s+/);
    // A nickname such as `@daily` is the whole schedule, so the command starts right after it.
    const scheduleLength = atoms[0].startsWith('@') ? 1 : 5;
    if (atoms.length < scheduleLength) {
      throw new Error(`Invalid crontab entry, expected at least ${scheduleLength} fields`);
    }
    return {
      interval: CronExpressionParser.parse(atoms.slice(0, scheduleLength).join(' ')),
      command: atoms.slice(scheduleLength, atoms.length),
    };
  }
}
