import { inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { CanDeactivateFn } from '@angular/router';

import { confirmAction } from '../ui/confirm.dialog';

/** A page with a form that may hold unsaved edits. */
export interface HasUnsavedChanges {
  hasUnsavedChanges(): boolean;
}

/** Asks before leaving a page whose form has unsaved edits. */
export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = (component) => {
  if (!component.hasUnsavedChanges()) return true;
  return confirmAction(inject(MatDialog), {
    title: 'Discard changes?',
    message: 'You have unsaved changes on this page. If you leave now they will be lost.',
    confirmLabel: 'Discard changes',
    destructive: true,
  });
};
