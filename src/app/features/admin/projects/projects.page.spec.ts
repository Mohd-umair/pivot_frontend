import { HttpErrorResponse } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { signedInWith } from '../../../core/auth/auth.testing';
import { describe, expect, it, vi } from 'vitest';

import { ProjectContextService } from '../../../core/project/project-context.service';
import { ProjectDialog } from './project.dialog';
import { ProjectsAdminGateway } from './projects-admin.gateway';
import { AdminProject } from './projects-admin.models';
import { ProjectsPage } from './projects.page';

const row = (over: Partial<AdminProject>): AdminProject => ({
  id: '01A',
  code: 'P165',
  name: 'Reem Tower',
  status: 'active',
  is_head_office: false,
  group: 'project',
  client: null,
  location_city: null,
  start_date: null,
  end_date: null,
  employees_count: 0,
  ...over,
});

function type(root: HTMLElement, control: string, value: string): void {
  const input = root.querySelector(`[formControlName=${control}]`) as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

async function dialog(data: AdminProject | null, gateway: object) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: { close } },
      { provide: ProjectsAdminGateway, useValue: gateway },
    ],
  });
  const fixture = TestBed.createComponent(ProjectDialog);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const submit = async () => {
    root.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };
  return { root, close, submit };
}

describe('project dialog', () => {
  it('sends a new project with empty boxes as null', async () => {
    const create = vi.fn(() => of(row({})));
    const { root, close, submit } = await dialog(null, { create });

    await submit();
    expect(create).not.toHaveBeenCalled();
    expect(root.textContent).toContain('Type the project code.');

    type(root, 'code', ' P165 ');
    type(root, 'name', 'Reem Tower');
    await submit();
    expect(create).toHaveBeenCalledWith({
      code: 'P165',
      name: 'Reem Tower',
      group: 'project',
      status: 'active',
      client: null,
      location_city: null,
      start_date: null,
      end_date: null,
    });
    expect(close).toHaveBeenCalledWith(row({}));
  });

  it('shows a taken code under the Code box', async () => {
    const error = { errors: { code: ['This code is already used by another project.'] } };
    const create = vi.fn(() => throwError(() => new HttpErrorResponse({ status: 422, error })));
    const { root, close, submit } = await dialog(null, { create });

    type(root, 'code', 'P165');
    type(root, 'name', 'Reem Tower');
    await submit();
    expect(root.textContent).toContain('This code is already used by another project.');
    expect(close).not.toHaveBeenCalled();
  });

  it('keeps the type of Head Office when saving', async () => {
    const update = vi.fn(() => of(row({})));
    const ho = row({ id: '01HO', code: 'HO', is_head_office: true, group: 'department' });
    const { submit } = await dialog(ho, { update });

    await submit();
    expect(update).toHaveBeenCalledWith('01HO', expect.objectContaining({ group: 'department' }));
  });
});

describe('projects page', () => {
  it('filters by code or name, and refreshes the top bar after adding', async () => {
    const load = vi.fn();
    const select = vi.fn();
    const rows = [row({}), row({ id: '01F', code: 'FIN', name: 'Finance', group: 'department' })];
    const list = vi.fn(() => of(rows));
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        signedInWith(),
        { provide: ProjectsAdminGateway, useValue: { list } },
        // Only the first project is in the list at the top of the app.
        { provide: ProjectContextService, useValue: { load, select, projects: () => [rows[0]] } },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(row({})) }) } },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(ProjectsPage);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const names = () => root.querySelectorAll('tbody tr').length;
    expect(names()).toBe(2);

    // Set up opens Project setup for that project; a project that cannot be chosen has no button.
    const setUp = [...root.querySelectorAll('button')].filter((b) =>
      b.textContent?.includes('Set up'),
    );
    expect(setUp.map((b) => b.getAttribute('aria-label'))).toEqual(['Set up Reem Tower']);
    setUp[0].click();
    expect(select).toHaveBeenCalledWith('01A');
    expect(navigate).toHaveBeenCalledWith(['/towers']);

    const search = root.querySelector('input[type=search]') as HTMLInputElement;
    search.value = 'p165 reem';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(names()).toBe(1);

    [...root.querySelectorAll('button')]
      .find((b) => b.textContent?.includes('Add project'))
      ?.click();
    await fixture.whenStable();
    expect(load).toHaveBeenCalled();
    expect(list).toHaveBeenCalledTimes(2);
    expect(names()).toBe(2);
  });
});
