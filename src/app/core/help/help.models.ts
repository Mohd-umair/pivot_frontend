/**
 * In-app help from GET /api/v1/me/help (Laravel HelpService, text in
 * the backend's config/help.php). Built from the signed-in user's
 * permissions: only what they CAN do is listed, and each line names the
 * role(s) that give it. Role names come from the database, never from code.
 */

export interface HelpProject {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

/** A role the user holds; `all_projects` false = only on `projects`. */
export interface HelpRole {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly colour: string;
  readonly all_projects: boolean;
  readonly projects: readonly HelpProject[];
}

export type HelpRoleRef = Pick<HelpRole, 'id' | 'name' | 'colour'>;

export interface HelpAction {
  /** Short heading: what the user can do. */
  readonly text: string;
  /** How to do it, one instruction per line, for someone new to the app. */
  readonly steps: readonly string[];
  /** What the user sees when it worked (null when there is nothing to add). */
  readonly result: string | null;
  /** Roles that give this action (empty when every signed-in user can do it). */
  readonly roles: readonly HelpRoleRef[];
  readonly everyone: boolean;
  /** False = only on `projects`. */
  readonly all_projects: boolean;
  readonly projects: readonly HelpProject[];
}

export interface HelpPage {
  readonly key: string;
  readonly title: string;
  readonly route: string | null;
  readonly intro: string;
  readonly actions: readonly HelpAction[];
}

/** GET me/help/{page} */
export interface PageHelp {
  readonly roles: readonly HelpRole[];
  readonly page: HelpPage;
}

/** GET me/help */
export interface GlobalHelp {
  readonly roles: readonly HelpRole[];
  readonly pages: readonly HelpPage[];
}

/** "All projects" or "Only on ABC, DEF" for a role or an action. */
export function scopeLabel(item: {
  readonly all_projects: boolean;
  readonly projects: readonly HelpProject[];
}): string {
  if (item.all_projects) return 'All projects';
  const codes = item.projects.map((p) => p.code);
  return codes.length ? `Only on ${codes.join(', ')}` : '';
}

/** Pages whose title, intro or an action (heading, steps or roles) contains every word of `query` (case-insensitive). */
export function filterHelp(pages: readonly HelpPage[], query: string): HelpPage[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...pages];
  const has = (text: string) => words.every((w) => text.toLowerCase().includes(w));

  return pages.flatMap((page) => {
    if (has(`${page.title} ${page.intro}`)) return [page];
    const actions = page.actions.filter((a) =>
      has(
        `${a.text} ${a.steps.join(' ')} ${a.result ?? ''} ${a.roles.map((r) => r.name).join(' ')}`,
      ),
    );
    return actions.length ? [{ ...page, actions }] : [];
  });
}
