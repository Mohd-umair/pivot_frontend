import { Permission } from '../../../core/auth/auth.models';
import { CatalogPermission, PermissionModule } from '../admin.models';

const VIEW = 'view';

/** How much of a module a role holds: the four buttons on a module's card. */
export type ModuleLevel = 'none' | 'view' | 'custom' | 'full';

export const LEVEL_LABELS: Readonly<Record<ModuleLevel, string>> = {
  none: 'No access',
  view: 'View only',
  custom: 'Custom',
  full: 'Full',
};

export function heldIn(module: PermissionModule, selected: ReadonlySet<Permission>): number {
  return module.permissions.filter((p) => selected.has(p.key)).length;
}

/** "View only" = every View of the module and nothing else. */
export function moduleLevel(
  module: PermissionModule,
  selected: ReadonlySet<Permission>,
): ModuleLevel {
  const held = module.permissions.filter((p) => selected.has(p.key));
  if (held.length === 0) return 'none';
  if (held.length === module.permissions.length) return 'full';
  const views = module.permissions.filter((p) => p.action === VIEW);
  return held.length === views.length && held.every((p) => p.action === VIEW) ? 'view' : 'custom';
}

/** The permissions of a module at a level the user can pick. */
export function levelKeys(
  module: PermissionModule,
  level: Exclude<ModuleLevel, 'custom'>,
): readonly Permission[] {
  if (level === 'none') return [];
  return module.permissions.filter((p) => level === 'full' || p.action === VIEW).map((p) => p.key);
}

/** True when the role holds something, and all of it is View. */
export function isReadOnly(
  catalog: readonly PermissionModule[],
  selected: ReadonlySet<Permission>,
): boolean {
  const held = catalog.flatMap((m) => m.permissions).filter((p) => selected.has(p.key));
  return held.length > 0 && held.every((p) => p.action === VIEW);
}

/* ---------- unsaved changes ---------- */

export interface PermissionChange {
  readonly key: Permission;
  readonly kind: 'added' | 'removed';
  readonly module: string;
  readonly moduleLabel: string;
  readonly feature: string;
  readonly featureLabel: string;
  readonly actionLabel: string;
}

/** What differs between the saved role and the ticked boxes, in catalog order. */
export function permissionChanges(
  original: ReadonlySet<Permission>,
  selected: ReadonlySet<Permission>,
  catalog: readonly PermissionModule[],
): readonly PermissionChange[] {
  return catalog.flatMap((m) => {
    const features = new Map(m.features.map((f) => [f.key, f.label]));
    return m.permissions
      .filter((p) => original.has(p.key) !== selected.has(p.key))
      .map((p) => ({
        key: p.key,
        kind: selected.has(p.key) ? ('added' as const) : ('removed' as const),
        module: m.module,
        moduleLabel: m.label,
        feature: p.feature,
        featureLabel: features.get(p.feature) ?? p.feature,
        actionLabel: p.action_label,
      }));
  });
}

/** "+1 added, −1 removed in Safety" for the bar at the bottom. */
export function describeChanges(changes: readonly PermissionChange[]): string {
  const added = changes.filter((c) => c.kind === 'added').length;
  const removed = changes.length - added;
  const counts = [added > 0 ? `+${added} added` : '', removed > 0 ? `−${removed} removed` : '']
    .filter(Boolean)
    .join(', ');
  const modules = [...new Set(changes.map((c) => c.moduleLabel))];
  if (modules.length === 0) return '';
  return `${counts} in ${modules.length > 2 ? `${modules.length} modules` : modules.join(' and ')}`;
}

/* ---------- the module list and the folded cards ---------- */

/** The grey words on a folded module card, after its level. */
export function moduleHint(module: PermissionModule): string {
  if (module.sensitive) return module.sensitive;
  if (module.company_wide_only) return 'applies only when granted on all projects';
  const others = [
    ...new Set(
      module.permissions
        .filter((p) => !COLUMN_ACTIONS.includes(p.action))
        .map((p) => p.action_label),
    ),
  ];
  if (others.length > 0) return `includes ${sentence(others.slice(0, 3))}`;
  const n = module.features.length;
  return n === 1 ? '1 feature' : `${n} features`;
}

/** Actions with their own column; the rest are "other". Same list as the table. */
export const COLUMN_ACTIONS: readonly string[] = [
  'view',
  'add',
  'edit',
  'delete',
  'import',
  'export',
];

/* ---------- "What this role can do" ---------- */

export interface RoleSummary {
  readonly can: readonly string[];
  readonly cannot: readonly string[];
  /** Sensitive things that stay off, e.g. masked document numbers. */
  readonly notes: readonly string[];
}

/**
 * The role in a few plain lines, made from the catalog only, so a new
 * permission shows here by itself.
 */
export function summarize(
  catalog: readonly PermissionModule[],
  selected: ReadonlySet<Permission>,
): RoleSummary {
  const can: string[] = [];
  const closed: string[] = [];
  const notes: string[] = [];

  for (const m of catalog) {
    const held = m.permissions.filter((p) => selected.has(p.key));
    if (held.length === 0) {
      closed.push(m.label);
      continue;
    }
    if (held.length === m.permissions.length) {
      can.push(`${m.label}: everything`);
    } else {
      const labels = new Map(m.features.map((f) => [f.key, f.label]));
      const viewed = held
        .filter((p) => p.action === VIEW)
        .map((p) => lowerFirst(labels.get(p.feature) ?? p.feature));
      const actions = [...new Set(held.filter((p) => p.action !== VIEW).map(actionName))];
      const parts = [
        viewed.length > 0 ? `view ${sentence(viewed)}` : '',
        actions.length > 0 ? `${viewed.length > 0 ? 'can also ' : ''}${sentence(actions)}` : '',
      ].filter(Boolean);
      can.push(`${m.label}: ${parts.join('; ')}`);
    }
    for (const p of m.permissions) {
      const viewKey = `${m.module}.${p.feature}.${VIEW}` as Permission;
      if (p.sensitive && !selected.has(p.key) && selected.has(viewKey)) {
        notes.push(`${p.when_off ? `${p.when_off} ` : ''}“${p.action_label}” is off.`);
      }
    }
  }

  const cannot: string[] = [];
  if (can.length === 0) cannot.push('This role has no permissions yet');
  else {
    if (isReadOnly(catalog, selected)) {
      cannot.push("Can't add, edit, delete, import or export anything");
    }
    if (closed.length > 0) cannot.push(`No access to ${sentence(closed, 'or')}`);
  }
  return { can, cannot, notes };
}

const actionName = (p: CatalogPermission): string => lowerFirst(p.action_label);

/** "Employee list" -> "employee list"; "ID documents" and "PPE items" stay. */
function lowerFirst(text: string): string {
  return /^[A-Z][a-z]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text;
}

/** ["a", "b", "c"] -> "a, b and c". */
function sentence(items: readonly string[], joiner = 'and'): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} ${joiner} ${items[items.length - 1]}`;
}
