import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { defaultPhoto } from './default-photo';
import { ContractType } from './employee-status';

/** Round photo of a person, or the default drawing. Without colour while they are on leave. */
@Component({
  selector: 'app-person-photo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[class.away]': 'away()' },
  template: `<img [src]="shown()" alt="" />`,
  styles: `
    :host {
      flex: none;
      width: 44px;
      height: 44px;
      overflow: hidden;
      border-radius: 50%;
    }
    :host(.away) {
      filter: grayscale(1);
    }
    img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  `,
})
export class PersonPhoto {
  readonly contract = input.required<ContractType>();
  readonly photo = input<string | null | undefined>(null);
  readonly away = input(false);
  /** Staff of a department: the default drawing wears a suit and tie, not a helmet. */
  readonly office = input(false);
  protected readonly shown = computed(
    () => this.photo() || defaultPhoto(this.contract(), this.office()),
  );
}
