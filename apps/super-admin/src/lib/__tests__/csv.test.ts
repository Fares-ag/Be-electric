import { describe, expect, it } from 'vitest';
import { csvCell, slugify, toCsv } from '../csv';

describe('csv', () => {
  it('quotes commas, quotes and new lines', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line\nbreak')).toBe('"line\nbreak"');
  });

  it('neutralises spreadsheet formulas', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell('+971')).toBe("'+971");
    expect(csvCell('@cmd')).toBe("'@cmd");
  });

  it('keeps numbers, booleans and blanks plain', () => {
    expect(csvCell(-12.5)).toBe('-12.5');
    expect(csvCell(true)).toBe('Yes');
    expect(csvCell(null)).toBe('');
    expect(csvCell(Number.NaN)).toBe('');
  });

  it('builds CRLF rows with a header', () => {
    expect(toCsv(['A', 'B'], [[1, 'x']])).toBe('A,B\r\n1,x');
  });

  it('slugifies file names', () => {
    expect(slugify('Alpha Mall — Work Orders!')).toBe('alpha-mall-work-orders');
  });
});
