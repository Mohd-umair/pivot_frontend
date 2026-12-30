import { Pipe, PipeTransform } from '@angular/core';

export interface ProjectLike {
  readonly code: string;
  readonly name: string;
  /** A department (Head Office, Finance...) or a site; not every list sends it. */
  readonly group?: 'department' | 'project';
}

const slug = (text: string): string =>
  text
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/**
 * True when the code was generated from the name (the HR import does that for
 * locations without a "P123" code, e.g. "398-VILLAS-TOWN-HOUSES-IN-FIJI" for
 * "398 Villas/Town Houses in Fiji ..."). Showing both repeats the same words.
 */
export function isDerivedCode(p: ProjectLike): boolean {
  const code = p.code.replace(/-\d+$/, ''); // "-2" added to keep codes unique
  return code.length > 10 && slug(p.name).startsWith(code);
}

/** Full label for lists and selects: "P172C · Saadiyat Villas", or just the name. */
export function projectLabel(p: ProjectLike | null | undefined): string {
  if (!p) return '';
  if (isDerivedCode(p) || p.code === p.name) return p.name;
  return `${p.code} · ${p.name}`;
}

/** Short label for tight spaces (chips, chart axes): the code, or the name when the code is derived. */
export function projectShort(p: ProjectLike | null | undefined): string {
  if (!p) return '';
  return isDerivedCode(p) ? p.name : p.code;
}

/** `{{ project | projectLabel }}` / `{{ project | projectLabel: 'short' }}` */
@Pipe({ name: 'projectLabel' })
export class ProjectLabelPipe implements PipeTransform {
  transform(p: ProjectLike | null | undefined, form: 'full' | 'short' = 'full'): string {
    return form === 'short' ? projectShort(p) : projectLabel(p);
  }
}
