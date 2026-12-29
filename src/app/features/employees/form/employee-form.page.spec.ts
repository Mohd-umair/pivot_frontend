import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';

import { AuthService } from '../../../core/auth/auth.service';
import { ProjectContextService } from '../../../core/project/project-context.service';
import { HelpGateway } from '../../../core/help/help.gateway';
import { FilesGateway } from '../../../shared/files/files.gateway';
import { EmployeesGateway } from '../employees.gateway';
import { EMPTY_OPTIONS, Employee } from '../employees.models';
import { EmployeeFormPage } from './employee-form.page';

const employee = {
  id: 'e1',
  employee_no: '1001',
  full_name: 'TEST WORKER',
  contract_type: 'LABOUR',
  status: 'active',
  blood_group: null,
  joining_date: '1993-04-26',
  position: null,
  project: { id: 'p1', code: 'PMTN', name: 'MAINTENANCE' },
  date_of_birth: null,
  nationality: null,
  department: null,
  previous_engagement_note: null,
  other_info: null,
  abilities: { update: true },
} as unknown as Employee;

const projects = [
  { id: 'p1', code: 'PMTN', name: 'MAINTENANCE', can_add: true, can_transfer_to: true },
  { id: 'p2', code: 'P172C', name: 'VILLAS', can_add: true, can_transfer_to: true },
];

async function open(id?: string, can: (key: string, project?: string) => boolean = () => true) {
  const gateway = {
    options: () => of({ ...EMPTY_OPTIONS, projects }),
    get: vi.fn(() => of(employee)),
    updateHr: vi.fn(() => of(employee)),
    create: vi.fn(() => of(employee)),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: EmployeesGateway, useValue: gateway },
      { provide: AuthService, useValue: { can } },
      { provide: FilesGateway, useValue: {} },
      { provide: HelpGateway, useValue: {} },
      { provide: ProjectContextService, useValue: { selectedId: () => null } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(EmployeeFormPage);
  if (id) fixture.componentRef.setInput('id', id);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const find = <T extends HTMLElement>(selector: string): T => {
    const found = el.querySelector<T>(selector);
    if (!found) throw new Error(`Not on the page: ${selector}`);
    return found;
  };
  const save = async () => {
    find<HTMLButtonElement>('button[type="submit"]').click();
    await fixture.whenStable();
  };
  const activeStep = () =>
    el.querySelector('.mat-step-header[aria-selected="true"]')?.textContent ?? '';
  const type = async (field: string, value: string) => {
    const input = find<HTMLInputElement>(`[formControlName="${field}"]`);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const next = async () => {
    find<HTMLButtonElement>('button[matStepperNext]').click();
    await fixture.whenStable();
  };
  const pickProject = async (project: string) => {
    fixture.componentInstance['form'].controls.assignment.controls.project.setValue(project);
    await fixture.whenStable();
  };
  const steps = () => [...el.querySelectorAll('.mat-step-text-label')].map((l) => l.textContent);
  return { gateway, navigate, el, save, activeStep, type, next, pickProject, steps };
}

describe('EmployeeFormPage', () => {
  it('saves an edited employee and goes back to the profile', async () => {
    const page = await open('e1');
    await page.type('other_info', 'Moved to days');
    await page.save();

    expect(page.gateway.updateHr).toHaveBeenCalledWith(
      'e1',
      expect.objectContaining({ full_name: 'TEST WORKER', other_info: 'Moved to days' }),
    );
    expect(page.navigate).toHaveBeenCalledWith(['/employees', 'e1']);
  });

  it('goes to the step with the invalid field instead of saving', async () => {
    const page = await open('e1');
    await page.type('full_name', '');
    await page.next();
    expect(page.activeStep()).toContain('Job details');
    await page.save();

    expect(page.gateway.updateHr).not.toHaveBeenCalled();
    expect(page.activeStep()).toContain('Personal details');
    expect(page.el.textContent).toContain('Enter the full name');
    expect(page.el.querySelector('[role="alert"]')?.textContent).toContain('Not saved yet');
  });

  it('shows the message of a field the server refuses', async () => {
    const page = await open('e1');
    page.gateway.updateHr.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 422,
            error: {
              message: 'x',
              errors: { date_of_birth: ['The employee must be at least 14 years old.'] },
            },
          }),
      ),
    );
    await page.next();
    await page.save();

    expect(page.activeStep()).toContain('Personal details');
    expect(page.el.textContent).toContain('The employee must be at least 14 years old.');
  });

  it('still asks for passport and Emirates ID when adding an employee', async () => {
    const page = await open();
    const legends = [...page.el.querySelectorAll('legend')].map((l) => l.textContent?.trim());
    expect(legends).toEqual(['Passport', 'Emirates ID']);
  });

  it('leaves out the steps the user may not fill in, and saves without them', async () => {
    const page = await open(undefined, (key) => key === 'employees.list.add');
    expect(page.steps()).toEqual(['Personal details', 'Assignment']);
    await page.type('employee_no', '2001');
    await page.type('full_name', 'NEW WORKER');
    await page.pickProject('p1');
    await page.save();

    expect(page.gateway.create).toHaveBeenCalledWith(
      expect.objectContaining({ project: 'p1', documents: [], contacts: [] }),
    );
  });

  it('says so when the chosen project does not take documents from this user', async () => {
    const page = await open(
      undefined,
      (key, project) => key !== 'employees.documents.add' || project === 'p1',
    );
    await page.pickProject('p1');
    expect(page.el.textContent).not.toContain('so they are not saved');
    await page.pickProject('p2');
    expect(page.el.textContent).toContain('You may not add ID documents on this project');
    await page.type('employee_no', '2001');
    await page.type('full_name', 'NEW WORKER');
    await page.save();
    expect(page.gateway.create).toHaveBeenCalledWith(
      expect.objectContaining({ project: 'p2', documents: [] }),
    );
  });
});
