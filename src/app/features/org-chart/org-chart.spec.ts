import { HttpErrorResponse } from '@angular/common/http';
import { Type, WritableSignal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { Permission } from '../../core/auth/auth.models';
import { signedInWith } from '../../core/auth/auth.testing';
import { ProjectContextService } from '../../core/project/project-context.service';
import { ChartImportDialog } from './chart-import.dialog';
import { ChartPartDialog, ChartPartDialogData } from './chart-part.dialog';
import { StandardStructurePage } from './standard-structure.page';
import { TowersPage } from './towers.page';
import {
  ChartFilters,
  ChartNode,
  NO_CHART_FILTERS,
  ChartPart,
  buildTree,
  countPeople,
  countPosts,
  linkEnds,
  linkPath,
  managersOf,
  pathTo,
  teamHeads,
  teamOf,
} from './chart-tree';
import { ManpowerGateway } from '../manpower/manpower.gateway';
import { OrgChartGateway } from './org-chart.gateway';
import {
  Candidate,
  ChartMember,
  ChartPerson,
  Designation,
  OrgChart,
  RequirementRow,
  StructureBox,
  WaitingPerson,
} from './org-chart.models';
import { OrgChartPage, partsPerRow } from './org-chart.page';
import { PlaceDialog, PlaceDialogData } from './place.dialog';
import { STRUCTURE_TONES, structureChart } from './structure-chart';
import { CandidatesDialog, CandidatesDialogData } from './candidates.dialog';
import { PostsDialog, PostsDialogData } from './posts.dialog';
import { changesOf, problemOf, sumOf } from './staff-requirement';
import { StaffRequirementPage } from './staff-requirement.page';
import { WorksUnderDialog, WorksUnderDialogData } from './works-under.dialog';

const project = {
  id: 'p1',
  code: 'P900',
  name: 'Towers',
  status: 'active',
  is_head_office: false,
  group: 'project',
} as const;

function member(id: string, reports_to: string | null, over: Partial<ChartMember> = {}) {
  return {
    id,
    person: {
      id: `e-${id}`,
      employee_no: id,
      full_name: `Person ${id}`,
      contract_type: 'STAFF',
      position: { title: 'Foreman' },
      status: 'active',
      project,
      has_photo: true,
    },
    post: null,
    post_name: null,
    position: null,
    was: null,
    reports_to,
    leads_with: null,
    coordinates_with: null,
    package: null,
    tower: null,
    section: null,
    shift: 'day',
    is_shared: false,
    ...over,
  } as ChartMember & { person: ChartPerson };
}

/** A post nobody holds. */
const vacantPost = (id: string, reports_to: string | null, over: Partial<ChartMember> = {}) =>
  ({ ...member(id, reports_to, over), person: null, post: `Post ${id}` }) as ChartMember;

const away = member('hand', 'foreman', { tower: 't1' });
/** Manager > engineer (tower 1) > foreman > hand on leave; and an office and a night team. */
const chart: OrgChart = {
  project,
  packages: [],
  towers: [
    { id: 't1', name: 'Tower 1', sort_order: 1, is_active: true, package: null },
    { id: 't2', name: 'Tower 2', sort_order: 2, is_active: false, package: null },
  ],
  sections: [{ id: 's1', name: 'Engineering', sort_order: 1, colour: 'teal', row: 'above' }],
  members: [
    { ...away, person: { ...away.person, status: 'on_leave' } },
    member('foreman', 'engineer', { tower: 't1' }),
    member('engineer', 'manager', { tower: 't1' }),
    member('manager', null),
    member('office', 'manager', { section: 's1' }),
    member('night', 'manager', { shift: 'night' }),
  ],
  waiting: [
    {
      id: null,
      post: null,
      post_name: null,
      position: null,
      was: null,
      person: { ...member('new', null).person },
      team: 0,
      was_under: null,
      package: null,
      tower: null,
      section: null,
      shift: 'day',
    },
  ] as WaitingPerson[],
};
const newcomer = member('new', null).person;

/** The same chart with packages: tower 1 is part of Package T1, the office works for GF to B5. */
const packed: OrgChart = {
  ...chart,
  packages: [
    { id: 'k1', name: 'Package T1', sort_order: 1, is_active: true },
    { id: 'k2', name: 'GF to B5', sort_order: 2, is_active: true },
    { id: 'k3', name: 'Old package', sort_order: 3, is_active: false },
  ],
  towers: [{ ...chart.towers[0], package: 'k1' }, chart.towers[1]],
  members: chart.members.map((m) => ({
    ...m,
    package: m.tower === 't1' ? 'k1' : m.id === 'office' ? 'k2' : null,
  })),
};

const ids = (nodes: readonly ChartNode[]): unknown[] =>
  nodes.map((n) => (n.children.length ? [n.member.id, ids(n.children)] : n.member.id));

describe('the tree of a chart', () => {
  it('puts everybody under their manager and splits a team into blocks', () => {
    const [top] = buildTree(chart, null);

    expect(ids([top])).toEqual([
      ['manager', [['engineer', [['foreman', ['hand']]]], 'night', 'office']],
    ]);
    expect(top.below).toBe(5);
    expect(top.column).toBe(false);
    expect(top.parts.map((p) => [p.title, p.tone, p.people])).toEqual([
      ['Engineering', 'teal', 1],
      ['Tower 1', 'tower', 3],
      ['Night shift', 'night', 1],
    ]);
    // From the engineer down it is a list, without a new block for the same tower.
    expect(top.children[0].column).toBe(true);
    expect(top.children[0].parts.map((p) => p.title)).toEqual([null]);
  });

  it('shows one tower with the managers above it', () => {
    expect(ids(buildTree(chart, 't1'))).toEqual([
      ['manager', [['engineer', [['foreman', ['hand']]]]]],
    ]);
    expect(buildTree(chart, 't2')).toEqual([]);
  });

  it('keeps the managers above those who match the filters, but does not count them', () => {
    const filters = { ...NO_CHART_FILTERS, status: ['on_leave'] as const };
    const [top] = buildTree(chart, null, filters);

    expect(ids([top])).toEqual([['manager', [['engineer', [['foreman', ['hand']]]]]]]);
    expect([top.aside, top.below, top.parts[0].people]).toEqual([true, 1, 1]);
    const [hand] = top.children[0].children[0].children;
    expect(hand.aside).toBe(false);
    expect(buildTree(chart, null, { ...filters, contract: ['LABOUR'] })).toEqual([]);
  });

  it('puts people without a team into one column', () => {
    const wide = {
      ...chart,
      members: [...chart.members, member('a', 'manager'), member('b', 'manager')],
    };
    expect(buildTree(wide, null)[0].parts[0].columns.map((c) => c.length)).toEqual([2]);
  });

  it('shows one package, or one tower of it, with the managers above', () => {
    expect(ids(buildTree(packed, { package: 'k2', tower: null }))).toEqual([
      ['manager', ['office']],
    ]);
    expect(ids(buildTree(packed, { package: 'k1', tower: 't1' }))).toEqual([
      ['manager', [['engineer', [['foreman', ['hand']]]]]],
    ]);
    expect(buildTree(packed, { package: 'k2', tower: 't1' })).toEqual([]);
    expect(buildTree(packed, { package: null, tower: null })).toEqual(buildTree(packed, null));
    expect(countPeople(packed.members, 'package').get('k1')).toEqual({
      people: 3,
      onLeave: 1,
      vacant: 0,
    });
    expect(countPeople(packed.members, 'package').has('k3')).toBe(false);
  });

  it('counts people and leave, and finds managers and teams', () => {
    expect(countPeople(chart.members).get(null)).toEqual({ people: 6, onLeave: 1, vacant: 0 });
    expect(countPeople(chart.members).get('t1')).toEqual({ people: 3, onLeave: 1, vacant: 0 });
    expect(managersOf(chart.members, 'hand').map((m) => m.id)).toEqual([
      'foreman',
      'engineer',
      'manager',
    ]);
    expect([...teamOf(chart.members, 'engineer')].sort()).toEqual(['engineer', 'foreman', 'hand']);
  });

  it('puts the blocks of a big team in rows: sections, towers, sections below, night', () => {
    const banded: OrgChart = {
      ...chart,
      sections: [
        ...chart.sections,
        { id: 's2', name: 'BIM', sort_order: 2, colour: 'purple', row: 'below' },
      ],
      members: [...chart.members, member('bim', 'manager', { section: 's2' })],
    };
    const [top] = buildTree(banded, null);

    expect(top.rows.map((row) => row.map((p) => p.title))).toEqual([
      ['Engineering'],
      ['Tower 1'],
      ['BIM'],
      ['Night shift'],
    ]);
    // A list under one person is one row.
    expect(top.children[0].rows).toHaveLength(1);
  });

  it('draws those who lead together side by side, with one team under all of them', () => {
    const pair: OrgChart = {
      ...chart,
      members: [
        member('boss', null),
        member('a', 'boss'),
        member('b', 'boss', { leads_with: 'a' }),
        member('under-a', 'a'),
        member('under-b', 'b'),
        // Not under the same person as "a": stands alone.
        member('c', 'under-a', { leads_with: 'a' }),
      ],
    };
    const [top] = buildTree(pair, null);

    expect(ids([top])).toEqual([['boss', [['a', [['under-a', ['c']], 'under-b']]]]]);
    const [a] = top.children;
    expect(a.partners.map((p) => p.member.id)).toEqual(['b']);
    expect([top.below, a.below, a.column]).toEqual([5, 3, false]);
    expect(pathTo([top], 'b')).toEqual(['boss']);
    expect(pathTo([top], 'c')).toEqual(['boss', 'a', 'under-a']);
    expect(teamHeads([top])).toEqual(['a', 'under-a']);
  });

  it('keeps a vacant post on the chart, counts it apart, and hides it under filters', () => {
    const open: OrgChart = {
      ...chart,
      members: [...chart.members, vacantPost('vp', 'engineer', { tower: 't1' })],
    };

    expect(ids(buildTree(open, 't1'))).toEqual([
      ['manager', [['engineer', [['foreman', ['hand']], 'vp']]]],
    ]);
    expect(countPeople(open.members).get('t1')).toEqual({ people: 3, onLeave: 1, vacant: 1 });
    const filters = { ...NO_CHART_FILTERS, status: ['active'] as const };
    expect(JSON.stringify(ids(buildTree(open, null, filters)))).not.toContain('vp');
  });

  it('counts the posts by position: filled, vacant, and who still waits for one', () => {
    const fitter = { id: 'pos-f', title: 'Fitter' };
    const members = [
      ...chart.members, // six posts of people whose position is Foreman
      vacantPost('v1', 'engineer', { position: { id: 'pos-1', title: 'Foreman' } }),
      vacantPost('v2', 'engineer', { position: fitter, tower: 't1' }),
      vacantPost('v3', 'engineer', { position: fitter, post_name: 'Fitter Tower 1' }),
      vacantPost('v4', 'engineer', { post_name: 'Planner' }),
      // A post counts under its own position, whoever is in it.
      member('acting', 'engineer', { position: fitter }),
    ];

    // The newcomer of the chart is a foreman, so the vacant foreman post needs nobody from outside.
    expect(countPosts(members, chart.waiting)).toEqual([
      { title: 'Fitter', posts: 3, filled: 1, vacant: 2, waiting: 0, toFind: 2 },
      { title: 'Foreman', posts: 7, filled: 6, vacant: 1, waiting: 1, toFind: 0 },
      { title: 'Planner', posts: 1, filled: 0, vacant: 1, waiting: 0, toFind: 1 },
    ]);
    // Somebody who waits with a position that has no post is listed too.
    expect(countPosts([], chart.waiting)).toEqual([
      { title: 'Foreman', posts: 0, filled: 0, vacant: 0, waiting: 1, toFind: 0 },
    ]);
  });

  it('runs the dashed line between the boxes, from side to side', () => {
    const box = (left: number, top: number) => ({ left, right: left + 200, top, bottom: top + 60 });
    // Side by side: straight across the space between them.
    expect(linkPath(box(0, 0), box(216, 0), [])).toBe('M200 30H208V30H216');
    // One above the other: out on the right, down, and in on the right.
    expect(linkPath(box(0, 0), box(0, 140), [box(0, 70)])).toBe('M200 30H208V170H200');
    // A box in the way on the right: the line goes round it.
    expect(linkPath(box(0, 0), box(300, 140), [box(216, 0)])).toBe('M200 30H208V170H300');

    // The dot stands where the line starts; the arrow points into the box where it ends.
    expect(linkEnds('M200 30H208V170H300')).toEqual({
      dot: { x: 200, y: 30 },
      arrow: '300,170 288,164 288,176',
    });
    // Arriving from the right, on a short last piece: the arrow points left and is shorter.
    expect(linkEnds('M200.5 30H208.5V170H200.5')?.arrow).toBe('200.5,170 208.5,164 208.5,176');
    expect(linkEnds('')).toBeNull();
  });
});

/** Manager > engineer > foreman; nobody chose a line for the camp boss. */
const boxes: readonly StructureBox[] = [
  { id: 'pm', title: 'Project Manager', under: null, people: 1, posts: 1, filled: 1, vacant: 0 },
  { id: 'se', title: 'Site Engineer', under: 'pm', people: 3, posts: 4, filled: 2, vacant: 2 },
  { id: 'fm', title: 'Foreman', under: 'se', people: 0, posts: 0, filled: 0, vacant: 0 },
  { id: 'cb', title: 'Camp Boss', under: null, people: 1, posts: 0, filled: 0, vacant: 0 },
];

function setup(
  gateway: object,
  options: {
    data?: unknown;
    can?: readonly Permission[] | 'all';
    project?: string | null;
    manpower?: object;
  } = {},
) {
  const close = vi.fn();
  const selectedId = signal(options.project === undefined ? 'p1' : options.project);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { snapshot: { data: {} } } },
      signedInWith(options.can),
      { provide: MAT_DIALOG_DATA, useValue: options.data },
      { provide: MatDialogRef, useValue: { close } },
      { provide: OrgChartGateway, useValue: { projects: () => of([project]), ...gateway } },
      { provide: ManpowerGateway, useValue: { zones: () => of([]), ...options.manpower } },
      {
        provide: ProjectContextService,
        useValue: {
          selectedId,
          selected: () => (selectedId() ? project : null),
          select: (id: string) => selectedId.set(id),
        },
      },
    ],
  });
  return { close };
}

async function show<T>(component: Type<T>) {
  const fixture = TestBed.createComponent(component);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const button = (text: string) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
  return { fixture, el, button };
}

describe('the standard structure as a chart', () => {
  it('makes a box of every designation with a line, and leaves the others beside it', () => {
    const { chart: drawn, loose } = structureChart(boxes, false);
    expect(drawn.members.map((m) => [m.post, m.reports_to])).toEqual([
      ['Project Manager', null],
      ['Site Engineer', 'pm'],
      ['Foreman', 'se'],
    ]);
    expect(loose.map((b) => b.title)).toEqual(['Camp Boss']);
    expect(buildTree(drawn, null)).toHaveLength(1);
    // One under the other, nowhere a split: no parts, so no colours.
    expect(drawn.members[1].designation).toEqual({
      line: '3 people',
      tags: ['4 posts', '2 vacant'],
      tone: null,
    });
  });

  it('says only how many people of the project have a designation, for a sample', () => {
    const { chart: drawn } = structureChart(boxes, true);
    expect(drawn.members.map((m) => m.designation)).toEqual([
      { line: '1 person here', tags: [], tone: null },
      { line: '3 people here', tags: [], tone: null },
      { line: null, tags: [], tone: null },
    ]);
  });

  it('gives every part under the top designation a colour of its own, in the order of the drawing', () => {
    const box = (id: string, under: string | null): StructureBox => ({
      ...boxes[0],
      id,
      title: id,
      under,
    });
    // Nine departments under the director; "site" is the deepest, "alone" has nobody under it.
    const parts = ['bim', 'cost', 'hse', 'mep', 'qa', 'qs', 'site', 'store', 'time'];
    const { chart: drawn } = structureChart(
      [
        box('director', null),
        ...parts.flatMap((p) => [box(p, 'director'), box(`${p}-engineer`, p)]),
        box('site-foreman', 'site-engineer'),
        box('alone', 'director'),
      ],
      false,
    );
    const tone = (id: string) => drawn.members.find((m) => m.id === id)?.designation?.tone;

    expect(tone('director')).toBeNull();
    expect(tone('alone')).toBeNull();
    // Everything of a department has its colour.
    expect([tone('site'), tone('site-engineer'), tone('site-foreman')]).toEqual([
      'blue',
      'blue',
      'blue',
    ]);
    // As drawn: the deepest first, then by name; after the last colour the list starts again.
    const inOrder = ['site', 'bim', 'cost', 'hse', 'mep', 'qa', 'qs', 'store', 'time'].map(tone);
    expect(inOrder).toEqual([...STRUCTURE_TONES, 'blue', 'amber']);
    expect(inOrder.every((t, i) => t !== inOrder[i + 1])).toBe(true);
  });

  it('starts the parts where the structure first splits, also under a chief above the director', () => {
    const box = (id: string, under: string | null): StructureBox => ({
      ...boxes[0],
      id,
      title: id,
      under,
    });
    const { chart: drawn } = structureChart(
      [
        box('chief', null),
        box('director', 'chief'),
        ...['hse', 'qa', 'site'].flatMap((p) => [box(p, 'director'), box(`${p}-engineer`, p)]),
      ],
      false,
    );
    const tone = (id: string) => drawn.members.find((m) => m.id === id)?.designation?.tone;

    expect([tone('chief'), tone('director')]).toEqual([null, null]);
    expect(['hse', 'qa', 'site'].map(tone)).toEqual(['blue', 'amber', 'teal']);
    expect(tone('qa-engineer')).toBe('amber');
  });

  it('draws the structure as an outline: the top in the middle, the parts in rows, each part a list', () => {
    const box = (id: string, under: string | null): StructureBox => ({
      ...boxes[0],
      id,
      title: id,
      under,
    });
    // Eleven departments under the director; "site" is four deep, "alone" has nobody under it.
    const parts = ['bim', 'cost', 'hse', 'it', 'mep', 'plant', 'qa', 'qs', 'site', 'store'];
    const { chart: drawn } = structureChart(
      [
        box('chief', null),
        box('director', 'chief'),
        ...parts.flatMap((p) => [box(p, 'director'), box(`${p}-engineer`, p)]),
        box('site-foreman', 'site-engineer'),
        box('site-charge-hand', 'site-foreman'),
        box('alone', 'director'),
      ],
      false,
    );
    const [chief] = buildTree(drawn, null, undefined, { perRow: 5 });
    const director = chief.children[0];
    const ids = (row: readonly ChartPart[]) =>
      row.flatMap((p) => p.columns.map((c) => c.map((n) => n.member.id).join('+')));

    // The chief has only the director below: one line straight down, no rows yet.
    expect([chief.column, chief.rows.length]).toEqual([false, 1]);
    // Eleven parts with room for five: 4 + 4 + 3, the deepest first, those alone last.
    expect(director.column).toBe(false);
    expect(director.rows.map(ids)).toEqual([
      ['site', 'bim', 'cost', 'hse'],
      ['it', 'mep', 'plant', 'qa'],
      ['qs', 'store', 'alone'],
    ]);
    // A part is one list all the way down, however deep it is.
    const site = director.children.find((n) => n.member.id === 'site');
    expect(site?.depth).toBe(3);
    expect([site?.column, site?.children[0].column]).toEqual([true, true]);

    // Room for all of them: one row, side by side.
    const wide = buildTree(drawn, null, undefined, { perRow: 12 })[0].children[0];
    expect(wide.rows).toHaveLength(1);
    // Without the outline, as a chart of posts is drawn: one row, a deep team side by side.
    const plain = buildTree(drawn, null)[0].children[0];
    expect(plain.rows).toHaveLength(1);
    expect(plain.children.find((n) => n.member.id === 'site')?.column).toBe(false);
  });

  it('puts as many parts side by side as can be read on the screen', () => {
    expect(partsPerRow(0)).toBe(4); // not measured yet
    expect(partsPerRow(1495)).toBe(5); // a wide screen with the list beside the chart
    expect(partsPerRow(900)).toBe(3);
    expect(partsPerRow(320)).toBe(2); // a phone: never one under the other only
    expect(partsPerRow(6000)).toBe(8);
  });

  it('keeps a designation at the top when the one above it is not in the list', () => {
    const { chart: drawn, loose } = structureChart(
      [{ ...boxes[1], under: 'gone' }, boxes[2]],
      false,
    );
    expect(drawn.members.map((m) => m.reports_to)).toEqual([null, 'se']);
    expect(loose).toEqual([]);
  });
});

describe('OrgChartPage', () => {
  const gateway = {
    chart: () => of(chart),
    photos: (_: string, people: readonly string[]) =>
      of(Object.fromEntries(people.slice(0, 1).map((id) => [id, 'data:image/png;base64,AA==']))),
  };

  it('draws a box for everybody, grey on leave, with photo or default drawing', async () => {
    setup(gateway);
    const { el } = await show(OrgChartPage);

    expect(el.querySelectorAll('app-chart-node')).toHaveLength(6);
    const grey = el.querySelectorAll('.box.away');
    expect(grey).toHaveLength(1);
    expect(grey[0].textContent).toContain('On leave');
    const photos = [...el.querySelectorAll('.drawing img')].map((i) => i.getAttribute('src'));
    expect(photos).toHaveLength(6);
    expect(photos.filter((src) => src?.startsWith('data:'))).toHaveLength(1);
    expect(photos.filter((src) => src === 'people/default-staff.svg')).toHaveLength(5);
    expect(el.querySelector('.towers')?.textContent).toContain('1 on leave');
    expect(el.querySelector('.towers')?.textContent).not.toContain('Tower 2'); // empty and not in use
    expect(el.querySelector('.waiting')?.textContent).toContain('Not placed yet (1)');
  });

  it('draws staff of a department in a suit and tie, on the chart and in the list', async () => {
    const office = { ...project, group: 'department' } as const;
    const inOffice = (m: ChartMember) => ({
      ...m,
      person: m.person && { ...m.person, project: office },
    });
    const labourer = { ...inOffice(chart.members[2]), id: 'labourer' };
    setup({
      ...gateway,
      photos: () => of({}),
      chart: () =>
        of({
          ...chart,
          members: [
            ...chart.members.slice(0, 3),
            inOffice(chart.members[3]),
            {
              ...labourer,
              person: labourer.person && { ...labourer.person, contract_type: 'LABOUR' },
            },
          ],
          waiting: chart.waiting.map((w) => ({
            ...w,
            person: w.person && { ...w.person, project: office },
          })),
        }),
    });
    const { el } = await show(OrgChartPage);

    const drawn = [...el.querySelectorAll('.drawing img')].map((i) => i.getAttribute('src'));
    expect(drawn.filter((src) => src === 'people/default-office.svg')).toHaveLength(1);
    expect(drawn.filter((src) => src === 'people/default-staff.svg')).toHaveLength(3);
    expect(drawn.filter((src) => src === 'people/default-labour.svg')).toHaveLength(1);
    expect(el.querySelector('.waiting img')?.getAttribute('src')).toBe('people/default-office.svg');
  });

  it('shows one tower, and closes a team', async () => {
    setup(gateway);
    const { el, button, fixture } = await show(OrgChartPage);

    button('Tower 1')?.click();
    await fixture.whenStable();
    expect(el.querySelectorAll('app-chart-node')).toHaveLength(4);

    el.querySelector<HTMLElement>('#chart-box-engineer .fold')?.click();
    await fixture.whenStable();
    expect(el.querySelectorAll('app-chart-node')).toHaveLength(2);
  });

  it('shows the buttons of the packages above the towers, and one package at a time', async () => {
    setup({ ...gateway, chart: () => of(packed) });
    const { el, button, fixture } = await show(OrgChartPage);
    const groups = () =>
      [...el.querySelectorAll('.towers')].map((g) =>
        [...g.querySelectorAll('strong')].map((b) => b.textContent),
      );

    // A package that is not in use and has no posts gets no button.
    expect(groups()).toEqual([
      ['All packages', 'Package T1', 'GF to B5'],
      ['All towers', 'Tower 1'],
    ]);
    expect(button('Package T1')?.textContent).toContain('3 people');

    button('GF to B5')?.click();
    await fixture.whenStable();
    expect(el.querySelectorAll('app-chart-node')).toHaveLength(2);
    // It has no towers, so there is only the whole package to see.
    expect(groups()[1]).toEqual(['Whole package']);

    button('Package T1')?.click();
    await fixture.whenStable();
    expect(el.querySelectorAll('app-chart-node')).toHaveLength(4);
    expect(groups()[1]).toEqual(['All towers', 'Tower 1']);
  });

  it('shows no package buttons for a project without packages', async () => {
    setup(gateway);
    const { el, button } = await show(OrgChartPage);

    expect(button('All packages')).toBeUndefined();
    expect(el.querySelectorAll('.towers')).toHaveLength(1);
  });

  it('filters the chart and the list, and never places somebody who is hidden', async () => {
    const person = (id: string, over: object) => ({
      ...chart.waiting[0],
      person: { ...chart.waiting[0].person, id, full_name: `New ${id}`, ...over },
    });
    const waiting = [
      person('a', { contract_type: 'LABOUR', position: { title: 'Charge hand' } }),
      person('b', { position: null }),
    ];
    setup({ ...gateway, chart: () => of({ ...chart, waiting }) });
    const { el, button, fixture } = await show(OrgChartPage);
    const page = fixture.componentInstance as unknown as {
      setFilters(f: Partial<ChartFilters>): void;
      toggle(id: string): void;
      positions(): readonly string[];
      show(m: ChartMember): void;
    };
    expect(page.positions()).toEqual(['Charge hand', 'Foreman']);
    expect(button('Clear filters')).toBeUndefined();

    page.toggle('a');
    page.toggle('b');
    page.setFilters({ contract: ['LABOUR'] });
    await fixture.whenStable();
    expect(el.querySelector('.waiting h2')?.textContent).toContain('(1 of 2)');
    expect(el.querySelector('.waiting ul')?.textContent).toContain('New a');
    expect(button('Place (1)')).toBeDefined();
    expect(el.querySelector('.canvas')?.textContent).toContain('matches the filters');

    page.setFilters({ contract: [], status: ['on_leave'] });
    await fixture.whenStable();
    expect(el.querySelectorAll('app-chart-node')).toHaveLength(4);
    expect(el.querySelectorAll('.box.aside')).toHaveLength(3);
    expect(el.querySelector('.waiting ul')?.textContent).toContain('matches the filters');

    button('Clear filters')?.click();
    await fixture.whenStable();
    expect(el.querySelectorAll('app-chart-node')).toHaveLength(6);

    // Somebody the filters hide is shown when the user looks for them.
    Element.prototype.scrollIntoView = () => undefined;
    page.setFilters({ status: ['on_leave'] });
    page.show(chart.members[4]);
    await fixture.whenStable();
    expect(el.querySelector('#chart-box-office.found')).not.toBeNull();
  });

  it('hides the list of people without a place, and shows it again', async () => {
    setup(gateway);
    const { el, button, fixture } = await show(OrgChartPage);

    button('Not placed yet (1)')?.click();
    await fixture.whenStable();
    expect(el.querySelector('.waiting')).toBeNull();
    button('Not placed yet (1)')?.click();
    await fixture.whenStable();
    expect(el.querySelector('.waiting')).not.toBeNull();
  });

  it('gives those who may only look no list and no upload', async () => {
    setup(gateway, { can: ['org-chart.chart.view'] });
    const { el, button } = await show(OrgChartPage);

    expect(el.querySelector('.waiting')).toBeNull();
    expect(button('Upload Excel')).toBeUndefined();
  });

  it('draws the standard structure of the company until a project is chosen', async () => {
    const load = vi.fn(() => of(chart));
    const structure = vi.fn<OrgChartGateway['structure']>(() => of(boxes));
    const open = vi.fn();
    setup({ ...gateway, chart: load, structure }, { project: null });
    TestBed.overrideProvider(MatDialog, { useValue: { open } });
    const { el, button, fixture } = await show(OrgChartPage);
    expect(load).not.toHaveBeenCalled();
    expect(structure).toHaveBeenCalledWith(null);

    expect(el.querySelector('.note')?.textContent).toContain('Standard structure of the company');
    const labels = [...el.querySelectorAll('.box.designation .person')].map((b) =>
      b.getAttribute('aria-label'),
    );
    expect(labels).toEqual([
      'Project Manager, 1 person, 1 post, All filled',
      'Site Engineer, 3 people, 4 posts, 2 vacant',
      'Foreman, Nobody now, No posts',
    ]);
    // A designation without a line stands beside the drawing; no filter, tower or list of people.
    expect(el.querySelector('.loose')?.textContent).toContain('No line yet (1)');
    expect(el.querySelector('.loose li')?.textContent).toContain('Camp Boss');
    expect(el.querySelector('.towers')).toBeNull();
    expect(el.querySelector('mat-select')).toBeNull();
    expect(el.querySelector('.drawing.sample')).toBeNull();
    // The part under the top designation has its colour; the top one stays plain.
    expect(
      [...el.querySelectorAll('.box.designation')].map((b) => b.getAttribute('data-tone')),
    ).toEqual([null, null, null]);
    // A designation is nobody's post: a click opens nothing.
    el.querySelector<HTMLElement>('.box .person')?.click();
    expect(open).not.toHaveBeenCalled();

    button('P900 · Towers')?.click();
    await fixture.whenStable();
    expect(load).toHaveBeenCalledWith('p1');
    expect(el.querySelectorAll('.box.designation')).toHaveLength(0);
    expect(el.querySelectorAll('app-chart-node')).toHaveLength(6);
    expect(el.querySelector('.note')).toBeNull();
  });

  it('shows the structure as a pale sample for a project without posts', async () => {
    const waits = { ...chart, members: [], waiting: chart.waiting };
    const structure = vi.fn<OrgChartGateway['structure']>(() =>
      of(
        boxes.map((b) => ({ ...b, people: b.title === 'Camp Boss' ? 2 : 0, posts: 0, vacant: 0 })),
      ),
    );
    setup({ ...gateway, chart: () => of(waits), structure });
    const { el } = await show(OrgChartPage);

    expect(structure).toHaveBeenCalledWith('p1');
    expect(el.querySelector('.drawing.sample')).not.toBeNull();
    expect(el.querySelectorAll('.box.designation')).toHaveLength(3);
    expect(el.querySelector('.box .tag')).toBeNull();
    const note = el.querySelector('.note')?.textContent?.replace(/\s+/g, ' ');
    expect(note).toContain('This chart has no posts yet');
    expect(note).toContain('Not in the standard structure: Camp Boss (2).');
    expect(el.querySelector('.note a')?.getAttribute('href')).toBe('/staff-requirement');
    // The people of the project can still be put on the chart by hand.
    expect(el.querySelector('.waiting:not(.loose)')).not.toBeNull();
    expect(el.querySelector('.loose')).toBeNull();
  });

  it('keeps the page of an empty project when the sample cannot be read', async () => {
    const empty = { ...chart, members: [], waiting: [] };
    setup(
      { ...gateway, chart: () => of(empty), structure: () => throwError(() => new Error('no')) },
      { can: ['org-chart.chart.view'] },
    );
    const { el } = await show(OrgChartPage);
    expect(el.querySelector('.error-banner')).toBeNull();
    expect(el.querySelector('.canvas .empty')?.textContent).toContain(
      'Nobody is on this chart yet',
    );
  });

  it('hides the Staff requirement button from somebody who may not open that page', async () => {
    const empty = { ...chart, members: [], waiting: [] };
    setup(
      { ...gateway, chart: () => of(empty), structure: () => of(boxes) },
      { can: ['org-chart.chart.view'] },
    );
    const viewer = await show(OrgChartPage);
    expect(viewer.el.querySelector('.drawing.sample')).not.toBeNull();
    expect(viewer.el.querySelector('.note a')).toBeNull();
  });

  it('draws vacant posts, people who lead together, and the dashed line', async () => {
    const lost = { ...chart.waiting[0], id: 'vp2', person: null, post: 'Planner', was_under: 'X' };
    const members = [
      ...chart.members,
      vacantPost('vp', 'engineer', { tower: 't1' }),
      vacantPost('gone', 'engineer', {
        tower: 't1',
        was: 'Person old',
        post: 'Foreman Tower 1',
        post_name: 'Foreman Tower 1',
        position: { id: 'pos-f', title: 'Foreman' },
      }),
      // A name that only repeats the position is not shown twice.
      vacantPost('same', 'engineer', {
        tower: 't1',
        post: 'Fitter',
        post_name: 'fitter',
        position: { id: 'pos-x', title: 'Fitter' },
      }),
      member('deputy', null, { leads_with: 'manager' }),
      member('qa', 'manager', { coordinates_with: 'hand' }),
    ];
    const load = vi.fn(() => of({ ...chart, members, waiting: [...chart.waiting, lost] }));
    setup({ ...gateway, chart: load });
    const { el, button, fixture } = await show(OrgChartPage);

    const post = el.querySelector('#chart-box-vp');
    expect(post?.classList.contains('vacant')).toBe(true);
    expect(post?.textContent).toContain('Post vp');
    expect(post?.textContent).toContain('Vacant');
    // The post of somebody who left stays, and says whose it was.
    expect(el.querySelector('#chart-box-gone')?.textContent).toContain('Was Person old');
    expect(el.querySelector('#chart-box-gone .title')?.textContent).toBe('Foreman');
    expect(el.querySelectorAll('#chart-box-same .title')).toHaveLength(0);
    expect(el.querySelector('.towers')?.textContent).toContain('8 people');
    expect(el.querySelector('.towers')?.textContent).toContain('3 vacant');
    // The two heads of the project stand in one row; the team is under both.
    expect(el.querySelectorAll('.heads.joint > .box')).toHaveLength(2);
    expect(el.querySelectorAll('.drawing > app-chart-node')).toHaveLength(1);
    expect(el.querySelectorAll('.links .link')).toHaveLength(1);
    // A vacant post that lost its place waits in the list, without a tick box.
    const row = [...el.querySelectorAll('.waiting li')].find((li) =>
      li.textContent?.includes('Planner'),
    );
    expect(row?.textContent).toContain('Vacant post');
    expect(row?.querySelector('mat-checkbox')).toBeNull();
    expect(button('Add posts')).toBeDefined();

    // The list of posts opens from the top of the page, for the tower that is chosen.
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({} as never);
    button('Posts')?.click();
    expect(open).toHaveBeenCalledWith(
      PostsDialog,
      expect.objectContaining({ data: expect.objectContaining({ tower: null, canEdit: true }) }),
    );
    open.mockRestore();

    // No line to a box that is not on the screen.
    el.querySelector<HTMLElement>('#chart-box-foreman .fold')?.click();
    await fixture.whenStable();
    expect(el.querySelector('#chart-box-hand')).toBeNull();
    expect(el.querySelectorAll('.links .link')).toHaveLength(0);
  });

  it('keeps the dashed line on its boxes, whatever the browser reports and whenever the space changes', async () => {
    // Where the two boxes stand in the drawing, in its own pixels (200 by 60 each).
    const place: Record<string, [number, number]> = {
      'chart-box-hand': [100, 300],
      'chart-box-qa': [500, 100],
    };
    // What the browser reports is scaled and moved: a zoomed drawing somewhere on the page.
    let reported = { scale: 0.5, left: 40, top: 10 };
    const rect = (left: number, top: number, width: number, height: number) =>
      ({ left, top, right: left + width, bottom: top + height, width, height }) as DOMRect;
    const measure = vi
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: Element) {
        const { scale, left, top } = reported;
        if (this.classList.contains('ruler')) return rect(left, top, 100 * scale, 0);
        const at = place[this.id];
        if (!at) return rect(left, top, 0, 0);
        return rect(left + at[0] * scale, top + at[1] * scale, 200 * scale, 60 * scale);
      });
    let spaceChanged: () => void = () => undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(changed: () => void) {
          spaceChanged = changed;
        }
        observe(): void {
          // nothing to watch in a test
        }
        disconnect(): void {
          // nothing to watch in a test
        }
      },
    );
    try {
      const members = [...chart.members, member('qa', 'manager', { coordinates_with: 'hand' })];
      setup({ ...gateway, chart: () => of({ ...chart, members }) });
      const { el, fixture } = await show(OrgChartPage);
      const line = () => el.querySelector('.links .link')?.getAttribute('d');
      const again = async () => {
        spaceChanged();
        await fixture.whenStable();
        return line();
      };

      // From the side of the second manager (300, 330) to the side of the box (500, 130).
      const first = line();
      expect(first).toMatch(/^M300 330H.*V130H500$/);
      // The dot and the arrow are drawn in the same numbers as the line, not by a marker.
      const dot = el.querySelector('.links .dot');
      expect([dot?.getAttribute('cx'), dot?.getAttribute('cy')]).toEqual(['300', '330']);
      const arrow = () => el.querySelector('.links .arrow')?.getAttribute('points');
      expect(arrow()).toBe('500,130 488,124 488,136');
      expect(el.querySelector('.links marker')).toBeNull();

      // A browser that reports the drawing unscaled, at another spot: the same line.
      reported = { scale: 1, left: 0, top: 200 };
      expect(await again()).toBe(first);

      // A box moved without the window changing (the space became wider): the line follows.
      place['chart-box-qa'] = [540, 100];
      expect(await again()).toMatch(/^M300 330H.*V130H540$/);
      expect(arrow()).toBe('540,130 528,124 528,136');
    } finally {
      measure.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('zooms with the wheel', async () => {
    setup(gateway);
    const { el, fixture } = await show(OrgChartPage);
    const page = fixture.componentInstance as unknown as { wheel(e: object): void };
    const turn = (deltaY: number) =>
      page.wheel({ deltaY, deltaMode: 0, clientX: 0, clientY: 0, preventDefault: () => undefined });

    const percent = () => parseInt(el.querySelector('.percent')?.textContent ?? '', 10);
    const start = percent();

    turn(-100);
    await fixture.whenStable();
    expect(percent()).toBe(Math.round(start * Math.exp(100 / 700)));
    // Many small steps of a touchpad add up.
    for (let i = 0; i < 20; i++) turn(5);
    await fixture.whenStable();
    expect(percent()).toBe(start);
  });

  describe('dragging', () => {
    const press = (page: object, target: Element | null | undefined) =>
      (page as { press(e: object): void }).press({
        target,
        pointerType: 'mouse',
        button: 0,
        clientX: 0,
        clientY: 0,
        preventDefault: () => undefined,
      });
    const mouse = (type: string, at: number) =>
      window.dispatchEvent(new MouseEvent(type, { clientX: at, clientY: at }));
    const under = (box: Element | null) => (document.elementFromPoint = () => box);

    it('offers the box somebody is dropped on as their manager, and saves nothing itself', async () => {
      setup(gateway);
      const { el, fixture } = await show(OrgChartPage);
      const open = vi
        .spyOn(TestBed.inject(MatDialog), 'open')
        .mockReturnValue({ afterClosed: () => of(undefined) } as never);
      const box = (id: string) => el.querySelector(`#chart-box-${id}`);

      // A click is not a drag.
      press(fixture.componentInstance, box('night')?.querySelector('.person'));
      mouse('pointerup', 0);
      expect(open).not.toHaveBeenCalled();

      press(fixture.componentInstance, box('night')?.querySelector('.person'));
      under(box('office'));
      mouse('pointermove', 80);
      await fixture.whenStable();
      expect(box('office')?.classList.contains('drop')).toBe(true);
      expect(box('night')?.classList.contains('dragged')).toBe(true);
      expect(el.querySelector('.ghost')?.textContent).toContain('Person night');
      mouse('pointerup', 80);
      await fixture.whenStable();

      expect(el.querySelector('.ghost')).toBeNull();
      expect(open).toHaveBeenCalledTimes(1);
      const data = open.mock.calls[0][1]?.data as PlaceDialogData;
      expect([data.member?.id, data.under]).toEqual(['night', 'office']);
    });

    it('never drops somebody on their own team, on their manager, or for a viewer', async () => {
      setup(gateway);
      let shown = await show(OrgChartPage);
      const open = vi.spyOn(TestBed.inject(MatDialog), 'open');
      for (const target of ['hand', 'manager']) {
        press(
          shown.fixture.componentInstance,
          shown.el.querySelector('#chart-box-engineer .person'),
        );
        under(shown.el.querySelector(`#chart-box-${target}`));
        mouse('pointermove', 80);
        await shown.fixture.whenStable();
        expect(shown.el.querySelector('.box.drop')).toBeNull();
        mouse('pointerup', 80);
      }
      expect(open).not.toHaveBeenCalled();

      TestBed.resetTestingModule();
      setup(gateway, { can: ['org-chart.chart.view'] });
      shown = await show(OrgChartPage);
      press(shown.fixture.componentInstance, shown.el.querySelector('#chart-box-night .person'));
      mouse('pointermove', 80);
      await shown.fixture.whenStable();
      expect(shown.el.querySelector('.ghost')).toBeNull();
      mouse('pointerup', 80);
    });

    it('takes everybody ticked along from Not placed yet', async () => {
      const second = {
        ...chart.waiting[0],
        person: { ...newcomer, id: 'e-new2', full_name: 'Person new2' },
      };
      setup({ ...gateway, chart: () => of({ ...chart, waiting: [...chart.waiting, second] }) });
      const { el, fixture } = await show(OrgChartPage);
      const open = vi
        .spyOn(TestBed.inject(MatDialog), 'open')
        .mockReturnValue({ afterClosed: () => of(undefined) } as never);
      const page = fixture.componentInstance as unknown as {
        toggle(id: string): void;
        grabWaiting(e: object, w: WaitingPerson): void;
        waiting(): readonly WaitingPerson[];
      };
      page.toggle('e-new');
      page.toggle('e-new2');

      page.grabWaiting(
        { pointerType: 'mouse', button: 0, clientX: 0, clientY: 0 },
        page.waiting()[0],
      );
      under(el.querySelector('#chart-box-foreman'));
      mouse('pointermove', 80);
      await fixture.whenStable();
      expect(el.querySelector('.ghost')?.textContent).toContain('2 people');
      mouse('pointerup', 80);

      const data = open.mock.calls[0][1]?.data as PlaceDialogData;
      expect([data.people.map((p) => p.id), data.under]).toEqual([['e-new', 'e-new2'], 'foreman']);
    });
  });
});

describe('PlaceDialog', () => {
  const data = (over: Partial<PlaceDialogData> = {}): PlaceDialogData => ({
    chart,
    people: [newcomer],
    member: null,
    canEdit: true,
    ...over,
  });
  interface Inside {
    setManager(id: string): void;
    managers: readonly ChartMember[];
    beside(): readonly ChartMember[];
    manager(): string | null;
    tower(): string;
    section(): string;
    leadsWith: WritableSignal<string>;
    coordinatesWith: WritableSignal<string>;
    position: WritableSignal<string>;
    postName: WritableSignal<string>;
    count: WritableSignal<number>;
    holder: WritableSignal<string>;
    saving: WritableSignal<boolean>;
    candidates(): readonly ChartPerson[];
  }

  it('gives a new person the tower of their manager', async () => {
    const place = vi.fn(() => of(undefined));
    const { close } = setup({ place }, { data: data() });
    const { fixture, button } = await show(PlaceDialog);
    expect(button('Save')?.disabled).toBe(true);

    (fixture.componentInstance as unknown as Inside).setManager('foreman');
    await fixture.whenStable();
    button('Save')?.click();

    expect(place).toHaveBeenCalledWith({
      project: 'p1',
      people: ['e-new'],
      reports_to: 'foreman',
      leads_with: null,
      coordinates_with: null,
      package: null,
      tower: 't1',
      section: null,
      shift: 'day',
      with_team: false,
    });
    expect(close).toHaveBeenCalledWith('saved');
  });

  it('puts a box in the package of its tower, or in a package chosen without a tower', async () => {
    const place = vi.fn(() => of(undefined));
    setup({ place }, { data: data({ chart: packed }) });
    const { fixture, el, button } = await show(PlaceDialog);
    const inside = fixture.componentInstance as unknown as Inside & {
      pack: WritableSignal<string>;
      setTower(id: string): void;
    };
    const sent = () =>
      (place.mock.lastCall as unknown as [{ package: unknown; tower: unknown }])[0];

    // Under the foreman of tower 1: his tower, and so the package of that tower.
    inside.setManager('foreman');
    await fixture.whenStable();
    expect([inside.tower(), inside.pack()]).toEqual(['t1', 'k1']);
    expect(el.textContent).toContain('The package of the tower chosen below.');
    button('Save')?.click();
    expect(sent()).toMatchObject({ package: 'k1', tower: 't1' });

    // Out of the tower, the package can be chosen. An unused package is not offered.
    inside.saving.set(false);
    inside.setTower('');
    inside.pack.set('k2');
    await fixture.whenStable();
    expect(el.textContent).toContain('Choose it here for a post without a tower.');
    button('Save')?.click();
    expect(sent()).toMatchObject({ package: 'k2', tower: null });
    expect(
      (
        fixture.componentInstance as unknown as { packages: readonly { id: string }[] }
      ).packages.map((p) => p.id),
    ).toEqual(['k1', 'k2']);
  });

  it('shows no Package field on a chart without packages', async () => {
    setup({}, { data: data() });
    const { el } = await show(PlaceDialog);

    expect([...el.querySelectorAll('mat-label')].map((l) => l.textContent)).not.toContain(
      'Package',
    );
  });

  it('never offers the own team as manager, and shows what the server says', async () => {
    const error = new HttpErrorResponse({
      status: 422,
      error: { errors: { reports_to: ['Choose somebody else.'] } },
    });
    const m = member('engineer', 'manager', { tower: 't1' });
    setup(
      { place: () => throwError(() => error) },
      { data: data({ people: [m.person], member: m }) },
    );
    const { fixture, el, button } = await show(PlaceDialog);
    const offered = (fixture.componentInstance as unknown as Inside).managers.map((x) => x.id);
    expect(offered).toEqual(['manager', 'night', 'office']);
    expect(el.textContent).toContain('Also for everybody under them (2)');

    button('Save')?.click();
    await fixture.whenStable();
    expect(el.querySelector('[role=alert]')?.textContent).toContain('Choose somebody else.');
  });

  it('only shows the place to those who may not change it', async () => {
    const m = member('foreman', 'engineer', { tower: 't1', coordinates_with: 'office' });
    setup({}, { data: data({ people: [m.person], member: m, canEdit: false }), can: [] });
    const { el, button } = await show(PlaceDialog);

    expect(el.textContent).toContain('Person engineer');
    expect(el.textContent).toContain('Also coordinates with');
    expect(el.textContent).toContain('Person office');
    expect(el.textContent).not.toContain('Leads together with');
    expect(button('Save')).toBeUndefined();
    expect(button('Empty the post')).toBeUndefined();
    expect(button('Remove the post')).toBeUndefined();
    expect(el.textContent).not.toContain('Open profile');
  });

  it('offers those under the same manager to lead together with, and sends both lines', async () => {
    const place = vi.fn(() => of(undefined));
    setup({ place }, { data: data() });
    const { fixture, button } = await show(PlaceDialog);
    const inside = fixture.componentInstance as unknown as Inside;

    inside.setManager('manager');
    expect(inside.beside().map((m) => m.id)).toEqual(['engineer', 'night', 'office']);
    inside.leadsWith.set('office');
    inside.coordinatesWith.set('hand');
    // Under somebody else nobody of the old manager's team stands beside them.
    inside.setManager('engineer');
    expect(inside.leadsWith()).toBe('');
    inside.setManager('top');
    expect(inside.beside().map((m) => m.id)).toEqual(['manager']);
    inside.leadsWith.set('manager');
    await fixture.whenStable();
    button('Save')?.click();

    expect(place).toHaveBeenCalledWith(
      expect.objectContaining({
        reports_to: null,
        leads_with: 'manager',
        coordinates_with: 'hand',
      }),
    );
  });

  it('starts with the box somebody was dropped on as the manager', async () => {
    // New on the chart: the tower of the manager, as when the user chooses one.
    setup({}, { data: data({ under: 'foreman' }) });
    let inside = (await show(PlaceDialog)).fixture.componentInstance as unknown as Inside;
    expect([inside.manager(), inside.tower()]).toEqual(['foreman', 't1']);

    // With a place already: the section of the new manager; the tower stays, as that one has none.
    TestBed.resetTestingModule();
    const m = member('foreman', 'engineer', { tower: 't1' });
    setup({}, { data: data({ people: [m.person], member: m, under: 'office' }) });
    inside = (await show(PlaceDialog)).fixture.componentInstance as unknown as Inside;
    expect([inside.manager(), inside.tower(), inside.section()]).toEqual(['office', 't1', 's1']);

    // Their own team is never the manager, however the popup was opened.
    TestBed.resetTestingModule();
    setup({}, { data: data({ people: [m.person], member: m, under: 'hand' }) });
    inside = (await show(PlaceDialog)).fixture.componentInstance as unknown as Inside;
    expect(inside.manager()).toBe('engineer');
  });

  it('adds posts of a position, several at once, and gives one to somebody', async () => {
    const savePost = vi.fn(() => of(undefined));
    const place = vi.fn(() => of(undefined));
    const positions = () =>
      of([
        { id: 'pos-e', title: 'Site Engineer' },
        { id: 'pos-f', title: 'Foreman' },
      ]);
    const empty = { id: null, post: null, post_name: null, position: null, was: null };
    const added = setup({ savePost, positions }, { data: data({ people: [], post: empty }) });
    let dialog = await show(PlaceDialog);
    let inside = dialog.fixture.componentInstance as unknown as Inside;
    expect(dialog.el.textContent).toContain('Add posts');
    expect(dialog.el.textContent).toContain('How many posts');
    expect(dialog.el.textContent).not.toContain('Give the post to');
    expect(dialog.button('Remove the post')).toBeUndefined();

    inside.setManager('engineer');
    await dialog.fixture.whenStable();
    expect(dialog.button('Save')?.disabled).toBe(true); // no position and no name yet
    inside.position.set('pos-e');
    inside.count.set(51);
    await dialog.fixture.whenStable();
    expect(dialog.button('Save')?.disabled).toBe(true); // too many at once
    inside.count.set(3);
    await dialog.fixture.whenStable();
    dialog.button('Save')?.click();
    expect(savePost).toHaveBeenCalledWith(
      null,
      expect.objectContaining({
        position: 'pos-e',
        title: null,
        count: 3,
        reports_to: 'engineer',
        tower: 't1',
      }),
    );
    expect(added.close).toHaveBeenCalledWith('saved');

    // A post on the chart: somebody from Not placed yet takes it, those of its position first.
    TestBed.resetTestingModule();
    const post = vacantPost('vp', 'engineer', {
      tower: 't1',
      position: { id: 'pos-f', title: 'Foreman' },
      was: 'Person old',
    });
    const other = { ...newcomer, id: 'e-aaa', full_name: 'Aaa', position: { title: 'Mason' } };
    const waiting = [{ ...chart.waiting[0], person: other }, ...chart.waiting];
    const taken = setup(
      { savePost, place, positions },
      {
        can: ['org-chart.chart.edit'],
        data: data({
          people: [],
          member: post,
          chart: { ...chart, members: [...chart.members, post], waiting },
        }),
      },
    );
    dialog = await show(PlaceDialog);
    inside = dialog.fixture.componentInstance as unknown as Inside;
    expect(dialog.el.textContent).toContain('Give the post to');
    expect(dialog.el.textContent).toContain('Person old was in this post');
    expect(dialog.button('Choose a person')).toBeUndefined();
    expect(dialog.el.textContent).not.toContain('How many posts');
    expect(inside.candidates().map((p) => p.id)).toEqual(['e-new', 'e-aaa']);
    expect(dialog.button('Remove the post')).toBeDefined();
    expect(dialog.button('Empty the post')).toBeUndefined();

    // Its own name can be changed; nothing is counted for a post that is there already.
    inside.postName.set(' Foreman Tower 1 ');
    await dialog.fixture.whenStable();
    dialog.button('Save')?.click();
    expect(savePost).toHaveBeenLastCalledWith(
      'vp',
      expect.not.objectContaining({ count: expect.anything() }),
    );
    expect(savePost).toHaveBeenLastCalledWith(
      'vp',
      expect.objectContaining({ position: 'pos-f', title: 'Foreman Tower 1' }),
    );

    inside.saving.set(false); // the popup of the test stays open after a save
    inside.holder.set('e-new');
    await dialog.fixture.whenStable();
    dialog.button('Save')?.click();
    expect(place).toHaveBeenCalledWith(
      expect.objectContaining({ people: ['e-new'], post: 'vp', reports_to: 'engineer' }),
    );
    expect(taken.close).toHaveBeenCalledWith('filled');
  });

  it('gives a vacant post to somebody chosen from the whole company', async () => {
    const place = vi.fn(() => of(undefined));
    const post = vacantPost('vp', 'engineer', { position: { id: 'pos-f', title: 'Foreman' } });
    const elsewhere: Candidate = {
      ...newcomer,
      id: 'e-far',
      full_name: 'Person far',
      project: { code: 'P902', name: 'Villas' },
      group: 'placed',
      holds: [{ project: 'P902', post: 'Foreman', package: null }],
    };
    const done = setup(
      { place, positions: () => of([]) },
      { data: data({ people: [], member: post, chart: { ...chart, members: [post] } }) },
    );
    const { el, button, fixture } = await show(PlaceDialog);
    const open = vi
      .spyOn(fixture.debugElement.injector.get(MatDialog), 'open')
      .mockReturnValue({ afterClosed: () => of(elsewhere) } as never);

    // No list of Not placed yet here: the user chooses from everybody.
    expect(el.querySelector('mat-select[aria-label="Give the post to"]')).toBeNull();
    expect(el.textContent).toContain('Nobody yet (the post stays vacant)');

    button('Choose a person')?.click();
    await fixture.whenStable();
    expect(open.mock.lastCall?.[0]).toBe(CandidatesDialog);
    expect((open.mock.lastCall?.[1] as { data: CandidatesDialogData }).data).toEqual({
      project,
      post: 'vp',
      label: 'Foreman',
      position: 'Foreman',
    });
    expect(el.textContent).toContain('Person far');
    expect(el.textContent).toContain(
      'Holds the post Foreman on the chart of P902, and stays in it.',
    );
    expect(el.textContent).toContain(
      'Their project stays P902 until the transfer is made in the ERP',
    );

    button('Save')?.click();
    expect(place).toHaveBeenCalledWith(expect.objectContaining({ people: ['e-far'], post: 'vp' }));
    expect(done.close).toHaveBeenCalledWith('filled');
  });

  it('empties a post and leaves it on the chart, or removes the post', async () => {
    const vacate = vi.fn(() => of(undefined));
    const remove = vi.fn(() => of(undefined));
    const m = member('foreman', 'engineer', { position: { id: 'pos-s', title: 'Supervisor' } });
    const done = setup({ vacate, remove }, { data: data({ people: [m.person], member: m }) });
    const { el, button, fixture } = await show(PlaceDialog);
    // The popup has a MatDialog of its own, because it imports the module.
    const open = vi
      .spyOn(fixture.debugElement.injector.get(MatDialog), 'open')
      .mockReturnValue({ afterClosed: () => of(true) } as never);
    const asked = () => (open.mock.lastCall?.[1] as { data: { message: string } }).data.message;

    // The post is of another position than the person in it.
    expect(el.textContent).toContain('Holds the post Supervisor.');

    button('Empty the post')?.click();
    expect(asked()).toContain('The post stays on the chart as a vacant post');
    expect(asked()).toContain('the 1 under it stay where they are');
    expect(vacate).toHaveBeenCalledWith('foreman');
    expect(done.close).toHaveBeenLastCalledWith('emptied');

    button('Remove the post')?.click();
    expect(asked()).toContain('The 1 under them wait in Not placed yet');
    expect(remove).toHaveBeenCalledWith('foreman');
    expect(done.close).toHaveBeenLastCalledWith('removed');
  });
});

describe('PostsDialog', () => {
  const fitter = { id: 'pos-f', title: 'Fitter' };
  const members = [
    ...chart.members,
    vacantPost('v1', 'engineer', { position: fitter, tower: 't1' }),
    vacantPost('v2', 'manager', { position: fitter }),
  ];
  const data = (over: Partial<PostsDialogData> = {}): PostsDialogData => ({
    chart: { ...chart, members },
    package: null,
    tower: null,
    canEdit: true,
    ...over,
  });
  const cells = (el: HTMLElement) =>
    [...el.querySelectorAll('tbody tr')].map((tr) =>
      [...tr.querySelectorAll('td')].map((td) => td.textContent?.trim()),
    );

  it('lists the posts by position, with those who wait and what is still to find', async () => {
    setup({}, { data: data() });
    const { el } = await show(PostsDialog);

    expect(el.querySelector('.sum')?.textContent?.replace(/\s+/g, ' ')).toContain(
      '8 posts on the chart: 6 filled, 2 vacant.',
    );
    expect(cells(el)).toEqual([
      ['Fitter', '2', '0', '2', '0', '2'],
      ['Foreman', '6', '6', '0', '1', '0'],
    ]);
  });

  it('starts with the tower of the page, and tells a viewer nothing about who waits', async () => {
    setup({}, { data: data({ tower: 't1', canEdit: false }) });
    const { el } = await show(PostsDialog);

    expect(cells(el)).toEqual([
      ['Fitter', '1', '0', '1'],
      ['Foreman', '3', '3', '0'],
    ]);
    expect(el.textContent).not.toContain('To find');
  });
});

describe('ChartImportDialog', () => {
  it('checks the file before it saves it', async () => {
    URL.createObjectURL = () => 'blob:test';
    URL.revokeObjectURL = () => undefined;
    const result = {
      saved: false,
      new: 2,
      changed: 0,
      same: 0,
      empty: 1,
      problems: [{ row: 4, message: 'There is no employee 9.' }],
      problem_count: 1,
    };
    const send = vi.fn(() => of(result));
    const { close } = setup({ import: send }, { data: project });
    const { fixture, el, button } = await show(ChartImportDialog);
    const file = new File(['x'], 'chart.xlsx');
    (fixture.componentInstance as unknown as { setFile(f: File): void }).setFile(file);
    await fixture.whenStable();

    button('Check file')?.click();
    await fixture.whenStable();
    expect(send).toHaveBeenLastCalledWith('p1', file, false);
    expect(el.textContent).toContain('Row 4: There is no employee 9.');
    expect(close).not.toHaveBeenCalled();

    button('Save chart')?.click();
    expect(send).toHaveBeenLastCalledWith('p1', file, true);
    expect(close).toHaveBeenCalled();
  });
});

describe('TowersPage', () => {
  const lists = {
    packages: [
      { id: 'k1', name: 'Package T1', sort_order: 1, is_active: true, towers: 1, people: 3 },
    ],
    towers: [
      { ...chart.towers[0], package: 'k1', people: 3 },
      { ...chart.towers[1], people: 0 },
    ],
    sections: [{ ...chart.sections[0], people: 1 }],
  };

  it('lists the packages, towers and departments of the project, and nothing of the designations', async () => {
    setup({ setup: () => of(lists) }, { can: ['org-chart.towers.view'] });
    const { el, button } = await show(TowersPage);

    expect(el.querySelector('app-page-header')?.textContent).toContain('Project setup');
    // The page says what a package and a department are.
    expect(el.textContent).toContain('A package is a part of the project that one team builds');
    expect(el.textContent).toContain('A department is a group of people of this project');
    expect(el.textContent).toContain('It is not a designation');
    expect(el.textContent).not.toMatch(/section/i);
    const rows = [...el.querySelectorAll('tbody tr')].map((r) =>
      [...r.querySelectorAll('td')].slice(0, 2).map((c) => c.textContent?.trim()),
    );
    // The package with its towers, then each tower with its package.
    expect(rows.slice(0, 3)).toEqual([
      ['Package T1', 'Tower 1'],
      ['Tower 1', 'Package T1'],
      ['Tower 2', 'No package'],
    ]);
    expect(el.textContent).toContain('Engineering');
    expect(el.textContent).toContain('Above the towers');
    expect(el.textContent).not.toContain('Normally works under');
    expect(button('Add tower')).toBeUndefined();
    // Work areas need their own permission.
    expect(el.querySelector('app-work-areas-card')).toBeNull();
  });

  it('shows no Package column for a project without packages', async () => {
    setup({ setup: () => of({ ...lists, packages: [] }) }, { can: ['org-chart.towers.view'] });
    const { el } = await show(TowersPage);

    expect(el.textContent).toContain(
      'No packages. A project that is built as one piece needs none.',
    );
    expect([...el.querySelectorAll('th')].map((h) => h.textContent?.trim())).not.toContain(
      'Package',
    );
  });

  it('offers Add package, Add tower and Add department to somebody who may add them', async () => {
    setup({ setup: () => of(lists) });
    const { button } = await show(TowersPage);

    expect(button('Add package')).toBeDefined();
    expect(button('Add tower')).toBeDefined();
    expect(button('Add department')).toBeDefined();
  });

  it('lists the work areas of the project too, for somebody who may see them', async () => {
    const area = (id: string, name: string, over: object = {}) => ({
      id,
      project,
      name,
      package: null,
      tower: null,
      is_active: true,
      ...over,
    });
    const zones = [
      area('z1', 'Level 5', {
        package: { id: 'k1', name: 'Package T1' },
        tower: { id: 't1', name: 'Tower 1' },
      }),
      area('z2', 'Yard'),
      area('z3', 'Elsewhere', { project: { ...project, id: 'p2' } }),
    ];
    setup(
      { setup: () => of(lists) },
      {
        can: ['org-chart.towers.view', 'manpower.zones.view', 'manpower.zones.add'],
        manpower: { zones: () => of(zones) },
      },
    );
    const { el, button } = await show(TowersPage);

    const card = el.querySelector('app-work-areas-card');
    expect(card?.textContent).toContain('A work area is a place on site');
    expect(
      [...(card?.querySelectorAll('tbody tr') ?? [])].map((r) =>
        [...r.querySelectorAll('td')].slice(0, 3).map((c) => c.textContent?.trim()),
      ),
    ).toEqual([
      ['Level 5', 'Package T1', 'Tower 1'],
      ['Yard', '—', '—'],
    ]);
    expect(button('Add work area')).toBeDefined();
    expect(card?.querySelector('button[aria-label="Edit Level 5"]')).toBeNull();
  });
});

describe('ChartPartDialog', () => {
  const k1 = { id: 'k1', name: 'Package T1', sort_order: 1, is_active: true };
  const k2 = { id: 'k2', name: 'GF to B5', sort_order: 2, is_active: true };
  const towers = [
    { ...chart.towers[0], package: 'k1' },
    { ...chart.towers[1], package: null },
  ];
  const data = (over: Partial<ChartPartDialogData>): ChartPartDialogData => ({
    kind: 'packages',
    project: 'p1',
    part: null,
    packages: [k1, k2],
    towers,
    ...over,
  });
  interface Inside {
    form: { patchValue(value: object): void };
    towerLabel(tower: (typeof towers)[number]): string;
  }

  it('saves a package with the towers that are ticked', async () => {
    const savePart = vi.fn(() => of(undefined));
    const { close } = setup({ savePart }, { data: data({ part: k2 }) });
    const { fixture, el, button } = await show(ChartPartDialog);
    const inside = fixture.componentInstance as unknown as Inside;

    expect(el.textContent).toContain('A package is a part of the project that one team builds');
    // A tower of another package says so: ticking it here takes it out of that one.
    expect(inside.towerLabel(towers[0])).toBe('Tower 1 (now in Package T1)');
    expect(inside.towerLabel(towers[1])).toBe('Tower 2');

    inside.form.patchValue({ towers: ['t1', 't2'] });
    button('Save')?.click();
    expect(savePart).toHaveBeenCalledWith('packages', 'k2', {
      name: 'GF to B5',
      sort_order: 2,
      is_active: true,
      towers: ['t1', 't2'],
    });
    expect(close).toHaveBeenCalledWith('GF to B5');
  });

  it('lets a tower choose its package', async () => {
    const savePart = vi.fn(() => of(undefined));
    setup({ savePart }, { data: data({ kind: 'towers', part: towers[0] }) });
    const { fixture, button } = await show(ChartPartDialog);

    (fixture.componentInstance as unknown as Inside).form.patchValue({ package: '' });
    button('Save')?.click();
    expect(savePart).toHaveBeenCalledWith('towers', 't1', {
      name: 'Tower 1',
      sort_order: 1,
      is_active: true,
      package: null,
    });
  });
});

describe('StandardStructurePage', () => {
  const designation = (
    id: string,
    title: string,
    over: Partial<Designation> = {},
  ): Designation => ({
    id,
    title,
    show_on_chart: null,
    works_under: null,
    works_under_source: null,
    people: 9,
    shown: 0,
    ...over,
  });
  const designations = vi.fn(() => of([designation('d1', 'Mason')]));

  it('shows the rule of every designation', async () => {
    setup({ designations });
    const { el } = await show(StandardStructurePage);

    expect(el.querySelector('app-page-header')?.textContent).toContain('Standard structure');
    expect(el.textContent).toContain('Mason');
    expect(el.textContent).toContain('Automatic');
    expect(el.textContent).toContain('Not chosen');
  });

  it('keeps the standard structure: a draft to fill in, check and change', async () => {
    const engineer = designation('d2', 'Site Engineer', { works_under_source: 'manual' });
    const list = [
      designation('d3', 'Foreman', {
        works_under: { id: 'd2', title: 'Site Engineer' },
        works_under_source: 'draft',
      }),
      engineer,
      designation('d1', 'Mason'),
    ];
    const draftStructure = vi.fn(() => of(1));
    const worksUnder = vi.fn(() => of(undefined));
    setup({ designations: () => of(list), draftStructure, worksUnder });
    const { el, button, fixture } = await show(StandardStructurePage);
    const rows = () => [...el.querySelectorAll('tbody tr')];
    const labelled = (label: string) =>
      el.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

    expect(rows()[0].textContent).toContain('Site Engineer');
    expect(rows()[0].textContent).toContain('Draft');
    expect(rows()[1].textContent).toContain('Nobody (top of the chart)');
    expect(el.textContent).toContain('1 line is a draft');

    // The tick says the draft is right: the same designation is saved as chosen.
    labelled('The draft of Foreman is right')?.click();
    expect(worksUnder).toHaveBeenCalledWith('d3', 'd2');
    expect(labelled('The draft of Site Engineer is right')).toBeNull();

    // The pencil opens the popup with every other designation to choose from.
    const open = vi
      .spyOn(fixture.debugElement.injector.get(MatDialog), 'open')
      .mockReturnValue({ afterClosed: () => of(true) } as never);
    labelled('Change what Mason works under')?.click();
    const data = (open.mock.lastCall?.[1] as { data: WorksUnderDialogData }).data;
    expect(data.designation.title).toBe('Mason');
    expect(data.options.map((o) => o.title)).toEqual(['Foreman', 'Mason', 'Site Engineer']);

    button('Fill in a draft')?.click();
    await fixture.whenStable();
    expect(draftStructure).toHaveBeenCalled();
    // Only the drafts are left on the screen, to be checked one by one.
    expect(rows().length).toBe(1);
  });

  it('hides the structure buttons from somebody who may only look', async () => {
    setup({ designations }, { can: ['org-chart.designations.view'] });
    const { el, button } = await show(StandardStructurePage);

    expect(el.textContent).toContain('Normally works under');
    expect(button('Fill in a draft')).toBeUndefined();
    expect(el.querySelector('button[aria-label="Change what Mason works under"]')).toBeNull();
  });
});

describe('CandidatesDialog', () => {
  const data: CandidatesDialogData = { project, post: 'vp', label: 'Foreman', position: 'Foreman' };
  const person = (
    id: string,
    group: Candidate['group'],
    over: Partial<Candidate> = {},
  ): Candidate => ({
    ...newcomer,
    id,
    employee_no: id,
    full_name: `Person ${id}`,
    has_photo: false,
    group,
    holds: [],
    ...over,
  });
  const far = { code: 'P902', name: 'Villas' };
  const people = [
    person('here', 'here', { has_photo: true }),
    person('free', 'free', { project: far }),
    person('busy', 'placed', {
      project: far,
      holds: [{ project: 'P902', post: 'Foreman', package: 'Package T1' }],
    }),
  ];
  /** The search waits a moment before it asks. */
  const settled = async (fixture: { whenStable(): Promise<unknown> }) => {
    await new Promise((done) => setTimeout(done, 350));
    await fixture.whenStable();
  };

  it('lists the people with their project and their post now, and asks again for a search', async () => {
    const candidates = vi.fn(() => of({ people, total: 57 }));
    const photos = vi.fn(() => of({ here: 'data:image/png;base64,AA==' }));
    setup({ candidates, photos }, { data });
    const { el, fixture } = await show(CandidatesDialog);
    await settled(fixture);

    expect(candidates).toHaveBeenCalledWith('p1', 'vp', '', false);
    expect(photos).toHaveBeenCalledWith('p1', ['here']); // only those who have a photo
    const rows = [...el.querySelectorAll('tbody tr')].map((r) => r.textContent ?? '');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain('Waits for a post here');
    expect(rows[1]).toContain('P902');
    expect(rows[1]).toContain('Not on any chart');
    // The post they hold now, with its package.
    expect(rows[2]).toContain('P902 · Package T1 · Foreman');
    expect(el.textContent).toContain('The first 3 of 57.');
    expect(el.querySelector('button[aria-label="Choose Person free"]')).not.toBeNull();

    const inside = fixture.componentInstance as unknown as {
      search: WritableSignal<string>;
      others: WritableSignal<boolean>;
    };
    inside.search.set('  ali ');
    inside.others.set(true);
    await settled(fixture);
    expect(candidates).toHaveBeenLastCalledWith('p1', 'vp', 'ali', true);
  });

  it('says so when nobody fits, or when the list cannot be read', async () => {
    setup({ candidates: () => of({ people: [], total: 0 }) }, { data });
    let dialog = await show(CandidatesDialog);
    await settled(dialog.fixture);
    expect(dialog.el.textContent).toContain('Nobody in the company has this position');

    TestBed.resetTestingModule();
    const refused = new HttpErrorResponse({
      status: 422,
      error: { errors: { post: ['This vacant post is not here any more. Open the chart again.'] } },
    });
    setup({ candidates: () => throwError(() => refused) }, { data });
    dialog = await show(CandidatesDialog);
    await settled(dialog.fixture);
    expect(dialog.el.textContent).toContain('This vacant post is not here any more.');
    expect(dialog.el.querySelector('table')).toBeNull();
  });
});
describe('WorksUnderDialog', () => {
  const mason: Designation = {
    id: 'd1',
    title: 'Mason',
    show_on_chart: null,
    works_under: { id: 'd3', title: 'Foreman' },
    works_under_source: 'draft',
    people: 9,
    shown: 0,
  };
  const data: WorksUnderDialogData = {
    designation: mason,
    options: [
      { id: 'd3', title: 'Foreman' },
      { id: 'd1', title: 'Mason' },
    ],
  };

  it('saves the designation chosen, and never offers the designation itself', async () => {
    const worksUnder = vi.fn(() => of(undefined));
    const { close } = setup({ worksUnder }, { data });
    const { el, button, fixture } = await show(WorksUnderDialog);
    const inside = fixture.componentInstance as unknown as {
      options: readonly { id: string }[];
      form: { setValue(value: { under: string | null }): void };
    };

    expect(el.textContent).toContain('Mason');
    expect(inside.options.map((o) => o.id)).toEqual(['d3']);

    inside.form.setValue({ under: null }); // Nobody (top of the chart)
    button('Save')?.click();
    expect(worksUnder).toHaveBeenCalledWith('d1', null);
    expect(close).toHaveBeenCalledWith(true);
  });

  it('shows why the server refused', async () => {
    const refused = new HttpErrorResponse({
      status: 422,
      error: { errors: { works_under: ['Mason is below Foreman in the structure already.'] } },
    });
    const { close } = setup({ worksUnder: () => throwError(() => refused) }, { data });
    const { el, button, fixture } = await show(WorksUnderDialog);

    button('Save')?.click();
    await fixture.whenStable();
    expect(el.textContent).toContain('Mason is below Foreman in the structure already.');
    expect(close).not.toHaveBeenCalled();
  });
});

describe('the staff requirement', () => {
  const row = (id: string, over: Partial<RequirementRow> = {}): RequirementRow => ({
    id,
    title: id,
    level: 0,
    under: null,
    in_structure: true,
    people: 10,
    free: 4,
    posts: 0,
    filled: 0,
    vacant: 0,
    ...over,
  });
  const manager = row('Project Manager', { posts: 1, filled: 1 });
  const engineer = row('Site Engineer', {
    level: 1,
    under: 'Project Manager',
    posts: 3,
    filled: 2,
    vacant: 1,
  });
  const foreman = row('Foreman', { level: 2, under: 'Site Engineer' });
  const keeper = row('Store Keeper', { in_structure: false });
  const all = [manager, engineer, foreman, keeper];

  it('saves only the numbers that changed, and counts what a save does', () => {
    const typed = { 'Site Engineer': 2, Foreman: 8, 'Project Manager': 1, 'Store Keeper': null };

    expect(changesOf(all, typed)).toEqual([
      { position: 'Site Engineer', count: 2 },
      { position: 'Foreman', count: 8 },
    ]);
    expect(sumOf(all, typed)).toEqual({ needed: 11, add: 8, takeOff: 1 });
    expect(sumOf(all, {})).toEqual({ needed: 4, add: 0, takeOff: 0 });
  });

  it('says why a number cannot be saved', () => {
    expect(problemOf(foreman, {}, 200)).toBeNull();
    expect(problemOf(foreman, { Foreman: 200 }, 200)).toBeNull();
    expect(problemOf(foreman, { Foreman: 201 }, 200)).toBe('200 at most.');
    expect(problemOf(foreman, { Foreman: null }, 200)).toBe('Type a whole number.');
    expect(problemOf(foreman, { Foreman: 1.5 }, 200)).toBe('Type a whole number.');
    expect(problemOf(foreman, { Foreman: -1 }, 200)).toBe('Type a whole number.');
    // A post with a person in it is never taken off.
    expect(problemOf(engineer, { 'Site Engineer': 1 }, 200)).toBe('2 are filled.');
    expect(problemOf(engineer, { 'Site Engineer': 2 }, 200)).toBeNull();
    expect(problemOf(manager, { 'Project Manager': 0 }, 200)).toBe('1 is filled.');
  });

  describe('StaffRequirementPage', () => {
    const requirement = (can_edit = true) =>
      of({ rows: all, packages: [], outside: 4, can_edit, most: 200 });
    const type = (el: HTMLElement, title: string, value: string) => {
      const input = el.querySelector<HTMLInputElement>(`input[aria-label="Needed: ${title}"]`);
      if (!input) throw new Error(`no box for ${title}`);
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };

    it('lists the designations in the order of the structure, with the posts the chart has', async () => {
      setup({ requirement });
      const { el, button } = await show(StaffRequirementPage);
      const rows = [...el.querySelectorAll('tbody tr')].map((tr) => tr.textContent ?? '');

      expect(rows.length).toBe(4);
      expect(rows[1]).toContain('Site Engineer');
      expect(rows[1]).toContain('Project Manager'); // works under
      expect(rows[0]).toContain('Top of the chart');
      expect(rows[3]).toContain('Not chosen');
      expect(
        el.querySelector<HTMLInputElement>('input[aria-label="Needed: Site Engineer"]')?.value,
      ).toBe('3');
      expect(el.textContent).toContain('4 posts needed in all.');
      expect(button('Save and make the chart')?.disabled).toBe(true);
      // The two columns of people say what they count, and that it is not who is free.
      const heads = [...el.querySelectorAll('thead th')].map((th) => th.textContent?.trim());
      expect(heads).toEqual([
        'Designation',
        'Works under',
        'People in the company',
        'Not on any chart',
        'Needed',
        'Filled',
        'Vacant',
      ]);
      expect(el.querySelector('.legend')?.textContent).toContain('does not say who is free');
    });

    it('makes the chart from the numbers typed, and opens it', async () => {
      const saveRequirement = vi.fn(() => of({ added: 9, removed: 0 }));
      setup({ requirement, saveRequirement });
      const { el, button, fixture } = await show(StaffRequirementPage);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

      type(el, 'Foreman', '8');
      type(el, 'Store Keeper', '1');
      await fixture.whenStable();
      expect(el.textContent).toContain('13 posts needed in all.');
      expect(el.textContent).toContain('9 to add.');

      button('Save and make the chart')?.click();
      expect(saveRequirement).toHaveBeenCalledWith(
        'p1',
        [
          { position: 'Foreman', count: 8 },
          { position: 'Store Keeper', count: 1 },
        ],
        null,
      );
      expect(navigate).toHaveBeenCalledWith('/org-chart');
    });

    it('does not save a number below the filled posts, and asks before it takes posts off', async () => {
      const saveRequirement = vi.fn(() => of({ added: 0, removed: 1 }));
      const again = vi.fn(requirement);
      setup({ requirement: again, saveRequirement });
      const { el, button, fixture } = await show(StaffRequirementPage);
      const open = vi
        .spyOn(TestBed.inject(MatDialog), 'open')
        .mockReturnValue({ afterClosed: () => of(true) } as never);

      type(el, 'Site Engineer', '1');
      await fixture.whenStable();
      expect(el.textContent).toContain('2 are filled.');
      expect(button('Save and make the chart')?.disabled).toBe(true);

      type(el, 'Site Engineer', '2');
      await fixture.whenStable();
      expect(el.textContent).toContain('1 to take off.');
      button('Save and make the chart')?.click();
      expect((open.mock.lastCall?.[1] as { data: { title: string } }).data.title).toBe(
        'Take 1 vacant post off the chart?',
      );
      expect(saveRequirement).toHaveBeenCalledWith(
        'p1',
        [{ position: 'Site Engineer', count: 2 }],
        null,
      );
      // Nothing was added: the page stays and reads the numbers again.
      expect(again).toHaveBeenCalledTimes(2);
    });

    it('has the numbers per package when the project is divided into packages', async () => {
      const packages = [
        { id: 'k1', name: 'Package T1', posts: 3 },
        { id: 'k2', name: 'Towers 2 and 3', posts: 0 },
      ];
      const read = vi.fn((_project: string, pack: string | null = null) =>
        of({
          rows: pack === 'k2' ? all.map((r) => ({ ...r, posts: 0, filled: 0, vacant: 0 })) : all,
          packages,
          outside: 1,
          can_edit: true,
          most: 200,
        }),
      );
      const saveRequirement = vi.fn(() => of({ added: 2, removed: 0 }));
      setup({ requirement: read, saveRequirement });
      const { el, button, fixture } = await show(StaffRequirementPage);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      const choices = () =>
        [...el.querySelectorAll('.pack')].map((b) =>
          [...b.children].map((part) => part.textContent?.trim()).join(' '),
        );

      // The whole project is the sum: it is read, not typed.
      expect(choices()).toEqual([
        'Whole project 4 posts',
        'Package T1 3 posts',
        'Towers 2 and 3 0 posts',
        'No package 1 post',
      ]);
      expect(el.querySelector('.pack.on')?.textContent).toContain('Whole project');
      expect(el.querySelector('input[type="number"]')).toBeNull();
      expect(button('Save and make the chart')).toBeUndefined();
      expect(el.textContent).toContain('To type numbers, choose a package above');

      button('Towers 2 and 3')?.click();
      await fixture.whenStable();
      expect(read).toHaveBeenLastCalledWith('p1', 'k2');
      expect(el.textContent).toContain('Posts needed in Towers 2 and 3');
      type(el, 'Foreman', '2');
      await fixture.whenStable();
      expect(el.textContent).toContain('2 posts needed in Towers 2 and 3.');
      button('Save and make the chart')?.click();
      expect(saveRequirement).toHaveBeenCalledWith('p1', [{ position: 'Foreman', count: 2 }], 'k2');
      // The next package is typed next: the page stays and reads the numbers again.
      expect(navigate).not.toHaveBeenCalled();
      expect(read).toHaveBeenCalledTimes(3);

      // Numbers typed and not saved are asked about before another package opens.
      const open = vi
        .spyOn(TestBed.inject(MatDialog), 'open')
        .mockReturnValue({ afterClosed: () => of(false) } as never);
      type(el, 'Foreman', '5');
      await fixture.whenStable();
      button('No package')?.click();
      await fixture.whenStable();
      expect((open.mock.lastCall?.[1] as { data: { title: string } }).data.title).toBe(
        'Leave without saving?',
      );
      expect(el.querySelector('.pack.on')?.textContent).toContain('Towers 2 and 3');
    });

    it('shows every designation the server refused', async () => {
      const refused = new HttpErrorResponse({
        status: 422,
        error: { errors: { needs: ['Foreman: 2 of its posts have a person in them.', 'Second.'] } },
      });
      setup({ requirement, saveRequirement: () => throwError(() => refused) });
      const { el, button, fixture } = await show(StaffRequirementPage);

      type(el, 'Foreman', '3');
      await fixture.whenStable();
      button('Save and make the chart')?.click();
      await fixture.whenStable();
      expect(el.textContent).toContain('Foreman: 2 of its posts have a person in them. Second.');
    });

    it('is read-only for somebody who may only look, and filters the list', async () => {
      setup({ requirement: () => requirement(false) });
      const { el, button, fixture } = await show(StaffRequirementPage);
      const inside = fixture.componentInstance as unknown as {
        onlyNumbers: WritableSignal<boolean>;
        search: WritableSignal<string>;
      };

      expect(el.querySelector('input[type="number"]')).toBeNull();
      expect(button('Save and make the chart')).toBeUndefined();

      inside.onlyNumbers.set(true);
      await fixture.whenStable();
      expect(el.querySelectorAll('tbody tr').length).toBe(2);
      inside.search.set('engineer');
      await fixture.whenStable();
      expect(el.querySelectorAll('tbody tr').length).toBe(1);
    });
  });
});
