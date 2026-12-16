import { MenuAdminItem, MenuMove } from './menu-admin.models';

/*
 * Pure helpers for the Menu Manager tree (no Angular), so the tree rules are
 * easy to test. The server checks the same rules again on save:
 *   - a section is a top-level heading only;
 *   - a parent is a section or a group, never a link;
 *   - nothing moves under itself or one of its own children.
 */

export function childrenOf(item: MenuAdminItem): readonly MenuAdminItem[] {
  return item.children ?? [];
}

export function isContainer(item: Pick<MenuAdminItem, 'type'>): boolean {
  return item.type !== 'link';
}

export function findNode(tree: readonly MenuAdminItem[], id: number): MenuAdminItem | null {
  for (const node of tree) {
    if (node.id === id) return node;
    const found = findNode(childrenOf(node), id);
    if (found) return found;
  }
  return null;
}

/** Ids of the node and everything below it. */
export function subtreeIds(node: MenuAdminItem): Set<number> {
  const ids = new Set<number>([node.id]);
  for (const child of childrenOf(node)) subtreeIds(child).forEach((id) => ids.add(id));
  return ids;
}

/** Why `node` may not go under `parentId` (null = top level), or null when it may. */
export function dropProblem(
  tree: readonly MenuAdminItem[],
  node: MenuAdminItem,
  parentId: number | null,
): string | null {
  if (parentId === null) return null;
  if (node.type === 'section') return 'A section can only be at the top level.';
  const parent = findNode(tree, parentId);
  if (!parent) return 'That parent no longer exists.';
  if (!isContainer(parent)) return 'A link cannot hold other items.';
  if (subtreeIds(node).has(parentId)) return 'An item cannot go inside itself or its own children.';
  return null;
}

/**
 * The tree after moving `id` to position `index` among the children of
 * `parentId` (null = top level). Returns the same tree when the move is not
 * allowed. Never mutates its input.
 */
export function moveNode(
  tree: readonly MenuAdminItem[],
  id: number,
  parentId: number | null,
  index: number,
): readonly MenuAdminItem[] {
  const node = findNode(tree, id);
  if (!node || dropProblem(tree, node, parentId) !== null) return tree;

  const without = removeNode(tree, id);
  const moved: MenuAdminItem = { ...node, parent_id: parentId };
  if (parentId === null) return insertAt(without, moved, index);
  return mapChildren(without, parentId, (children) => insertAt(children, moved, index));
}

/** Parent id and position of a node (for the up / down buttons). */
export function locate(
  tree: readonly MenuAdminItem[],
  id: number,
  parentId: number | null = null,
): { parentId: number | null; index: number; siblings: number } | null {
  const i = tree.findIndex((n) => n.id === id);
  if (i >= 0) return { parentId, index: i, siblings: tree.length };
  for (const node of tree) {
    const found = locate(childrenOf(node), id, node.id);
    if (found) return found;
  }
  return null;
}

/** Every row's parent and position, for PUT admin/menu-items/reorder. */
export function toMoves(
  tree: readonly MenuAdminItem[],
  parentId: number | null = null,
): MenuMove[] {
  return tree.flatMap((node, i) => [
    { id: node.id, parent_id: parentId, sort_order: (i + 1) * 10 },
    ...toMoves(childrenOf(node), node.id),
  ]);
}

/** Sections and groups as "Parent" choices, indented, leaving out `exclude` and its children. */
export function parentChoices(
  tree: readonly MenuAdminItem[],
  exclude: MenuAdminItem | null,
  depth = 0,
): { id: number; label: string; depth: number; type: MenuAdminItem['type'] }[] {
  const skip = exclude ? subtreeIds(exclude) : new Set<number>();
  return tree.flatMap((node) =>
    !isContainer(node) || skip.has(node.id)
      ? []
      : [
          { id: node.id, label: node.label, depth, type: node.type },
          ...parentChoices(childrenOf(node), exclude, depth + 1),
        ],
  );
}

function removeNode(tree: readonly MenuAdminItem[], id: number): readonly MenuAdminItem[] {
  return tree
    .filter((n) => n.id !== id)
    .map((n) => (n.children ? { ...n, children: removeNode(n.children, id) } : n));
}

function insertAt(
  list: readonly MenuAdminItem[],
  node: MenuAdminItem,
  index: number,
): readonly MenuAdminItem[] {
  const copy = [...list];
  copy.splice(Math.max(0, Math.min(index, copy.length)), 0, node);
  return copy;
}

function mapChildren(
  tree: readonly MenuAdminItem[],
  parentId: number,
  fn: (children: readonly MenuAdminItem[]) => readonly MenuAdminItem[],
): readonly MenuAdminItem[] {
  return tree.map((n) =>
    n.id === parentId
      ? { ...n, children: fn(childrenOf(n)) }
      : n.children
        ? { ...n, children: mapChildren(n.children, parentId, fn) }
        : n,
  );
}
