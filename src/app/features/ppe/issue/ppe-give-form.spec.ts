import { describe, expect, it } from 'vitest';

import { PpeItemOption } from '../../hse/hse.models';
import { PpeWorkerItem } from '../ppe.models';
import { heldCountLabels, heldLabel, itemCodes, matchesItem, variantText } from './ppe-give-form';
import { savedText } from './ppe-issue.page';
import { selectAllLabel } from './ppe-worker-picker';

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
