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

/** A section stands in the row above the towers, or in the row below them. */
export type SectionRow = 'above' | 'below';

export const SECTION_ROWS: readonly { readonly value: SectionRow; readonly label: string }[] = [
  { value: 'above', label: 'Above the towers' },
  { value: 'below', label: 'Below the towers' },
];

/** One person as a box of the chart needs them. */
export interface ChartPerson extends EmployeeSummary {
  readonly id: string;
  readonly has_photo: boolean;
}

/** A part of the project that one team builds: one tower, or several buildings together. */
export interface Package {
  readonly id: string;
  readonly name: string;
  readonly sort_order: number;
  readonly is_active: boolean;
}

export interface Tower {
  readonly id: string;
  readonly name: string;
  readonly sort_order: number;
  readonly is_active: boolean;
  /** The package it is part of; null = none. */
  readonly package: string | null;
}

export interface Section {
  readonly id: string;
  readonly name: string;
  readonly sort_order: number;
  readonly colour: SectionColour;
  readonly row: SectionRow;
}

/** A designation from the list of positions. */
export interface ChartPosition {
  readonly id: string;
  readonly title: string;
}

/** What every box says about its post. */
export interface ChartPost {
  /** What a vacant post is called; null when somebody is in the box. */
  readonly post: string | null;
  /** The own name of the post, when it has one beside its position. */
  readonly post_name: string | null;
  /** The designation of the post, whoever is in it. */
  readonly position: ChartPosition | null;
  /** Whose post it was, when they left the project or the company. */
  readonly was: string | null;
}

/** One box of the chart: a post, with a person in it or vacant. */
export interface ChartMember extends ChartPost {
  readonly id: string;
  /** null = a vacant post. */
  readonly person: ChartPerson | null;
  /** Id of another member; null = top of the chart. */
  readonly reports_to: string | null;
  /** Id of the member they lead a team together with: both stand side by side. */
  readonly leads_with: string | null;
  /** Id of a second member, drawn with a dashed line. */
  readonly coordinates_with: string | null;
  /** The package of its tower; a box without a tower can have one of its own. null = none. */
  readonly package: string | null;
  /** null = the whole project. */
  readonly tower: string | null;
  readonly section: string | null;
  readonly shift: Shift;
  /** Belongs to another project, but works here too. */
  readonly is_shared: boolean;
  /** Set when the box is no post but a designation of the standard structure: what it says under the title. */
  readonly designation?: {
    readonly line: string | null;
    readonly tags: readonly string[];
    /** The colour of the part of the structure it belongs to; null = the plain colour. */
    readonly tone: string | null;
  };
}

/** One designation of the standard structure, with what is counted for it. */
export interface StructureBox {
  readonly id: string;
  readonly title: string;
  /** Id of the designation it normally works under; null = nobody. */
  readonly under: string | null;
  /** People who have the designation now. */
  readonly people: number;
  /** Posts of the designation on the charts, and how many of them are filled or vacant. */
  readonly posts: number;
  readonly filled: number;
  readonly vacant: number;
}

/** Somebody who belongs on the chart but has no place on it. */
export interface WaitingPerson extends ChartPost {
  /** Id of the box they had; null for somebody new. */
  readonly id: string | null;
  /** null = a vacant post that lost its place. */
  readonly person: ChartPerson | null;
  /** How many people come with them. */
  readonly team: number;
  /** The manager who is gone; null for somebody new. */
  readonly was_under: string | null;
  readonly package: string | null;
  readonly tower: string | null;
  readonly section: string | null;
  readonly shift: Shift;
}

export interface OrgChart {
  readonly project: Project;
  readonly packages: readonly Package[];
  readonly towers: readonly Tower[];
  readonly sections: readonly Section[];
  readonly members: readonly ChartMember[];
  /** Empty for those who may not change the chart. */
  readonly waiting: readonly WaitingPerson[];
}

/** Where a box stands. The ids are those of other boxes of the chart. */
export interface PlaceLines {
  readonly project: string;
  /** null = top of the chart. */
  readonly reports_to: string | null;
  readonly leads_with: string | null;
  readonly coordinates_with: string | null;
  /** Counts for a box without a tower; in a tower the box is in the package of that tower. */
  readonly package: string | null;
  readonly tower: string | null;
  readonly section: string | null;
  readonly shift: Shift;
  readonly with_team: boolean;
}

export interface PlacePayload extends PlaceLines {
  /** Employee ids. */
  readonly people: readonly string[];
  /** The vacant post the one person takes. */
  readonly post?: string;
}

export interface PostPayload extends PlaceLines {
  /** Id of the position; null = the post has only an own name. */
  readonly position: string | null;
  /** The own name of the post; null = the box shows the position. */
  readonly title: string | null;
  /** How many of the same to add; only for new posts. */
  readonly count?: number;
}

/** The name on a box: the person, or what the vacant post is called. */
export function boxName(box: Pick<ChartMember, 'person' | 'post'>): string {
  return box.person?.full_name ?? box.post ?? 'Vacant post';
}

/** A box in a list to choose from. */
export function boxLabel(box: Pick<ChartMember, 'person' | 'post'>): string {
  const p = box.person;
  return p
    ? [p.full_name, p.position?.title, p.employee_no].filter(Boolean).join(' · ')
    : `${box.post ?? ''} · Vacant post`;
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
  /** `towers` is how many towers are part of the package. */
  readonly packages: readonly (Counted<Package> & { readonly towers: number })[];
  readonly towers: readonly Counted<Tower>[];
  readonly sections: readonly Counted<Section>[];
}

export interface PartPayload {
  /** Only for a new one. */
  readonly project?: string;
  readonly name: string;
  readonly sort_order?: number;
  readonly is_active?: boolean;
  /** Of a tower: the package it is part of (null = none). */
  readonly package?: string | null;
  /** Of a package: the towers that are part of it from now on. */
  readonly towers?: readonly string[];
  readonly colour?: SectionColour;
  readonly row?: SectionRow;
}

export interface Designation {
  readonly id: string;
  readonly title: string;
  /** null = automatic: staff, foremen and charge hands. */
  readonly show_on_chart: boolean | null;
  /** The standard structure: the designation this one normally works under. */
  readonly works_under: ChartPosition | null;
  /** draft = filled in by the app and not checked yet; manual = somebody chose it; null = nobody said yet. */
  readonly works_under_source: 'draft' | 'manual' | null;
  readonly people: number;
  readonly shown: number;
}

/** A post somebody holds on the chart of a project. */
export interface HeldPost {
  /** The code of the project. */
  readonly project: string;
  readonly post: string;
  /** The name of the package the post is in; null = none. */
  readonly package: string | null;
}

/**
 * Somebody who could take a vacant post. `here` = of this project and waiting for
 * a post, `free` = in no post on any chart, `placed` = holds a post on another chart.
 */
export interface Candidate extends ChartPerson {
  readonly group: 'here' | 'free' | 'placed';
  readonly holds: readonly HeldPost[];
}

export interface Candidates {
  readonly people: readonly Candidate[];
  /** Everybody who fits; `people` is the first part of them. */
  readonly total: number;
}

/** One designation on the Staff requirement page. */
export interface RequirementRow {
  readonly id: string;
  readonly title: string;
  /** How deep it stands in the standard structure; 0 = under nobody. */
  readonly level: number;
  /** The designation it normally works under. */
  readonly under: string | null;
  /** false = no place in the standard structure yet: its posts go to the top of the chart. */
  readonly in_structure: boolean;
  /** People with this designation in the whole company, and those of them in no post on any chart. */
  readonly people: number;
  readonly free: number;
  /** The posts the chart of the project has for it now. */
  readonly posts: number;
  readonly filled: number;
  readonly vacant: number;
}

/** A package the numbers can be typed for, with the posts it has now. */
export interface RequirementPackage {
  readonly id: string;
  readonly name: string;
  readonly posts: number;
}

/**
 * Which posts the Staff requirement page counts: null = the whole project,
 * 'none' = the posts in no package, else the id of a package.
 */
export type RequirementScope = string | null;

export interface StaffRequirement {
  /** The numbers of the whole project, or of the package that was asked for. */
  readonly rows: readonly RequirementRow[];
  /** Empty: the project is not divided into packages, and the numbers are typed for the whole project. */
  readonly packages: readonly RequirementPackage[];
  /** Posts of the project that are in no package. */
  readonly outside: number;
  readonly can_edit: boolean;
  /** The highest number one designation takes. */
  readonly most: number;
}

export interface Need {
  readonly position: string;
  readonly count: number;
}

export interface RequirementSaved {
  readonly added: number;
  readonly removed: number;
}
