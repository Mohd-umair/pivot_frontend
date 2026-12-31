import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { signedInWith } from '../../core/auth/auth.testing';
import { ProjectContextService } from '../../core/project/project-context.service';
import { ManpowerGateway } from './manpower.gateway';
import { ManpowerOptions, SupplierWorkerImport, Zone } from './manpower.models';
import { SupplierWorkerDialog, SupplierWorkerDialogData } from './supplier-worker.dialog';
import { SupplierWorkersImportDialog } from './supplier-workers-import.dialog';
import { SupplierWorkersPage } from './supplier-workers.page';
import { ZoneDialog, ZoneDialogData } from './zone.dialog';
import { ZonesPage } from './zones.page';

const project = {
  id: 'p1',
  code: 'P164',
  name: 'Site',
  status: 'active',
  is_head_office: false,
  group: 'project',
} as const;
const other = { ...project, id: 'p2', code: 'P165' };
const options: ManpowerOptions = {
  projects: [project, other],
  suppliers: [{ id: 's1', name: 'Al Noor' }],
  trades: ['Mason'],
};

function setup(gateway: object, data: unknown = null, selected: string | null = null) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      signedInWith(),
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: { close } },
      { provide: ManpowerGateway, useValue: gateway },
      {
        provide: ProjectContextService,
        useValue: { selected: () => null, selectedId: () => selected },
      },
    ],
  });
  return { close };
}

describe('SupplierWorkerDialog', () => {
  const data: SupplierWorkerDialogData = {
    worker: null,
    options,
    project: 'p1',
    punchNo: '285056',
  };

  async function open(createWorker: () => unknown) {
    const { close } = setup({ createWorker }, data);
    const fixture = TestBed.createComponent(SupplierWorkerDialog);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const type = (name: string, value: string) => {
      const box = el.querySelector(`[formControlName=${name}]`) as HTMLInputElement;
      box.value = value;
      box.dispatchEvent(new Event('input'));
    };
    const save = async () => {
      el.querySelector<HTMLButtonElement>('button[type=submit]')?.click();
      await fixture.whenStable();
    };
    return { close, el, type, save };
  }

  it('starts with the number and project it was opened for', async () => {
    const createWorker = vi.fn(() => of({}));
    const { close, el, type, save } = await open(createWorker);

    await save();
    expect(createWorker).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Type the name of the supplier.');

    type('name', ' Ravi ');
    type('supplier', 'Al Noor');
    await save();
    expect(createWorker).toHaveBeenCalledWith({
      project: 'p1',
      punch_no: '285056',
      name: 'Ravi',
      supplier: 'Al Noor',
      trade: null,
      is_active: true,
    });
    expect(close).toHaveBeenCalled();
  });

  it('shows a taken number under its box', async () => {
    const error = { errors: { punch_no: ['Another supplier worker already has this number.'] } };
    const { close, el, type, save } = await open(() =>
      throwError(() => new HttpErrorResponse({ status: 422, error })),
    );
    type('name', 'Ravi');
    type('supplier', 'Al Noor');
    await save();
    expect(el.querySelector('mat-error')?.textContent).toContain('already has this number');
    expect(close).not.toHaveBeenCalled();
  });
});

describe('SupplierWorkersImportDialog', () => {
  it('checks the file first and saves on the second click', async () => {
    const answer: SupplierWorkerImport = {
      saved: false,
      new: 2,
      changed: 0,
      same: 1,
      problems: [{ row: 5, message: 'The name is missing.' }],
      problem_count: 1,
    };
    URL.createObjectURL = () => 'blob:test';
    URL.revokeObjectURL = () => undefined;
    const importWorkers = vi.fn((_p: string, _f: File, save: boolean) =>
      of({ ...answer, saved: save }),
    );
    const { close } = setup({ importWorkers }, { projects: [project], project: null });
    const fixture = TestBed.createComponent(SupplierWorkersImportDialog);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const button = (text: string) =>
      [...el.querySelectorAll('button')].find((b) => b.textContent.includes(text));
    expect(button('Check file')?.disabled).toBe(true);

    const file = new File(['x'], 'workers.xlsx');
    fixture.componentInstance['setFile'](file);
    await fixture.whenStable();
    button('Check file')?.click();
    await fixture.whenStable();
    expect(importWorkers).toHaveBeenLastCalledWith('p1', file, false);
    expect(el.textContent).toContain('Row 5: The name is missing.');
    expect(close).not.toHaveBeenCalled();

    button('Save workers')?.click();
    expect(importWorkers).toHaveBeenLastCalledWith('p1', file, true);
    expect(close).toHaveBeenCalledWith(expect.objectContaining({ saved: true }));
  });
});

describe('SupplierWorkersPage', () => {
  it('opens the form for the number in the link', async () => {
    const page = { data: [], meta: { total: 0 }, totals: { active: 0, left: 0, suppliers: 0 } };
    setup({ options: () => of(options), workers: () => of(page) });
    const open = vi.fn(() => ({ afterClosed: () => of(undefined) }));
    TestBed.overrideProvider(MatDialog, { useValue: { open } });
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: {
        snapshot: { data: {}, queryParamMap: convertToParamMap({ add: '285056', project: 'p2' }) },
      },
    });
    const fixture = TestBed.createComponent(SupplierWorkersPage);
    await fixture.whenStable();
    expect(open).toHaveBeenCalledWith(SupplierWorkerDialog, {
      data: { worker: null, options, project: 'p2', punchNo: '285056' },
    });
  });
});

describe('ZonesPage', () => {
  const area = (id: string, name: string, over: Partial<Zone> = {}): Zone => ({
    id,
    project,
    name,
    package: null,
    tower: null,
    is_active: true,
    ...over,
  });

  it('shows the work areas of the project in the top bar', async () => {
    const zones = [area('z1', 'Zone A'), area('z2', 'Podium', { project: other })];
    setup({ options: () => of(options), zones: () => of(zones) }, null, 'p1');
    const fixture = TestBed.createComponent(ZonesPage);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('tbody tr').length).toBe(1);
    expect(el.textContent).toContain('Zone A');
    expect(el.querySelector('h1')?.textContent).toContain('Work areas');
    // No work area is part of a package or a tower: those columns stay away.
    expect([...el.querySelectorAll('thead th')].map((th) => th.textContent?.trim())).toEqual([
      'Work area',
      'Project',
      'Status',
      'Actions',
    ]);
  });

  it('shows the package and the tower once a work area has one', async () => {
    const zones = [
      area('z1', 'Level 5', {
        package: { id: 'k1', name: 'Package T1' },
        tower: { id: 't1', name: 'Tower 1' },
      }),
      area('z2', 'Site office'),
    ];
    setup({ options: () => of(options), zones: () => of(zones) }, null, 'p1');
    const fixture = TestBed.createComponent(ZonesPage);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const rows = [...el.querySelectorAll('tbody tr')].map((tr) =>
      [...tr.querySelectorAll('td')].slice(0, 4).map((td) => td.textContent?.trim()),
    );
    expect(rows).toEqual([
      ['Level 5', 'P164 · Site', 'Package T1', 'Tower 1'],
      ['Site office', 'P164 · Site', '—', '—'],
    ]);
  });
});

describe('ZoneDialog', () => {
  const places = {
    packages: [
      { id: 'k1', name: 'Package T1' },
      { id: 'k2', name: 'Retail' },
    ],
    towers: [{ id: 't1', name: 'Tower 1', package: 'k1' }],
  };
  const data: ZoneDialogData = { zone: null, projects: [project], project: 'p1' };

  async function open(gateway: object, dialogData: ZoneDialogData = data) {
    const { close } = setup(gateway, dialogData);
    const fixture = TestBed.createComponent(ZoneDialog);
    await fixture.whenStable();
    const form = (
      fixture.componentInstance as unknown as {
        form: FormGroup<Record<string, FormControl<string>>>;
      }
    ).form;
    const save = async () => {
      (fixture.nativeElement as HTMLElement)
        .querySelector<HTMLButtonElement>('button[type=submit]')
        ?.click();
      await fixture.whenStable();
    };
    return { fixture, form, save, close, el: fixture.nativeElement as HTMLElement };
  }

  it('puts a work area of a tower in the package of that tower', async () => {
    const createZone = vi.fn(() => of({ id: 'z9' }));
    const zonePlaces = vi.fn(() => of(places));
    const { fixture, form, save, el } = await open({ zonePlaces, createZone });

    expect(zonePlaces).toHaveBeenCalledWith('p1');
    expect(el.querySelector('h2')?.textContent).toContain('Add work area');
    const labels = () => [...el.querySelectorAll('mat-label')].map((l) => l.textContent?.trim());
    expect(labels()).toEqual(['Project', 'Work area name', 'Tower', 'Package']);

    form.controls['name'].setValue('Level 5');
    form.controls['tower'].setValue('t1');
    (fixture.componentInstance as unknown as { setTower(id: string): void }).setTower('t1');
    await fixture.whenStable();
    expect(form.controls['package'].value).toBe('k1');
    expect(form.controls['package'].disabled).toBe(true);
    expect(el.textContent).toContain('The package of the tower chosen above.');

    await save();
    expect(createZone).toHaveBeenCalledWith({
      name: 'Level 5',
      is_active: true,
      tower: 't1',
      package: 'k1',
      project: 'p1',
    });
  });

  it('keeps a project without packages and towers as simple as before', async () => {
    const createZone = vi.fn(() => of({ id: 'z9' }));
    const { form, save, el } = await open({
      zonePlaces: () => of({ packages: [], towers: [] }),
      createZone,
    });

    expect([...el.querySelectorAll('mat-label')].map((l) => l.textContent?.trim())).toEqual([
      'Project',
      'Work area name',
    ]);
    form.controls['name'].setValue('Yard');
    await save();
    expect(createZone).toHaveBeenCalledWith({
      name: 'Yard',
      is_active: true,
      tower: null,
      package: null,
      project: 'p1',
    });
  });

  it('leaves the package and tower alone when their lists could not be read', async () => {
    const updateZone = vi.fn(() => of({ id: 'z1' }));
    const zone: Zone = {
      id: 'z1',
      project,
      name: 'Level 5',
      package: { id: 'k1', name: 'Package T1' },
      tower: { id: 't1', name: 'Tower 1' },
      is_active: true,
    };
    const { save } = await open(
      { zonePlaces: () => throwError(() => new Error('offline')), updateZone },
      { zone, projects: [project], project: 'p1' },
    );

    await save();
    expect(updateZone).toHaveBeenCalledWith('z1', { name: 'Level 5', is_active: true });
  });
});
