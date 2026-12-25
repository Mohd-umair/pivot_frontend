import { Project } from '../../../core/project/project.models';

/** One row of Admin > Projects: a site, or a department such as Finance. */
export interface AdminProject extends Project {
  readonly client: string | null;
  readonly location_city: string | null;
  readonly start_date: string | null; // YYYY-MM-DD
  readonly end_date: string | null;
  /** People working there now (those who left are not counted). */
  readonly employees_count: number;
}

export type ProjectPayload = Pick<
  AdminProject,
  'code' | 'name' | 'group' | 'status' | 'client' | 'location_city' | 'start_date' | 'end_date'
>;

export const PROJECT_TYPE_LABEL: Readonly<Record<Project['group'], string>> = {
  project: 'Project',
  department: 'Department',
};

export const PROJECT_STATUS_LABEL: Readonly<Record<Project['status'], string>> = {
  active: 'Active',
  on_hold: 'On hold',
  closed: 'Closed',
};
