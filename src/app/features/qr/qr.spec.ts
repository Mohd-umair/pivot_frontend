import { qrFilterParams, qrQueryParams } from './qr.gateway';
import { selectAllLabel } from './qr-stickers.page';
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
  const none = { search: ' ', project: null, tag: null, includeLeft: false };

  it('pages, leaves empty filters out and hides workers who left', () => {
    const params = qrQueryParams({ ...none, page: 2, per_page: 50 });
    expect(params.toString()).toBe('page=2&per_page=50&status%5B%5D=active&status%5B%5D=on_leave');
  });

  it('sends project as an array, the tag state and the search', () => {
    const params = qrQueryParams({
      search: 'ravi',
      project: '01PROJECT',
      tag: 'unprinted',
      includeLeft: false,
      page: 1,
      per_page: 25,
    });
    expect(params.getAll('project[]')).toEqual(['01PROJECT']);
    expect(params.get('tag')).toBe('unprinted');
    expect(params.get('search')).toBe('ravi');
  });

  it('drops the status filter when workers who left are included', () => {
    expect(qrFilterParams({ ...none, includeLeft: true }).keys()).toEqual([]);
  });
});

describe('selectAllLabel', () => {
  it('selects every match when one download holds them', () => {
    expect(selectAllLabel(46)).toBe('Select all 46');
    expect(selectAllLabel(180)).toBe('Select all 180');
  });

  it('says only the first part fits when there are more', () => {
    expect(selectAllLabel(412)).toBe('Select first 180 of 412');
  });
});
