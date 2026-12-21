/** Admin > Settings: business settings and alert rules (settings.manage). */

export interface SettingItem {
  readonly key: string;
  readonly label: string;
  readonly description: string | null;
  readonly value: number | string | null;
  readonly default: number | string | null;
  readonly type: 'integer' | 'string';
}

export type AlertEventKey =
  'refresher_due' | 'refresher_overdue' | 'certificate_expiry' | 'id_expiry' | 'ppe_expiry';

export interface AlertRoleRef {
  readonly id: string;
  readonly name: string;
  readonly colour: string;
  readonly is_active: boolean;
}

export interface AlertRule {
  readonly id: string;
  readonly event: AlertEventKey;
  readonly event_label: string;
  readonly days_before: number;
  readonly channel: string;
  /** "Email" or "In the app". */
  readonly channel_label: string;
  readonly recipients: readonly AlertRoleRef[];
  readonly is_active: boolean;
  readonly updated_at: string | null;
}

export interface AlertEventOption {
  readonly value: AlertEventKey;
  readonly label: string;
  readonly uses_days_before: boolean;
}

export interface AlertRuleOptions {
  readonly events: readonly AlertEventOption[];
  readonly channels: readonly { readonly value: string; readonly label: string }[];
  readonly roles: readonly AlertRoleRef[];
}

export interface AlertRulePayload {
  readonly event: AlertEventKey;
  readonly days_before: number;
  readonly channel: string;
  readonly recipient_roles: readonly string[];
  readonly is_active: boolean;
}

export interface AlertPreview {
  readonly recipient: { readonly id: string; readonly name: string; readonly email: string };
  readonly channel: string;
  readonly channel_label: string;
  readonly scope: string;
  readonly counts: Partial<Record<AlertEventKey, number>>;
  readonly total: number;
}

/* ------------------------------------------------------------ audit log */

export interface AuditChange {
  readonly field: string;
  readonly old: unknown;
  readonly new: unknown;
}

export interface ActivityEntry {
  readonly at: string | null;
  readonly log: string | null;
  readonly event: string | null;
  readonly description: string;
  readonly subject: {
    readonly type: string;
    readonly label: string;
    readonly employee_id: string | null;
  } | null;
  readonly by: { readonly id: string; readonly name: string } | null;
  readonly changes: readonly AuditChange[];
  readonly values_hidden: boolean;
  readonly details: Record<string, unknown>;
}

export interface AccessEntry {
  readonly at: string | null;
  readonly action: string;
  readonly action_label: string;
  readonly user: { readonly id: string; readonly name: string } | null;
  readonly employee: {
    readonly id: string;
    readonly employee_no: string;
    readonly full_name: string;
  } | null;
  readonly ip_address: string | null;
  readonly user_agent: string | null;
  readonly context: Record<string, unknown>;
}

export interface AuditOptions {
  readonly logs: readonly string[];
  readonly events: readonly string[];
  readonly actions: readonly { readonly value: string; readonly label: string }[];
  readonly users: readonly { readonly id: string; readonly name: string; readonly email: string }[];
}

export interface AuditQuery {
  readonly page: number;
  readonly per_page: number;
  readonly log?: string | null;
  readonly event?: string | null;
  readonly action?: string | null;
  readonly user?: string | null;
  readonly search?: string | null;
  readonly from?: string | null;
  readonly to?: string | null;
}
