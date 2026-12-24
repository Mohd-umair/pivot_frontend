import { describe, expect, it } from 'vitest';

import { PpeItemOption } from '../../hse/hse.models';
import { itemsForLine } from './ppe-give-form';

const item = (id: string): PpeItemOption => ({ id, name: id, validity_days: null, variants: [] });
const ITEMS = [item('helmet'), item('shoes'), item('vest')];
const ids = (chosen: string[], line: number) => itemsForLine(ITEMS, chosen, line).map((i) => i.id);

describe('Give items: the choices of one line', () => {
  it('offers every item on the first line', () => {
    expect(ids([''], 0)).toEqual(['helmet', 'shoes', 'vest']);
  });

  it('leaves out items chosen on other lines, but keeps its own', () => {
    expect(ids(['helmet', ''], 1)).toEqual(['shoes', 'vest']);
    expect(ids(['helmet', 'shoes'], 0)).toEqual(['helmet', 'vest']);
  });

  it('offers an item again once its line is removed', () => {
    expect(ids(['shoes'], 0)).toEqual(['helmet', 'shoes', 'vest']);
  });
});
