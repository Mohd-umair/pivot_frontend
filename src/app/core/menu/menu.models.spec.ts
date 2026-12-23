import { MenuNode, containsUrl, groupPath, hasRoute, railNodes, routeMatches } from './menu.models';

const link = (id: number, route: string): MenuNode => ({
  id,
  type: 'link',
  label: route,
  icon: null,
  route,
  external_url: null,
  open_in_new_tab: false,
  badge_source: null,
  children: [],
});

const node = (id: number, type: 'section' | 'group', children: MenuNode[]): MenuNode => ({
  ...link(id, ''),
  type,
  route: null,
  children,
});

const settings = node(4, 'group', [link(5, '/admin/settings')]);
const admin = node(2, 'group', [link(3, '/admin/users'), settings]);
const menu = [link(1, '/dashboard'), node(10, 'section', [admin])];

describe('menu helpers', () => {
  it('matches a route and the pages below it only', () => {
    expect(routeMatches('/employees', '/employees')).toBe(true);
    expect(routeMatches('/employees', '/employees/01J?tab=hse')).toBe(true);
    expect(routeMatches('/employees', '/employees-old')).toBe(false);
    expect(routeMatches(null, '/employees')).toBe(false);
  });

  it('finds the current page at any depth (opens the right groups)', () => {
    expect(containsUrl(admin, '/admin/settings')).toBe(true);
    expect(containsUrl(settings, '/admin/users')).toBe(false);
  });

  it('gives the groups to open for one group, and no others', () => {
    const ppe = node(20, 'group', [link(21, '/ppe/issue')]);
    const all = [...menu, ppe];
    expect(groupPath(all, (g) => g.id === 4)).toEqual([2, 4]);
    expect(groupPath(all, (g) => g.id === 20)).toEqual([20]);
    expect(groupPath(all, (g) => containsUrl(g, '/admin/settings'))).toEqual([2, 4]);
    expect(groupPath(all, (g) => containsUrl(g, '/dashboard'))).toEqual([]);
  });

  it('knows whether a page is linked anywhere in the menu', () => {
    expect(hasRoute(menu, '/admin/settings')).toBe(true);
    expect(hasRoute(menu, '/admin/punch-devices')).toBe(false);
  });

  it('shows the links of every group in the collapsed rail, one block per top-level group', () => {
    const rail = railNodes([...menu, admin]);
    expect(rail.map((n) => [n.id, n.type])).toEqual([
      [1, 'link'],
      [10, 'section'],
      [2, 'section'],
    ]);
    expect(rail[1].children.map((n) => n.id)).toEqual([3, 5]);
    expect(rail[2].children.map((n) => n.id)).toEqual([3, 5]);
  });
});
