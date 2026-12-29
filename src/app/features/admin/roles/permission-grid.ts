import { Permission } from '../../../core/auth/auth.models';
import { CatalogPermission, PermissionModule } from '../admin.models';

/** Actions with their own column, in this order. Every other action goes under "Other". */
const COLUMN_ORDER = ['view', 'add', 'edit', 'delete', 'import', 'export'];

export interface GridColumn {
  readonly action: string;
  readonly label: string;
}

export interface GridRow {
  readonly feature: string;
  readonly label: string;
  /** One per column; null = the feature has no such action. */
  readonly cells: readonly (CatalogPermission | null)[];
  readonly others: readonly CatalogPermission[];
  readonly permissions: readonly CatalogPermission[];
}

export interface PermissionGrid {
  readonly columns: readonly GridColumn[];
  readonly rows: readonly GridRow[];
  readonly hasOthers: boolean;
}

/** A page that will not work because the role lacks another permission. */
export interface MissingNeed {
  readonly key: Permission;
  readonly label: string;
  /** What needs it, e.g. "Helmet tags". */
  readonly neededBy: readonly string[];
}

/** Features as rows, actions as columns. Null for a module without features (the old list). */
export function gridOf(module: PermissionModule): PermissionGrid | null {
  if (module.features.length === 0) return null;

  const columns = COLUMN_ORDER.flatMap((action) => {
    const first = module.permissions.find((p) => p.action === action);
    return first ? [{ action, label: first.action_label ?? action }] : [];
  });
  const rows = module.features
    .map((f) => {
      const permissions = module.permissions.filter((p) => p.feature === f.key);
      return {
        feature: f.key,
        label: f.label,
        cells: columns.map((c) => permissions.find((p) => p.action === c.action) ?? null),
        others: permissions.filter((p) => !COLUMN_ORDER.includes(p.action ?? '')),
        permissions,
      };
    })
    .filter((r) => r.permissions.length > 0);

  return { columns, rows, hasOthers: rows.some((r) => r.others.length > 0) };
}

/**
 * The selection plus everything it includes (adding brings the feature's view),
 * the same way the server reads a role.
 */
export function withIncluded(
  selected: Iterable<Permission>,
  catalog: readonly PermissionModule[],
): ReadonlySet<Permission> {
  const includes = new Map(
    catalog.flatMap((m) => m.permissions).map((p) => [p.key, p.includes] as const),
  );
  const out = new Set<Permission>();
  const todo = [...selected];
  while (todo.length > 0) {
    const key = todo.pop() as Permission;
    if (out.has(key)) continue;
    out.add(key);
    todo.push(...(includes.get(key) ?? []));
  }
  return out;
}

/** Unticking a permission also unticks what cannot work without it (no view, no add). */
export function without(
  selected: ReadonlySet<Permission>,
  removed: readonly Permission[],
  catalog: readonly PermissionModule[],
): ReadonlySet<Permission> {
  return new Set(
    [...selected].filter((key) => {
      const brings = withIncluded([key], catalog);
      return !removed.some((r) => brings.has(r));
    }),
  );
}

/** Permissions the ticked pages need but the role does not have. A hint, never a block. */
export function missingNeeds(
  selected: ReadonlySet<Permission>,
  catalog: readonly PermissionModule[],
): readonly MissingNeed[] {
  const labels = new Map(catalog.flatMap((m) => m.permissions).map((p) => [p.key, p.label]));
  const missing = new Map<Permission, Set<string>>();
  for (const module of catalog) {
    const features = new Map(module.features.map((f) => [f.key, f.label]));
    for (const p of module.permissions) {
      if (!selected.has(p.key)) continue;
      for (const need of p.needs) {
        if (selected.has(need)) continue;
        const by = missing.get(need) ?? new Set<string>();
        by.add(features.get(p.feature ?? '') ?? p.label);
        missing.set(need, by);
      }
    }
  }
  return [...missing].map(([key, by]) => ({
    key,
    label: labels.get(key) ?? key,
    neededBy: [...by],
  }));
}
