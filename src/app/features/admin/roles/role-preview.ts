import { Permission } from '../../../core/auth/auth.models';
import { NAVIGATION, NavSection } from '../../../layout/navigation';
import { ADMIN_SECTIONS, AdminSection } from '../admin.sections';
import { PermissionModule } from '../admin.models';

export interface PreviewNavItem {
  readonly label: string;
  readonly icon: string;
}

export interface PreviewCapability {
  readonly module: string;
  readonly labels: readonly string[];
}

export interface RolePreview {
  readonly menu: readonly { readonly title?: string; readonly items: readonly PreviewNavItem[] }[];
  readonly adminTabs: readonly string[];
  readonly capabilities: readonly PreviewCapability[];
  /** Modules (or single permissions) that only work when the role is granted on all projects. */
  readonly companyWideOnly: readonly string[];
}

/**
 * "View as role": what a user holding ONLY these permissions would see.
 * Pure function over the same data the sidebar and admin tabs use, so the
 * preview cannot drift from the real menus.
 */
export function previewRole(
  selected: ReadonlySet<Permission>,
  catalog: readonly PermissionModule[],
  navigation: readonly NavSection[] = NAVIGATION,
  adminSections: readonly AdminSection[] = ADMIN_SECTIONS,
): RolePreview {
  const visible = (needs: readonly Permission[]) =>
    needs.length === 0 || needs.some((p) => selected.has(p));

  const menu = navigation
    .map((s) => ({
      title: s.title,
      items: s.items
        .filter((i) => visible(i.permissions))
        .map((i) => ({ label: i.label, icon: i.icon })),
    }))
    .filter((s) => s.items.length > 0);

  const capabilities = catalog
    .map((m) => ({ module: m, held: m.permissions.filter((p) => selected.has(p.key)) }))
    .filter((m) => m.held.length > 0);

  return {
    menu,
    adminTabs: adminSections.filter((s) => selected.has(s.permission)).map((s) => s.label),
    capabilities: capabilities.map(({ module, held }) => ({
      module: module.label,
      labels: held.map((p) => p.label),
    })),
    companyWideOnly: capabilities.flatMap(({ module, held }) =>
      module.company_wide_only
        ? [module.label]
        : held.filter((p) => p.company_wide_only).map((p) => p.label),
    ),
  };
}

/**
 * Case-insensitive match on label, description or key; empty query keeps
 * everything. A feature keeps its whole row, so the table never shows an
 * action as missing just because it does not match.
 */
export function filterCatalog(
  catalog: readonly PermissionModule[],
  query: string,
): readonly PermissionModule[] {
  const q = query.trim().toLowerCase();
  if (!q) return catalog;
  return catalog
    .map((m) => {
      if (m.label.toLowerCase().includes(q)) return m;
      const hits = m.permissions.filter((p) =>
        [p.label, p.description, p.key].some((t) => t.toLowerCase().includes(q)),
      );
      const features = new Set(hits.map((p) => p.feature).filter((f) => f !== null));
      return {
        ...m,
        permissions: m.permissions.filter(
          (p) => hits.includes(p) || (p.feature !== null && features.has(p.feature)),
        ),
      };
    })
    .filter((m) => m.permissions.length > 0);
}
