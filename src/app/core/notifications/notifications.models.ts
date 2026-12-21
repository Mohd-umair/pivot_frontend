/** The bell: the signed-in user's in-app alerts (GET me/notifications). */

/** One worker row of an alert, e.g. "Safety shoes, due 17-Dec-2026". */
export interface AlertItem {
  readonly employee_no: string;
  readonly full_name: string;
  /** Project code; only on all-projects alerts. */
  readonly project: string | null;
  readonly label: string;
  readonly due_on: string | null;
  readonly overdue: boolean;
  /** "Due soon", "Overdue" or "Expired". */
  readonly status: string;
  /** App path to open, e.g. /employees/01J...?section=ppe */
  readonly path: string;
}

export interface AlertSection {
  readonly event: string;
  readonly title: string;
  readonly note: string;
  /** All rows of the day; `items` keeps only the first few. */
  readonly total: number;
  readonly items: readonly AlertItem[];
}

/** What a daily alert digest saved (type alert_digest). */
export interface AlertDigestData {
  readonly title: string;
  readonly scope: string;
  readonly all_projects: boolean;
  readonly date: string;
  readonly total: number;
  readonly sections: readonly AlertSection[];
}

export interface AppNotification {
  readonly id: string;
  readonly type: string;
  readonly title: string;
  readonly content: Partial<AlertDigestData>;
  readonly read_at: string | null;
  readonly created_at: string | null;
}

export interface NotificationPage {
  readonly items: readonly AppNotification[];
  readonly unreadCount: number;
  readonly hasMore: boolean;
}
