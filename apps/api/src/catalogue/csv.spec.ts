import { describe, expect, it } from 'vitest';

import { parseCsv, toCsv } from './csv';

describe('csv', () => {
  it('serialises cells, quoting commas, quotes and line breaks', () => {
    expect(
      toCsv([
        ['sku', 'title'],
        ['A-1', 'Plain'],
        ['B,2', 'Say "hi"'],
        ['C', 'two\nlines'],
        [null, 5],
      ]),
    ).toBe('sku,title\r\nA-1,Plain\r\n"B,2","Say ""hi"""\r\nC,"two\nlines"\r\n,5\r\n');
  });

  it('parses quoted fields, escaped quotes, CRLF and a trailing line break', () => {
    expect(parseCsv('sku,title\r\n"B,2","Say ""hi"""\nC,"two\nlines"\r\n')).toEqual([
      ['sku', 'title'],
      ['B,2', 'Say "hi"'],
      ['C', 'two\nlines'],
    ]);
  });

  it('round-trips and strips a byte order mark', () => {
    const rows = [
      ['a', 'b'],
      ['1', ''],
      ['', 'x y'],
    ];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
    expect(parseCsv('﻿a,b\n1,2\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });
});
