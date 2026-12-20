import { describe, it, expect } from 'vitest';
import { parseCsv, csvRecords } from './csv';

describe('parseCsv', () => {
  it('reads quoted cells, commas, doubled quotes and CRLF', () => {
    expect(parseCsv('a,b\r\n"x, y","he said ""hi"""\r\n')).toEqual([['a', 'b'], ['x, y', 'he said "hi"']]);
  });
  it('skips blank lines and strips a BOM', () => {
    expect(parseCsv('\uFEFFname\n\nRavi\n')).toEqual([['name'], ['Ravi']]);
  });
  it('keys records by normalised headers', () => {
    expect(csvRecords('Full name,Mobile\n Asha , 9876543210')).toEqual([{ full_name: 'Asha', mobile: '9876543210' }]);
  });
});
