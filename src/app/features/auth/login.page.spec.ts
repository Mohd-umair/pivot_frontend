import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { throwError } from 'rxjs';

import { AuthGateway } from '../../core/auth/auth.gateway';
import { APP_CONFIG } from '../../core/config/app-config';
import { LoginPage } from './login.page';

describe('LoginPage after a wrong password', () => {
  const login = vi.fn(() =>
    throwError(
      () =>
        new HttpErrorResponse({ status: 422, error: { errors: { email: ['Wrong details.'] } } }),
    ),
  );
  let fixture: ComponentFixture<LoginPage>;
  let page: HTMLElement;

  const box = (name: string) =>
    page.querySelector(`input[formControlName="${name}"]`) as HTMLInputElement;
  const type = (name: string, value: string): void => {
    box(name).value = value;
    box(name).dispatchEvent(new Event('input'));
  };
  const submit = async (): Promise<void> => {
    (page.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    login.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthGateway, useValue: { login } },
        { provide: APP_CONFIG, useValue: { envName: 'production' } },
      ],
    });
    fixture = TestBed.createComponent(LoginPage);
    page = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  it('asks for the emptied password only when the user submits again', async () => {
    type('email', 'user@pivot.test');
    type('password', 'wrong');
    await submit();
    expect(page.textContent).toContain('Wrong details.');
    expect(box('password').value).toBe('');
    expect(page.textContent).not.toContain('Password is required');

    // Clicking in and out of the box is not a new try.
    box('password').dispatchEvent(new Event('focus'));
    box('password').dispatchEvent(new Event('blur'));
    await fixture.whenStable();
    expect(page.textContent).not.toContain('Password is required');

    await submit();
    expect(page.textContent).toContain('Password is required');
    expect(login).toHaveBeenCalledTimes(1);
  });

  it('still asks for a password on a first empty submit', async () => {
    type('email', 'user@pivot.test');
    await submit();
    expect(page.textContent).toContain('Password is required');
  });
});
