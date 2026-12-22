import { MatDialogConfig } from '@angular/material/dialog';

/**
 * Every popup opens at this one size, so do not pass `width` / `maxWidth` to
 * `dialog.open()`. Exceptions: the full-screen image viewer and the two Excel
 * import popups, whose wide tables need more room.
 */
export const DIALOG_DEFAULTS: MatDialogConfig = Object.assign(new MatDialogConfig(), {
  width: '960px',
  maxWidth: '95vw',
});
