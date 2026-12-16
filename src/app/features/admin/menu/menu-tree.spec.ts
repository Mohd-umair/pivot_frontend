import { MenuAdminItem } from './menu-admin.models';
import { dropProblem, findNode, locate, moveNode, parentChoices, toMoves } from './menu-tree';

const item = (
  id: number,
  type: MenuAdminItem['type'],
  children: MenuAdminItem[] = [],
): MenuAdminItem => ({
  id,
  parent_id: null,
  type,
  label: `#${id}`,
  icon: null,
  route: type === 'link' ? `/r${id}` : null,
  external_url: null,
  open_in_new_tab: false,
  permission_key: null,
  badge_source: null,
  sort_order: 0,
  is_active: true,
  is_shared: true,
  updated_at: null,
  deleted_at: null,
  children: type === 'link' ? [] : children,
});

// 1 Dashboard | 2 RECORDS [3, 4] | 5 ADMIN [6 Admin group [7, 8 Settings group [9]]]
const tree = (): MenuAdminItem[] => [
  item(1, 'link'),
  item(2, 'section', [item(3, 'link'), item(4, 'link')]),
  item(5, 'section', [item(6, 'group', [item(7, 'link'), item(8, 'group', [item(9, 'link')])])]),
];

const get = (t: readonly MenuAdminItem[], id: number): MenuAdminItem => {
  const found = findNode(t, id);
  if (!found) throw new Error(`no node ${id}`);
  return found;
};

describe('menu tree helpers', () => {
  it('moves an item into another parent at the given position, without mutating', () => {
    const before = tree();
    const after = moveNode(before, 8, 2, 1);

    expect(findNode(after, 2)?.children?.map((n) => n.id)).toEqual([3, 8, 4]);
    expect(findNode(after, 8)?.parent_id).toBe(2);
    expect(findNode(after, 8)?.children?.map((n) => n.id)).toEqual([9]);
    expect(findNode(before, 6)?.children?.map((n) => n.id)).toEqual([7, 8]);
  });

  it('refuses loops, nested sections and links as parents', () => {
    const t = tree();
    expect(dropProblem(t, get(t, 6), 8)).toMatch(/inside itself/);
    expect(dropProblem(t, get(t, 6), 6)).toMatch(/inside itself/);
    expect(dropProblem(t, get(t, 2), 5)).toMatch(/top level/);
    expect(dropProblem(t, get(t, 4), 3)).toMatch(/link/);
    expect(dropProblem(t, get(t, 4), null)).toBeNull();
    expect(moveNode(t, 6, 9, 0)).toBe(t);
  });

  it('numbers every row in steps of 10 for the reorder call', () => {
    const moves = toMoves(moveNode(tree(), 1, null, 2));
    expect(moves.filter((m) => m.parent_id === null)).toEqual([
      { id: 2, parent_id: null, sort_order: 10 },
      { id: 5, parent_id: null, sort_order: 20 },
      { id: 1, parent_id: null, sort_order: 30 },
    ]);
    expect(moves).toContainEqual({ id: 9, parent_id: 8, sort_order: 10 });
    expect(moves).toHaveLength(9);
  });

  it('locates an item among its siblings', () => {
    expect(locate(tree(), 4)).toEqual({ parentId: 2, index: 1, siblings: 2 });
    expect(locate(tree(), 5)).toEqual({ parentId: null, index: 2, siblings: 3 });
  });

  it('offers only sections and groups as parents, never the item itself or its children', () => {
    const t = tree();
    expect(parentChoices(t, null).map((c) => c.id)).toEqual([2, 5, 6, 8]);
    expect(parentChoices(t, findNode(t, 6)).map((c) => c.id)).toEqual([2, 5]);
    expect(parentChoices(t, null).find((c) => c.id === 8)?.depth).toBe(2);
  });
});
