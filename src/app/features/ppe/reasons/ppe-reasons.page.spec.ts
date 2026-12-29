import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { HelpGateway } from '../../../core/help/help.gateway';
import { PpeGateway } from '../ppe.gateway';
import { PpeReasonsPage } from './ppe-reasons.page';

/** The page as someone with only these permissions sees it. */
async function show(...held: string[]) {
  const reason = { id: 'r', name: 'Damaged', deducts: false, deduction_amount: null };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AuthService, useValue: { canCompanyWide: (p: string) => held.includes(p) } },
      { provide: HelpGateway, useValue: {} },
      {
        provide: PpeGateway,
        useValue: { reasons: () => of([{ ...reason, sort_order: 1, is_active: true }]) },
      },
    ],
  });
  const fixture = TestBed.createComponent(PpeReasonsPage);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const more = el.querySelector<HTMLButtonElement>('[aria-label="Actions for Damaged"]');
  more?.click();
  await fixture.whenStable();
  return {
    text: el.textContent ?? '',
    active: el.querySelector<HTMLButtonElement>('[role="switch"]'),
    menu: [...document.querySelectorAll('[mat-menu-item]')].map((b) => b.textContent ?? ''),
  };
}

describe('PPE reasons, one permission per button', () => {
  it('only shows the list with View', async () => {
    const page = await show('ppe.reasons.view');
    expect(page.text).toContain('Damaged');
    expect(page.text).not.toContain('New reason');
    expect(page.active?.disabled).toBe(true);
    expect(page.menu).toEqual([]);
  });

  it('shows New reason with Add', async () => {
    expect((await show('ppe.reasons.add')).text).toContain('New reason');
  });

  it('offers Edit and the Active switch with Edit, but not Delete', async () => {
    const page = await show('ppe.reasons.edit');
    expect(page.active?.disabled).toBe(false);
    expect(page.menu).toHaveLength(1);
    expect(page.menu[0]).toContain('Edit');
  });

  it('offers only Delete with Delete', async () => {
    const page = await show('ppe.reasons.delete');
    expect(page.menu).toHaveLength(1);
    expect(page.menu[0]).toContain('Delete');
  });
});
