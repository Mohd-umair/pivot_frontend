import { qrQueryParams } from './qr.gateway';
import { tagCodeFromScan } from './scan-code';

const BASE = 'https://hse.pivot.example/s';
const ORIGIN = 'https://app.pivot.example';
const CODE = 'abcdefghjkmnpqrstu23';

describe('tagCodeFromScan', () => {
  it('reads the code from a printed tag URL', () => {
    expect(tagCodeFromScan(`${BASE}/${CODE}`, BASE, ORIGIN)).toBe(CODE);
    expect(tagCodeFromScan(`${BASE}/${CODE}/`, `${BASE}/`, ORIGIN)).toBe(CODE);
  });

  it('accepts the same path on this app origin (another environment printed it)', () => {
    expect(tagCodeFromScan(`${ORIGIN}/s/${CODE}`, BASE, ORIGIN)).toBe(CODE);
  });

  it('accepts a bare code typed by hand, lower-cased', () => {
    expect(tagCodeFromScan(`  ${CODE.toUpperCase()} `, BASE, ORIGIN)).toBe(CODE);
  });

  it('refuses anything that is not one of our tags', () => {
    expect(tagCodeFromScan(`https://evil.example/s/${CODE}`, BASE, ORIGIN)).toBeNull();
    expect(tagCodeFromScan(`${BASE}/${CODE}?next=https://evil.example`, BASE, ORIGIN)).toBeNull();
    expect(tagCodeFromScan(`${BASE}/../admin`, BASE, ORIGIN)).toBeNull();
    expect(tagCodeFromScan(`https://hse.pivot.example/x/${CODE}`, BASE, ORIGIN)).toBeNull();
    expect(tagCodeFromScan('WIFI:S:site;T:WPA;P:secret;;', BASE, ORIGIN)).toBeNull();
    expect(tagCodeFromScan('javascript:alert(1)', BASE, ORIGIN)).toBeNull();
    expect(tagCodeFromScan('short', BASE, ORIGIN)).toBeNull();
  });
});

describe('qrQueryParams', () => {
  it('always asks for the tag and leaves empty filters out', () => {
    const params = qrQueryParams({ search: ' ', project: null, tag: null, page: 2, per_page: 50 });
    expect(params.toString()).toBe('with_tag=1&page=2&per_page=50');
  });

  it('sends project as an array and the tag state', () => {
    const params = qrQueryParams({
      search: 'ravi',
      project: '01PROJECT',
      tag: 'unprinted',
      page: 1,
      per_page: 25,
    });
    expect(params.getAll('project[]')).toEqual(['01PROJECT']);
    expect(params.get('tag')).toBe('unprinted');
    expect(params.get('search')).toBe('ravi');
  });
});
