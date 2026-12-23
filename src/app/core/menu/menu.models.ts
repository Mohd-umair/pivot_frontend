/**
 * One sidebar row from GET /api/v1/me/menu (Laravel MenuService).
 * The API has already removed rows the user may not see, and empty sections/groups.
 *   section: plain heading above its children; not clickable
 *   group:   expandable parent ("Admin" > Users, Roles ...); not clickable
 *   link:    Angular route (`route`) or external page (`external_url`)
 */
export type MenuItemType = 'section' | 'group' | 'link';

export interface MenuNode {
  readonly id: number;
  readonly type: MenuItemType;
  readonly label: string;
  readonly icon: string | null; // Material Symbols name
  readonly route: string | null;
  readonly external_url: string | null;
  readonly open_in_new_tab: boolean;
  readonly badge_source: string | null;
  readonly children: readonly MenuNode[];
}

/**
 * Collapsed (icon-only) rail: a group cannot expand there, so its links are
 * shown directly in its place. Top-level groups become sections, and sections
 * stay: both are drawn as dividers, so the icons still read as blocks.
 */
export function railNodes(nodes: readonly MenuNode[]): MenuNode[] {
  return nodes.map((node) =>
    node.type === 'link'
      ? node
      : { ...node, type: 'section', children: flattenGroups(node.children) },
  );
}

function flattenGroups(nodes: readonly MenuNode[]): MenuNode[] {
  return nodes.flatMap((node) => (node.type === 'link' ? [node] : flattenGroups(node.children)));
}

/** True when `url` is the link's route or a page below it (/employees/123 under /employees). */
export function routeMatches(route: string | null, url: string): boolean {
  if (!route) return false;
  const path = url.split(/[?#]/, 1)[0];
  return path === route || path.startsWith(route.endsWith('/') ? route : `${route}/`);
}

/** Does any link under this node point at the current page? (Opens its group.) */
export function containsUrl(node: MenuNode, url: string): boolean {
  return node.children.some((child) => routeMatches(child.route, url) || containsUrl(child, url));
}

/** Is there a link to this page anywhere in the menu? */
export function hasRoute(nodes: readonly MenuNode[], route: string): boolean {
  return nodes.some((node) => node.route === route || hasRoute(node.children, route));
}

/** Ids of the groups from the top down to the first group that `matches` ([] when none does). */
export function groupPath(
  nodes: readonly MenuNode[],
  matches: (group: MenuNode) => boolean,
): readonly number[] {
  for (const node of nodes) {
    const below = groupPath(node.children, matches);
    if (node.type !== 'group') {
      if (below.length > 0) return below;
    } else if (below.length > 0 || matches(node)) {
      return [node.id, ...below];
    }
  }
  return [];
}
