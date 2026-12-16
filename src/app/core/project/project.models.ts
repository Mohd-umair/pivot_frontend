export interface Project {
  readonly id: string; // ULID
  readonly code: string;
  readonly name: string;
  readonly status: 'active' | 'on_hold' | 'closed';
  readonly is_head_office: boolean;
}
