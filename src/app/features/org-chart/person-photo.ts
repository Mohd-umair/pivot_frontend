import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { initialsOf } from '../../shared/ui/entity-header';

/** Round photo of a person, or their initials. Without colour while they are on leave. */
@Component({
  selector: 'app-person-photo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[class.away]': 'away()' },
  template: `
    @if (photo(); as src) {
      <img [src]="src" alt="" />
    } @else {
      {{ initials() }}
    }
  `,
  styles: `
    :host {
      display: grid;
      place-items: center;
      flex: none;
      width: 44px;
      height: 44px;
      overflow: hidden;
      border-radius: 50%;
      background: var(--app-nav-bg);
      color: #fff;
      font: 600 14px/1 var(--app-font);
    }
    :host(.away) {
      background: light-dark(#8d9298, #5c6167);
      filter: grayscale(1);
    }
    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  `,
})
export class PersonPhoto {
  readonly name = input.required<string>();
  readonly photo = input<string | null | undefined>(null);
  readonly away = input(false);
  protected readonly initials = computed(() => initialsOf(this.name()));
}
