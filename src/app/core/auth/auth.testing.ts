import { AuthService } from './auth.service';
import { Permission } from './auth.models';

/** For specs: a signed-in user with every permission, or with only these, on every project. */
export function signedInWith(permissions: readonly Permission[] | 'all' = 'all') {
  const can = (p: Permission) => permissions === 'all' || permissions.includes(p);
  return {
    provide: AuthService,
    useValue: {
      can,
      canCompanyWide: can,
      canAny: (list: readonly Permission[]) => list.some(can),
    },
  };
}
