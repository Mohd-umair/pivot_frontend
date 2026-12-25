import { TestBed } from '@angular/core/testing';

import { PasswordEye } from './password-eye';

describe('PasswordEye', () => {
  it('switches between show and hide, and names the box', async () => {
    const fixture = TestBed.createComponent(PasswordEye);
    fixture.componentRef.setInput('label', 'new password');
    await fixture.whenStable();
    const button = (fixture.nativeElement as HTMLElement).querySelector(
      'button',
    ) as HTMLButtonElement;
    expect(fixture.componentInstance.shown()).toBe(false);
    expect(button.getAttribute('aria-label')).toBe('Show new password');
    expect(button.type).toBe('button'); // must not submit the form

    button.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.shown()).toBe(true);
    expect(button.getAttribute('aria-label')).toBe('Hide new password');
  });
});
