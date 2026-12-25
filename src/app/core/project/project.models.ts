export interface Project {
  readonly id: string; // ULID
  readonly code: string;
  readonly name: string;
  readonly status: 'active' | 'on_hold' | 'closed';
  readonly is_head_office: boolean;
  /** Which part of the project picker lists it. */
  readonly group: 'department' | 'project';
}
