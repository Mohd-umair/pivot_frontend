import { describe, expect, it } from 'vitest';

import { PpeItem, PpeItemVariant } from '../ppe.models';
import { itemSavedMessage, searchVariants } from './ppe-settings.page';

const variant = (id: string, over: Partial<PpeItemVariant>): PpeItemVariant => ({
  id,
  colour: null,
  size: null,
  category: null,
  label: '',
  erp_item_code: null,
  is_active: true,
  ...over,
});

const shoes: PpeItem = {
  id: 'i',
  name: 'Safety shoes',
  validity_days: 180,
  unit: 'PAIR',
  sort_order: 1,
  is_active: true,
  variants: [
    variant('a', { size: '42', category: 'labour', erp_item_code: '010622010079' }),
    variant('b', { size: '43', colour: 'Black', category: 'staff', erp_item_code: 'X-7' }),
  ],
};

const ids = (query: string) => searchVariants(shoes, query)?.map((v) => v.id) ?? null;

describe('PPE items search', () => {
  it('shows the whole item for an empty search or a match on its name', () => {
    expect(ids('')).toEqual(['a', 'b']);
    expect(ids('  SHOES ')).toEqual(['a', 'b']);
    expect(searchVariants({ ...shoes, variants: [] }, 'shoes')).toEqual([]);
  });

  it('finds an item by a variant, and shows only the variants that match', () => {
    expect(ids('0106220100')).toEqual(['a']);
    expect(ids('black')).toEqual(['b']);
    expect(ids('shoes 43')).toEqual(['b']);
    expect(ids('labour')).toEqual(['a']);
  });

  it('hides an item when one of the words is not found', () => {
    expect(ids('helmet')).toBeNull();
    expect(ids('black 42')).toBeNull();
  });
});

describe('PPE item saved message', () => {
  it('says how many items already given got a new expiry date', () => {
    expect(itemSavedMessage({ ...shoes, given_updated: 0 })).toBe('Item saved');
    expect(itemSavedMessage({ ...shoes, given_updated: 1 })).toContain('for 1 item already given');
    expect(itemSavedMessage({ ...shoes, given_updated: 120 })).toContain('for 120 items');
  });
});
