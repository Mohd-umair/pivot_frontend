import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';

import { AuthGateway } from '../core/auth/auth.gateway';
import { CurrentUser } from '../core/auth/auth.models';
import { AuthService } from '../core/auth/auth.service';
import { IdleTimeoutService } from '../core/auth/idle-timeout.service';
import { MenuGateway } from '../core/menu/menu.gateway';
import { NotificationsGateway } from '../core/notifications/notifications.gateway';
import { ProjectGateway } from '../core/project/project.gateway';
import { Shell } from './shell';

const user = (mustChange: boolean): CurrentUser => ({
  id: '01JTEST',
  name: 'New User',
  email: 'new@pivot.test',
  must_change_password: mustChange,
  last_login_at: null,
  permissions: { all: [], company_wide: [], projects: [] },
});

@Component({ selector: 'app-test-page', template: '' })
class Page {}

describe('Shell and a forced password change', () => {
  const myMenu = vi.fn(() => of([]));
  const listProjects = vi.fn(() => of([]));
  let fixture: ComponentFixture<Shell>;
  let auth: AuthService;

  async function open(mustChange: boolean): Promise<void> {
    myMenu.mockClear();
    listProjects.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'normal', component: Page },
          { path: 'chart', component: Page, data: { wide: true } },
        ]),
        {
          provide: AuthGateway,
          useValue: {
            me: (): Observable<CurrentUser> => of(user(mustChange)),
            changePassword: (): Observable<CurrentUser> => of(user(false)),
          },
        },
        { provide: IdleTimeoutService, useValue: { start: () => undefined } },
        { provide: MenuGateway, useValue: { myMenu } },
        { provide: ProjectGateway, useValue: { list: listProjects } },
        { provide: NotificationsGateway, useValue: { unreadCount: () => of(0) } },
      ],
    });
    auth = TestBed.inject(AuthService);
    auth.ensureSession().subscribe();
    fixture = TestBed.createComponent(Shell);
    await fixture.whenStable();
  }

  const has = (selector: string): boolean =>
    (fixture.nativeElement as HTMLElement).querySelector(selector) !== null;

  it('shows no sidebar and asks for no menu until the password is changed', async () => {
    await open(true);
    expect(has('app-sidebar')).toBe(false);
    expect(has('[aria-label="Toggle navigation"]')).toBe(false);
    expect(myMenu).not.toHaveBeenCalled();
    expect(listProjects).not.toHaveBeenCalled();

    auth
      .changePassword({ current_password: 'a', password: 'b', password_confirmation: 'b' })
      .subscribe();
    await fixture.whenStable();
    expect(has('app-sidebar')).toBe(true);
    expect(has('[aria-label="Toggle navigation"]')).toBe(true);
    expect(myMenu).toHaveBeenCalledTimes(1);
    expect(listProjects).toHaveBeenCalledTimes(1);
  });

  it('keeps the sidebar for a user who opens Change password by choice', async () => {
    await open(false);
    expect(has('app-sidebar')).toBe(true);
    expect(myMenu).toHaveBeenCalledTimes(1);
  });

  it('hides the sidebar on a wide page until the menu button is clicked', async () => {
    await open(false);
    const router = TestBed.inject(Router);
    const go = async (path: string): Promise<void> => {
      await router.navigateByUrl(path);
      await fixture.whenStable();
      await new Promise((done) => setTimeout(done)); // the drawer reports its move a tick later
    };
    const opened = (): boolean => has('mat-sidenav.mat-drawer-opened');

    await go('/normal');
    expect(opened()).toBe(true);
    await go('/chart');
    expect(opened()).toBe(false);

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('[aria-label="Toggle navigation"]')
      ?.click();
    await vi.waitFor(() => expect(opened()).toBe(true));

    await go('/normal');
    expect(opened()).toBe(true);
  });
});
