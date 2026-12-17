import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { Pill, Tone } from '../../../shared/ui/pill';
import { SCREENING_RESULT_LABELS, ScreeningResult } from '../medical.models';

const TONES: Record<ScreeningResult, Tone> = {
  fit: 'success',
  fit_with_restrictions: 'warning',
  unfit: 'danger',
};

/** Fitness result as an <app-pill>: the label says it, colour only helps. */
@Component({
  selector: 'app-screening-result',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Pill],
  template: `<app-pill [tone]="tone()">{{ label() }}</app-pill>`,
  styles: `
    :host {
      display: inline-flex;
      vertical-align: middle;
    }
  `,
})
export class ScreeningResultPill {
  readonly result = input.required<ScreeningResult>();
  protected readonly tone = computed(() => TONES[this.result()]);
  protected readonly label = computed(() => SCREENING_RESULT_LABELS[this.result()]);
}
