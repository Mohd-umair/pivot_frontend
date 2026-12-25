import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatSelectModule } from '@angular/material/select';
import { of } from 'rxjs';

import { ProjectContextService } from '../core/project/project-context.service';
import { ProjectGateway } from '../core/project/project.gateway';
import { Project } from '../core/project/project.models';
import { SelectSearch } from '../shared/ui/select-search.directive';

const row = (name: string, group: Project['group']): Project => ({
  id: name,
  code: name,
  name,
  status: 'active',
  is_head_office: name === 'Head Office',
  group,
});
const SITES = Array.from({ length: 12 }, (_, i) => row(`P${200 + i}`, 'project'));

@Component({
  imports: [MatSelectModule, SelectSearch],
  template: `<mat-select>
    <mat-option [value]="null">All my projects</mat-option>
    @for (g of projects.groups(); track g.label) {
      <mat-optgroup [label]="g.label">
        @for (p of g.items; track p.id) {
          <mat-option [value]="p.id">{{ p.name }}</mat-option>
        }
      </mat-optgroup>
    }
  </mat-select>`,
})
class Host {
  readonly projects = inject(ProjectContextService);
}

describe('grouped project picker', () => {
  function load(list: readonly Project[]): ProjectContextService {
    TestBed.configureTestingModule({
      providers: [{ provide: ProjectGateway, useValue: { list: () => of(list) } }],
    });
    const service = TestBed.inject(ProjectContextService);
    service.load();
    return service;
  }

  it('lists departments first and keeps the order inside each group', () => {
    const s = load([row('Head Office', 'department'), SITES[0], row('Finance', 'department')]);
    expect(s.groups().map((g) => [g.label, g.items.map((p) => p.name)])).toEqual([
      ['Departments', ['Head Office', 'Finance']],
      ['Projects', ['P200']],
    ]);
  });

  it('leaves out an empty group', () => {
    expect(
      load(SITES)
        .groups()
        .map((g) => g.label),
    ).toEqual(['Projects']);
  });

  it('hides a heading while the search matches nothing under it', async () => {
    load([row('Finance', 'department'), ...SITES]);
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    (fixture.nativeElement.querySelector('.mat-mdc-select-trigger') as HTMLElement).click();
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 50));

    const input = document.querySelector('.select-search input') as HTMLInputElement;
    const shown = () =>
      Array.from(document.querySelectorAll<HTMLElement>('mat-optgroup'))
        .filter((g) => g.style.display !== 'none')
        .map((g) => g.querySelector('.mat-mdc-optgroup-label')?.textContent?.trim());
    const type = (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event('input'));
    };

    expect(shown()).toEqual(['Departments', 'Projects']);
    type('finan');
    expect(shown()).toEqual(['Departments']);
    type('P205');
    expect(shown()).toEqual(['Projects']);
    type('');
    expect(shown()).toEqual(['Departments', 'Projects']);
  });
});
