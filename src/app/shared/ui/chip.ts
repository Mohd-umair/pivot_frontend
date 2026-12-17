import { Directive } from '@angular/core';

/**
 * Rounded outline chip for a button or link inside a banner or toolbar
 * (e.g. "Personal details" in the profile-incomplete strip). Takes the colour
 * of the text around it. Styles: `.app-chip` in src/styles/_ui.scss.
 *
 *   <button appChip type="button" (click)="...">Health</button>
 */
@Directive({
  selector: 'button[appChip], a[appChip]',
  host: { class: 'app-chip' },
})
export class Chip {}
