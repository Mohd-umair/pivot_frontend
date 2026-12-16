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
  /** Modules whose permissions only work when the role is granted on all projects. */
  readonly companyWideOnlyModules: readonly string[];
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
    .map((m) => ({
      module: m.label,
      labels: m.permissions.filter((p) => selected.has(p.key)).map((p) => p.label),
      companyWideOnly: m.company_wide_only,
    }))
    .filter((m) => m.labels.length > 0);

  return {
    menu,
    adminTabs: adminSections.filter((s) => selected.has(s.permission)).map((s) => s.label),
    capabilities: capabilities.map(({ module, labels }) => ({ module, labels })),
    companyWideOnlyModules: capabilities.filter((m) => m.companyWideOnly).map((m) => m.module),
  };
}

/** Case-insensitive match on label, description or key; empty query keeps everything. */
export function filterCatalog(
  catalog: readonly PermissionModule[],
  query: string,
): readonly PermissionModule[] {
  const q = query.trim().toLowerCase();
  if (!q) return catalog;
  return catalog
    .map((m) => {
      if (m.label.toLowerCase().includes(q)) return m;
      return {
        ...m,
        permissions: m.permissions.filter((p) =>
          [p.label, p.description, p.key].some((t) => t.toLowerCase().includes(q)),
        ),
      };
    })
    .filter((m) => m.permissions.length > 0);
}
