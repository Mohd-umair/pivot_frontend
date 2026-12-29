import { Project } from '../../core/project/project.models';
import { EmployeeSummary } from '../../shared/employee/employee-details';

export type Shift = 'day' | 'night';
export type SectionColour = 'blue' | 'teal' | 'amber' | 'purple' | 'rose' | 'slate';

export const SECTION_COLOURS: readonly { readonly value: SectionColour; readonly label: string }[] =
  [
    { value: 'blue', label: 'Blue' },
    { value: 'teal', label: 'Teal' },
    { value: 'amber', label: 'Yellow' },
    { value: 'purple', label: 'Purple' },
    { value: 'rose', label: 'Pink' },
    { value: 'slate', label: 'Grey blue' },
  ];

/** One person as a box of the chart needs them. */
export interface ChartPerson extends EmployeeSummary {
  readonly id: string;
  readonly has_photo: boolean;
}

export interface Tower {
  readonly id: string;
  readonly name: string;
  readonly sort_order: number;
  readonly is_active: boolean;
}

export interface Section {
  readonly id: string;
  readonly name: string;
  readonly sort_order: number;
  readonly colour: SectionColour;
}

export interface ChartMember {
  readonly id: string;
  readonly person: ChartPerson;
  /** Id of another member; null = top of the chart. */
  readonly reports_to: string | null;
  /** null = the whole project. */
  readonly tower: string | null;
  readonly section: string | null;
  readonly shift: Shift;
  /** Belongs to another project, but works here too. */
  readonly is_shared: boolean;
}

/** Somebody who belongs on the chart but has no place on it. */
export interface WaitingPerson {
  readonly person: ChartPerson;
  /** How many people come with them. */
  readonly team: number;
  /** The manager who is gone; null for somebody new. */
  readonly was_under: string | null;
  readonly tower: string | null;
  readonly section: string | null;
  readonly shift: Shift;
}

export interface OrgChart {
  readonly project: Project;
  readonly towers: readonly Tower[];
  readonly sections: readonly Section[];
  readonly members: readonly ChartMember[];
  /** Empty for those who may not change the chart. */
  readonly waiting: readonly WaitingPerson[];
}

export interface PlacePayload {
  readonly project: string;
  readonly people: readonly string[];
  /** Employee id of the manager; null = top of the chart. */
  readonly reports_to: string | null;
  readonly tower: string | null;
  readonly section: string | null;
  readonly shift: Shift;
  readonly with_team: boolean;
}

export interface ChartImport {
  readonly saved: boolean;
  readonly new: number;
  readonly changed: number;
  readonly same: number;
  /** Rows without a manager: left as they are. */
  readonly empty: number;
  readonly problems: readonly { readonly row: number; readonly message: string }[];
  readonly problem_count: number;
}

export type Counted<T> = T & { readonly people: number };

export interface ChartSetup {
  readonly towers: readonly Counted<Tower>[];
  readonly sections: readonly Counted<Section>[];
}

export interface PartPayload {
  /** Only for a new one. */
  readonly project?: string;
  readonly name: string;
  readonly sort_order?: number;
  readonly is_active?: boolean;
  readonly colour?: SectionColour;
}

export interface Designation {
  readonly id: string;
  readonly title: string;
  /** null = automatic: staff, foremen and charge hands. */
  readonly show_on_chart: boolean | null;
  readonly people: number;
  readonly shown: number;
}
