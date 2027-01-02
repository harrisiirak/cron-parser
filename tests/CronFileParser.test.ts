import { afterEach, beforeEach, describe, expect, test, vi, type Mock } from 'vitest';
import fs from 'fs';
import { readFile as importedReadFile } from 'fs/promises';
import { CronFileParser } from '../src/CronFileParser.js';
import { CronDate } from '../src/CronDate.js';
import { PredefinedExpressions } from '../src/CronExpressionParser.js';

vi.mock('fs/promises', () => ({ readFile: vi.fn() }));

const mockInvalidFileContent = `
  FOO=bar
  */5 * * * * valid-command
  invalid expression here
  * * * * * another-valid
`;

const mockCrontabExampleContent = `
  # Comment line (ignore)
  ENV1="test1"
  ENV2="test2"

  */10 * * * * /path/to/exe
  */10 * * * * /path/to/exe
  0 09-18 * * 1-5 /path/to/exe
`;

describe('CronFileParser', () => {
  beforeEach(() => {
    vi.spyOn(fs.promises, 'readFile').mockImplementation((path: unknown) => {
      if (path === 'tests/crontab.example') {
        return Promise.resolve(mockCrontabExampleContent);
      }
      return Promise.reject(new Error('File not found'));
    });
    vi.mocked(importedReadFile)
      .mockReset()
      .mockImplementation((...args) => fs.promises.readFile(...args));

    // Mock fs
    vi.spyOn(fs, 'readFileSync').mockImplementation((path: unknown) => {
      if (path === 'tests/crontab.example') {
        return mockCrontabExampleContent;
      }
      if (path === './temp-invalid.txt') {
        return mockInvalidFileContent;
      }
      throw new Error('File not found');
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe.each(['parseFile', 'parseFileSync'] as const)('%s field separators', (method) => {
    test.each([
      { name: 'repeated spaces', separator: '   ' },
      { name: 'tabs', separator: '\t' },
      { name: 'mixed spaces and tabs', separator: ' \t ' },
    ])('preserves a weekday schedule with $name', async ({ separator }) => {
      const content = ` \t${['15', '9', '*', '*', '1-5', '/usr/bin/report'].join(separator)}\t \r\n`;
      if (method === 'parseFile') {
        vi.mocked(fs.promises.readFile).mockResolvedValueOnce(content);
      } else {
        (fs.readFileSync as Mock).mockReturnValueOnce(content);
      }

      const result = await CronFileParser[method]('tests/crontab.example');

      expect(result.errors).toEqual({});
      expect(result.variables).toEqual({});
      expect(result.expressions).toHaveLength(1);
      const [expression] = result.expressions;
      expect(expression.stringify()).toBe('15 9 * * 1-5');
      expression.reset(new Date('2026-09-25T09:15:00.000Z'));
      expect(expression.next().toISOString()).toBe('2026-09-25T09:15:00.000Z');
    });
  });

  describe('variable detection', () => {
    const parse = (content: string) => {
      (fs.readFileSync as Mock).mockReturnValueOnce(content);
      return CronFileParser.parseFileSync('tests/crontab.example');
    };

    test.each([
      { name: 'a --option=value argument', line: '0 3 * * * /usr/bin/backup --dest=/mnt/x', schedule: '0 3 * * *' },
      { name: 'an inline FOO=bar assignment', line: '*/5 * * * * FOO=bar /bin/job', schedule: '*/5 * * * *' },
    ])('keeps a schedule whose command has $name', ({ line, schedule }) => {
      const result = parse(line);

      expect(result.errors).toEqual({});
      expect(result.variables).toEqual({});
      expect(result.expressions.map((expression) => expression.stringify())).toEqual([schedule]);
    });

    test('splits a variable at the first =', () => {
      const result = parse('JAVA_OPTS=-Dfoo=bar');

      expect(result.variables).toEqual({ JAVA_OPTS: '-Dfoo=bar' });
      expect(result.expressions).toHaveLength(0);
    });

    test('allows spaces around the = of a variable', () => {
      const result = parse('MAILTO = me@example.com');

      expect(result.variables).toEqual({ MAILTO: 'me@example.com' });
      expect(result.expressions).toHaveLength(0);
    });
  });

  describe('variable quotes', () => {
    const parse = (content: string) => {
      (fs.readFileSync as Mock).mockReturnValueOnce(content);
      return CronFileParser.parseFileSync('tests/crontab.example');
    };

    test.each([
      { name: 'double quotes', line: 'MAILTO="me@example.com"', value: 'me@example.com' },
      { name: 'single quotes', line: "MAILTO='me@example.com'", value: 'me@example.com' },
      { name: 'an apostrophe inside double quotes', line: `GREETING="it's fine"`, value: "it's fine" },
      { name: 'double quotes inside single quotes', line: `MSG='say "hi"'`, value: 'say "hi"' },
      { name: 'blanks inside the quotes', line: 'PAD=" a "', value: ' a ' },
      { name: 'an empty quoted value', line: 'EMPTY=""', value: '' },
      { name: 'a quote that has no match', line: 'ODD="abc', value: '"abc' },
      { name: 'quotes of different kinds', line: `ODD="abc'`, value: `"abc'` },
    ])('only removes the quotes around the whole value: $name', ({ line, value }) => {
      const result = parse(line);

      expect(result.variables).toEqual({ [line.split('=')[0]]: value });
      expect(result.expressions).toHaveLength(0);
    });
  });

  describe('parseFile', () => {
    test('reads a crontab when the fs/promises module cannot be used', async () => {
      vi.mocked(importedReadFile).mockRejectedValueOnce(new Error('fs/promises is unavailable'));

      const result = await CronFileParser.parseFile('tests/crontab.example');

      expect(result.variables).toEqual({ ENV1: 'test1', ENV2: 'test2' });
      expect(result.errors).toEqual({});
      expect(result.expressions).toHaveLength(3);
    });

    test('reads and parses a valid crontab file', async () => {
      const result = await CronFileParser.parseFile('tests/crontab.example');

      expect(Object.keys(result.variables)).toHaveLength(2);
      expect(Object.keys(result.errors)).toHaveLength(0);
      expect(result.expressions).toHaveLength(3);
      expect(fs.promises.readFile).toHaveBeenCalledWith('tests/crontab.example', 'utf8');

      // Verify expressions are valid
      for (const expr of result.expressions) {
        expect(expr.hasNext()).toBe(true);
        const next = expr.next();
        expect(next).toBeInstanceOf(CronDate);
      }
    });

    test('throws error for non-existing file', async () => {
      await expect(CronFileParser.parseFile('./nonexistent.txt')).rejects.toThrow('File not found');
      expect(fs.promises.readFile).toHaveBeenCalledWith('./nonexistent.txt', 'utf8');
    });
  });

  describe('parseFileSync', () => {
    test('reads and parses a valid crontab file synchronously', () => {
      const result = CronFileParser.parseFileSync('tests/crontab.example');

      expect(Object.keys(result.variables)).toHaveLength(2);
      expect(Object.keys(result.errors)).toHaveLength(0);
      expect(result.expressions).toHaveLength(3);
      expect(fs.readFileSync).toHaveBeenCalledWith('tests/crontab.example', 'utf8');

      // Verify expressions are valid
      for (const expr of result.expressions) {
        expect(expr.hasNext()).toBe(true);
        const next = expr.next();
        expect(next).toBeInstanceOf(CronDate);
      }
    });

    test('keeps a line named __proto__ as an own property instead of replacing the prototype', () => {
      (fs.readFileSync as Mock).mockReturnValueOnce(['__proto__', '__proto__=polluted', 'ok=1'].join('\n'));
      const result = CronFileParser.parseFileSync('./temp-proto.txt');

      expect(Object.getPrototypeOf(result.errors)).toBe(Object.prototype);
      expect(Object.getPrototypeOf(result.variables)).toBe(Object.prototype);
      expect(Object.keys(result.errors)).toEqual(['__proto__']);
      expect(Object.keys(result.variables)).toEqual(['__proto__', 'ok']);
    });

    test('throws error for non-existing file', () => {
      expect(() => CronFileParser.parseFileSync('./nonexistent.txt')).toThrow('File not found');
      expect(fs.readFileSync).toHaveBeenCalledWith('./nonexistent.txt', 'utf8');
    });

    test('handles invalid expressions', () => {
      const result = CronFileParser.parseFileSync('./temp-invalid.txt');

      expect(result.variables).toEqual({ FOO: 'bar' });
      expect(result.expressions).toHaveLength(2);
      expect(Object.keys(result.errors)).toHaveLength(1);
      expect(result.errors).toHaveProperty('invalid expression here');
      expect(fs.readFileSync).toHaveBeenCalledWith('./temp-invalid.txt', 'utf8');
    });
  });

  describe('nickname schedules', () => {
    const parse = (content: string) => {
      (fs.readFileSync as Mock).mockReturnValueOnce(content);
      return CronFileParser.parseFileSync('tests/crontab.example');
    };

    test.each(Object.entries(PredefinedExpressions))('parses %s followed by a command', (nickname, schedule) => {
      const result = parse(`${nickname} /usr/bin/backup --now`);

      expect(result.errors).toEqual({});
      expect(result.variables).toEqual({});
      expect(result.expressions.map((expression) => expression.stringify(true))).toEqual([schedule]);
    });

    test('reports @reboot as an error because it has no schedule', () => {
      const result = parse('@reboot /usr/bin/startup');

      expect(result.expressions).toHaveLength(0);
      expect(Object.keys(result.errors)).toEqual(['@reboot /usr/bin/startup']);
    });
  });

  test.each(['5', '15 10 * *'])('reports an entry with missing fields as an error: %s', (entry) => {
    (fs.readFileSync as Mock).mockReturnValueOnce(`${entry}\n0 0 * * *`);
    const result = CronFileParser.parseFileSync('tests/crontab.example');

    expect(result.expressions.map((expression) => expression.stringify())).toEqual(['0 0 * * *']);
    expect(Object.keys(result.errors)).toEqual([entry]);
  });
});
