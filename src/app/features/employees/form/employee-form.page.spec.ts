import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';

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

async function open(id?: string) {
  const gateway = {
    options: () => of(EMPTY_OPTIONS),
    get: vi.fn(() => of(employee)),
    updateHr: vi.fn(() => of(employee)),
    create: vi.fn(() => of(employee)),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: EmployeesGateway, useValue: gateway },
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
  return { gateway, navigate, el, save, activeStep, type, next };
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
});
