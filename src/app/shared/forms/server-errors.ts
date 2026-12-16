import { AbstractControl, FormArray, FormGroup } from '@angular/forms';

/**
 * Puts 422 messages (API field -> message) on the matching form controls as
 * a `server` error. `aliases` maps flat API names onto nested form paths
 * (e.g. full_name -> personal.full_name); dotted API names such as
 * documents.0.doc_number are followed as paths. Returns the messages that
 * matched no control, so the page can show them in a banner.
 */
export function applyServerErrors(
  form: FormGroup,
  errors: Record<string, string>,
  aliases: Readonly<Record<string, string>> = {},
): string[] {
  const unmatched: string[] = [];
  for (const [field, message] of Object.entries(errors)) {
    const control = findControl(form, aliases[field] ?? field);
    if (control) {
      control.setErrors({ ...(control.errors ?? {}), server: message });
      control.markAsTouched();
    } else {
      unmatched.push(message);
    }
  }
  return unmatched;
}

export function findControl(root: AbstractControl, path: string): AbstractControl | null {
  let current: AbstractControl | null = root;
  for (const part of path.split('.')) {
    if (current instanceof FormArray) current = current.at(Number(part)) ?? null;
    else if (current instanceof FormGroup) current = current.get(part);
    else return null;
    if (!current) return null;
  }
  return current;
}
