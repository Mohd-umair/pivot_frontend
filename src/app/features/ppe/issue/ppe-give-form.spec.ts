import { describe, expect, it } from 'vitest';

import { PpeItemOption } from '../../hse/hse.models';
import { PpeWorkerItem } from '../ppe.models';
import { heldLabel, itemCodes, variantText } from './ppe-give-form';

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
