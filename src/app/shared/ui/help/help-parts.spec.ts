import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { HelpAction } from '../../../core/help/help.models';
import { HelpActions } from './help-parts';

const ACTIONS: HelpAction[] = [
  {
    text: 'Add a new employee.',
    steps: ['Click Add employee.', 'Fill in the form.'],
    result: 'The profile opens.',
    roles: [{ id: '1', name: 'Clerk', colour: '#123456' }],
    everyone: false,
    all_projects: true,
    projects: [],
  },
  {
    text: 'Change your password.',
    steps: ['Click your name, then Change password.'],
    result: null,
    roles: [],
    everyone: true,
    all_projects: true,
    projects: [],
  },
];

async function render(expanded = false) {
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  const fixture = TestBed.createComponent(HelpActions);
  fixture.componentRef.setInput('actions', ACTIONS);
  fixture.componentRef.setInput('expanded', expanded);
  await fixture.whenStable();
  return fixture;
}

describe('HelpActions', () => {
  it('shows headings only, and opens the steps of a line when clicked', async () => {
    const fixture = await render();
    const el: HTMLElement = fixture.nativeElement;
    const heads = el.querySelectorAll<HTMLButtonElement>('button.head');

    expect(heads).toHaveLength(2);
    expect(el.querySelectorAll('ol')).toHaveLength(0);
    expect(heads[0].getAttribute('aria-expanded')).toBe('false');

    heads[0].click();
    await fixture.whenStable();

    const steps = [...el.querySelectorAll('ol li')].map((li) => li.textContent?.trim());
    expect(steps).toEqual(['Click Add employee.', 'Fill in the form.']);
    expect(el.querySelector('.result')?.textContent).toContain('The profile opens.');
    expect(heads[0].getAttribute('aria-expanded')).toBe('true');

    heads[0].click();
    await fixture.whenStable();
    expect(el.querySelectorAll('ol')).toHaveLength(0);
  });

  it('opens every line when expanded (search results)', async () => {
    const fixture = await render(true);
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelectorAll('ol')).toHaveLength(2);
    expect(el.querySelectorAll('.result')).toHaveLength(1);
  });
});
