import { Route, Routes } from '@angular/router';

import { routes } from '../../app.routes';
import { ADMIN_ROUTES } from '../../features/admin/admin.routes';
import { EMPLOYEE_ROUTES } from '../../features/employees/employees.routes';
import { HelpPage, filterHelp, scopeLabel } from './help.models';

/** Routes that are not app pages, so they need no help. */
const NO_HELP = new Set(['login', 's/:code', 'forbidden', '**']);

/** Every page route (has a component) with the help key it inherits. */
function pages(list: Routes, inherited: string | null, prefix: string): [string, string | null][] {
  return list.flatMap((r: Route) => {
    const path = [prefix, r.path].filter(Boolean).join('/');
    const help = (r.data?.['help'] as string | undefined) ?? inherited;
    const own: [string, string | null][] = r.loadComponent ? [[path, help]] : [];
    const lazy: Record<string, Routes> = { employees: EMPLOYEE_ROUTES, admin: ADMIN_ROUTES };
    const kids = r.loadChildren ? lazy[path] : null;
    return [
      ...own,
      ...pages(r.children ?? [], help, path),
      ...(kids ? pages(kids, help, path) : []),
    ];
  });
}

describe('page help', () => {
  it('gives every page route a help key (data.help), so the (?) icon shows', () => {
    const missing = pages(routes, null, '')
      .filter(([path, help]) => !help && !NO_HELP.has(path) && path !== '' && path !== 'admin')
      .map(([path]) => path);

    expect(missing).toEqual([]);
  });

  const page: HelpPage = {
    key: 'employees',
    title: 'Employees',
    route: '/employees',
    intro: 'The list of workers.',
    actions: [
      {
        text: 'Add a new employee.',
        steps: ['Click Add employee at the top right.', 'Fill in the form and save.'],
        result: 'The profile opens.',
        roles: [{ id: '1', name: 'HR Officer', colour: '#000' }],
        everyone: false,
        all_projects: false,
        projects: [{ id: 'p', code: 'ABC', name: 'Site' }],
      },
      {
        text: 'Download the list as Excel.',
        steps: ['Click Export.'],
        result: null,
        roles: [{ id: '2', name: 'Reporter', colour: '#000' }],
        everyone: false,
        all_projects: true,
        projects: [],
      },
    ],
  };

  it('finds actions by any word, role names included', () => {
    expect(filterHelp([page], 'excel')[0].actions.map((a) => a.text)).toEqual([
      'Download the list as Excel.',
    ]);
    expect(filterHelp([page], 'hr officer')[0].actions).toHaveLength(1);
    expect(filterHelp([page], 'workers')[0].actions).toHaveLength(2);
    expect(filterHelp([page], 'passport')).toEqual([]);
    expect(filterHelp([page], 'top right')[0].actions.map((a) => a.text)).toEqual([
      'Add a new employee.',
    ]);
    expect(filterHelp([page], 'profile opens')[0].actions).toHaveLength(1);
    expect(filterHelp([page], '  ')).toEqual([page]);
  });

  it('says where an action applies', () => {
    expect(scopeLabel(page.actions[0])).toBe('Only on ABC');
    expect(scopeLabel(page.actions[1])).toBe('All projects');
  });
});
