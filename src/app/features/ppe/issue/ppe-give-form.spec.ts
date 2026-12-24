import { describe, expect, it } from 'vitest';

import { PpeItemOption } from '../../hse/hse.models';
import { PpeWorkerItem } from '../ppe.models';
import {
  gettingNothing,
  heldCountLabels,
  heldLabel,
  itemCodes,
  matchesItem,
  saveText,
  sizeTotals,
  workerNames,
} from './ppe-give-form';
import { savedText } from './ppe-issue.page';
import { selectAllLabel } from './ppe-worker-picker';
import { WorkerSize, emptyFirst, lastStatus, startSize, variantText } from './ppe-worker-sizes';

const held = (status: PpeWorkerItem['status'], expires_on: string | null) =>
  ({ status, last: { expires_on } }) as PpeWorkerItem;

describe('Issue PPE tick list', () => {
  it('shows the item code in brackets, when there is one', () => {
    const v = { id: '1', label: 'Labour, 42', colour: null, size: '42' };
    expect(variantText({ ...v, erp_item_code: '010622010079' })).toBe('Labour, 42 (010622010079)');
    expect(variantText({ ...v, erp_item_code: null })).toBe('Labour, 42');
  });

  it('shows the codes of an item next to its name, shortened when there are many', () => {
    const item = (...codes: (string | null)[]) =>
      ({
        id: 'i',
        name: 'Item',
        validity_days: null,
        variants: codes.map((erp_item_code) => ({
          id: '',
          label: '',
          colour: null,
          size: null,
          erp_item_code,
        })),
      }) satisfies PpeItemOption;
    expect(itemCodes(item())).toBe('');
    expect(itemCodes(item(null, null))).toBe('');
    expect(itemCodes(item('A1', null, 'A1'))).toBe('(A1)');
    expect(itemCodes(item('A1', 'A2', 'A3'))).toBe('(A1, A2, A3)');
    expect(itemCodes(item('A1', 'A2', 'A3', 'A4'))).toBe('(A1 +3 more)');
    expect(itemCodes(item('A1', 'A2', 'A3', 'A4'), true)).toBe('(A1, A2, A3, A4)');
  });

  it('finds an item by name, code, colour or size', () => {
    const shoes: PpeItemOption = {
      id: 'i',
      name: 'Safety shoes',
      validity_days: 180,
      variants: [
        { id: 'v', label: 'Labour, 42', colour: null, size: '42', erp_item_code: '010622010079' },
      ],
    };
    expect(matchesItem(shoes, '')).toBe(true);
    expect(matchesItem(shoes, 'SHOE 42')).toBe(true);
    expect(matchesItem(shoes, '0079')).toBe(true);
    expect(matchesItem(shoes, 'helmet')).toBe(false);
  });

  describe('size per worker', () => {
    const variant = (id: string, label: string, size: string) => ({
      id,
      label,
      size,
      colour: null,
      erp_item_code: null,
    });
    const shoes: PpeItemOption = {
      id: 'i',
      name: 'Safety shoes',
      validity_days: 180,
      variants: [
        variant('l42', 'Labour, 42', '42'),
        variant('s42', 'Staff, 42', '42'),
        variant('l43', 'Labour, 43', '43'),
      ],
    };
    const worker = (last: { variant: string | null; size: string } | null) => ({
      id: 'w',
      employee_no: '13724',
      full_name: 'Ali',
      last: last && {
        ...last,
        label: last.size,
        issued_on: '2026-01-12',
        status: 'valid' as const,
        days_left: 20,
      },
    });
    const row = (full_name: string, v: string, qty = 1): WorkerSize => ({
      ...startSize(shoes, worker(null), qty),
      full_name,
      variant: v,
    });

    it('says how long the last one is still valid', () => {
      const text = (status: 'valid' | 'due_soon' | 'overdue', days_left: number | null) =>
        lastStatus({ variant: null, label: null, size: null, issued_on: '', status, days_left })
          .text;
      expect(text('valid', 180)).toBe('Valid, expires in 180 days');
      expect(text('valid', null)).toBe('Valid, no expiry');
      expect(text('due_soon', 1)).toBe('Expires in 1 day');
      expect(text('due_soon', 0)).toBe('Expires today');
      expect(text('overdue', -5)).toBe('Expired 5 days ago');
      expect(lastStatus(null).text).toBe('Never given');
    });

    it('starts with the size the worker got last', () => {
      expect(startSize(shoes, worker({ variant: 's42', size: '42' }), 2)).toMatchObject({
        variant: 's42',
        last: '42, 12-Jan-2026',
        qty: 2,
      });
      expect(startSize(shoes, worker(null), 1)).toMatchObject({ variant: '', last: '' });
    });

    it('finds a size that is not on offer any more by its text, only when that is clear', () => {
      expect(startSize(shoes, worker({ variant: 'old', size: '43' }), 1).variant).toBe('l43');
      expect(startSize(shoes, worker({ variant: null, size: '42' }), 1).variant).toBe('');
      const plain = { ...shoes, variants: [] };
      expect(startSize(plain, worker({ variant: null, size: 'XL' }), 1).size).toBe('XL');
    });

    it('puts empty rows first, names them and adds up the sizes', () => {
      const rows = [row('Ali', 'l42'), row('Sam', ''), row('Ehsan', 'l42', 2), row('Omar', 'l43')];
      expect(emptyFirst(rows).map((r) => r.full_name)).toEqual(['Sam', 'Ali', 'Ehsan', 'Omar']);
      expect(workerNames(rows, 2)).toBe('Ali (13724), Sam (13724) and 2 more');
      expect(sizeTotals(shoes, rows)).toBe('Labour, 42 × 3; No size × 1; Labour, 43 × 1');
    });
  });

  it('says on the Save button how many employees get something', () => {
    const valid = (...names: string[]) => ({
      employee_no: '1',
      full_name: 'Ali',
      items: names.map((name) => ({ name, valid_until: '2027-06-22' })),
    });
    // Two items ticked: only the worker who still holds both gets nothing.
    expect(gettingNothing([valid('Helmet', 'Shoes'), valid('Helmet')], 2)).toBe(1);
    expect(saveText(10, 0)).toBe('Save for 10 employees');
    expect(saveText(10, 9)).toBe('Save for 1 employee');
    expect(saveText(0, 0)).toBe('Save');
  });

  it('counts what several workers have of an item', () => {
    const texts = (...args: Parameters<typeof heldCountLabels>) =>
      heldCountLabels(...args).map((l) => l.text);
    expect(texts(undefined, 20)).toEqual(['20 never given']);
    expect(texts({ item: 'i', valid: 5, due_soon: 0, overdue: 2 }, 20)).toEqual([
      '5 valid',
      '2 expired',
      '13 never given',
    ]);
  });

  it('labels Select all, and says who got PPE after saving', () => {
    expect(selectAllLabel(312)).toBe('Select all 312');
    expect(selectAllLabel(1200)).toBe('Select first 500 of 1,200');
    expect(savedText({ workers: 1, skipped: 0 }, 'Gus Russel')).toBe('PPE saved for Gus Russel.');
    expect(savedText({ workers: 18, skipped: 2 })).toBe(
      'PPE saved for 18 workers. 2 were skipped: still valid.',
    );
  });

  it('says what the worker has of an item', () => {
    expect(heldLabel(undefined)).toEqual({ text: 'Never given', tone: 'neutral' });
    expect(heldLabel(held('valid', null)).text).toBe('Valid, no expiry');
    expect(heldLabel(held('valid', '2027-06-22')).text).toBe('Valid until 22-Jun-2027');
    expect(heldLabel(held('overdue', '2026-12-02'))).toEqual({
      text: 'Expired 02-Dec-2026',
      tone: 'danger',
    });
  });
});
