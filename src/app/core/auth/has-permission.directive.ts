import { Directive, TemplateRef, ViewContainerRef, effect, inject, input } from '@angular/core';

import { AuthService } from './auth.service';
import { Permission } from './auth.models';

/**
 * Renders its content only when the user holds the permission (optionally
 * on a given project). Reacts to login/logout and project changes.
 *
 *   <button *appHasPermission="'safety.inductions.edit'">Edit</button>
 *   <section *appHasPermission="'medical.screenings.view'; project: projectId()">...</section>
 */
@Directive({ selector: '[appHasPermission]' })
export class HasPermissionDirective {
  private readonly auth = inject(AuthService);
  private readonly template = inject(TemplateRef<unknown>);
  private readonly container = inject(ViewContainerRef);

  readonly appHasPermission = input.required<Permission | readonly Permission[]>();
  readonly appHasPermissionProject = input<string | null>(null);

  private rendered = false;

  constructor() {
    effect(() => {
      const wanted = this.appHasPermission();
      const list: readonly Permission[] = Array.isArray(wanted) ? wanted : [wanted as Permission];
      const allowed = this.auth.canAny(list, this.appHasPermissionProject());

      if (allowed && !this.rendered) {
        this.container.createEmbeddedView(this.template);
        this.rendered = true;
      } else if (!allowed && this.rendered) {
        this.container.clear();
        this.rendered = false;
      }
    });
  }
}
