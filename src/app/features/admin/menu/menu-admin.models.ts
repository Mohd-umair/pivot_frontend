import { MenuItemType } from '../../../core/menu/menu.models';

/**
 * One row of the Menu Manager (GET admin/menu-items, Laravel MenuItemResource).
 * Unlike GET me/menu this is the admin view: inactive rows, permission key
 * and sort order included, nothing filtered by permission.
 */
export interface MenuAdminItem {
  readonly id: number;
  readonly parent_id: number | null;
  readonly type: MenuItemType;
  readonly label: string;
  readonly icon: string | null;
  readonly route: string | null;
  readonly external_url: string | null;
  readonly open_in_new_tab: boolean;
  readonly permission_key: string | null;
  readonly badge_source: string | null;
  readonly sort_order: number;
  readonly is_active: boolean;
  /** Shared default row (company_id NULL) rather than the company's own. */
  readonly is_shared: boolean;
  readonly updated_at: string | null;
  readonly deleted_at: string | null;
  /** Only in the deleted list. */
  readonly parent_label?: string | null;
  /** Only in the tree. */
  readonly children?: readonly MenuAdminItem[];
}

/** POST / PUT body. */
export interface MenuItemPayload {
  readonly type: MenuItemType;
  readonly label: string;
  readonly parent_id: number | null;
  readonly icon: string | null;
  readonly route: string | null;
  readonly external_url: string | null;
  readonly open_in_new_tab: boolean;
  readonly permission_key: string | null;
  readonly is_active: boolean;
}

/** One row of PUT admin/menu-items/reorder. */
export interface MenuMove {
  readonly id: number;
  readonly parent_id: number | null;
  readonly sort_order: number;
}

export interface MenuPermissionModule {
  readonly module: string;
  readonly label: string;
  readonly company_wide_only: boolean;
  readonly permissions: readonly { key: string; label: string; description: string }[];
}

/** GET admin/menu-items/options: pick-lists for the form. */
export interface MenuOptions {
  readonly types: readonly { value: MenuItemType; label: string }[];
  readonly permissions: readonly MenuPermissionModule[];
  readonly routes: readonly { path: string; label: string }[];
  readonly icons: readonly string[];
}
