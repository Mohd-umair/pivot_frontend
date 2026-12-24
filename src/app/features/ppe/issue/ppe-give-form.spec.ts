import { describe, expect, it } from 'vitest';

import { PpeWorkerItem } from '../ppe.models';
import { heldLabel, variantText } from './ppe-give-form';

const held = (status: PpeWorkerItem['status'], expires_on: string | null) =>
  ({ status, last: { expires_on } }) as PpeWorkerItem;

describe('Issue PPE tick list', () => {
  it('shows the item code in brackets, when there is one', () => {
    const v = { id: '1', label: 'Labour, 42', colour: null, size: '42' };
    expect(variantText({ ...v, erp_item_code: '010622010079' })).toBe('Labour, 42 (010622010079)');
    expect(variantText({ ...v, erp_item_code: null })).toBe('Labour, 42');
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
