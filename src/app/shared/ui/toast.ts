import { Injectable, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';

/**
 * Short message at the bottom of the screen after an action: green when it
 * worked, red (and longer on screen) when it did not. Say the outcome in words
 * too: "PPE saved for ...", "Not saved. ...". Colours are in styles/_ui.scss.
 */
@Injectable({ providedIn: 'root' })
export class Toast {
  private readonly snackBar = inject(MatSnackBar);

  success(message: string): void {
    this.snackBar.open(message, 'OK', { duration: 6000, panelClass: 'app-toast--success' });
  }

  error(message: string): void {
    this.snackBar.open(message, 'Dismiss', {
      duration: 10000,
      panelClass: 'app-toast--error',
      politeness: 'assertive',
    });
  }
}
