import {
  DestroyRef,
  Directive,
  Injector,
  Renderer2,
  afterNextRender,
  booleanAttribute,
  inject,
  input,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatOption } from '@angular/material/core';
import { MatSelect } from '@angular/material/select';

/** Lists with fewer options than this open without a search box. */
export const SELECT_SEARCH_MIN_OPTIONS = 10;

/** Keys the search box hands to the select, so the list stays keyboard-driven. */
const LIST_KEYS = new Set(['ArrowDown', 'ArrowUp', 'Enter', 'PageDown', 'PageUp']);

/** Case- and accent-insensitive "contains". */
export function matchesSearch(text: string, query: string): boolean {
  const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return fold(text).includes(fold(query.trim()));
}

const groupElement = (option: MatOption): HTMLElement | null =>
  option._getHostElement().closest<HTMLElement>('mat-optgroup');

/**
 * Adds a search box to the top of EVERY mat-select panel (it matches the
 * mat-select element itself, so no template changes are needed). Typing filters
 * the options by their label (a group with no match is hidden too); arrows / Enter still move and pick. Opt out with
 * `noSearch`. Short lists (< SELECT_SEARCH_MIN_OPTIONS) open without the box.
 */
@Directive({
  // eslint-disable-next-line @angular-eslint/directive-selector -- must match every <mat-select> as-is
  selector: 'mat-select',
})
export class SelectSearch {
  private readonly select = inject(MatSelect);
  private readonly renderer = inject(Renderer2);
  private readonly injector = inject(Injector);

  /** `<mat-select noSearch>` keeps the plain list. */
  readonly noSearch = input(false, { transform: booleanAttribute });

  private readonly hidden = new Set<MatOption>();
  private box: HTMLElement | null = null;

  constructor() {
    this.select.openedChange
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      // The panel element exists only after the overlay renders, which is after openedChange.
      .subscribe((open) =>
        open
          ? afterNextRender(() => this.attach(true), { injector: this.injector })
          : this.detach(),
      );
  }

  private attach(retry: boolean): void {
    if (!this.select.panelOpen || this.box) return;
    const panel = this.select.panel?.nativeElement as HTMLElement | undefined;
    if (!panel) {
      if (retry) requestAnimationFrame(() => this.attach(false));
      return;
    }
    if (this.noSearch() || this.select.options.length < SELECT_SEARCH_MIN_OPTIONS) return;

    // While open, hidden options are skipped by arrow keys (same rule as Material otherwise).
    this.select._keyManager.skipPredicate((o) =>
      this.select.panelOpen ? this.hidden.has(o) : o.disabled,
    );

    const r = this.renderer;
    const box = r.createElement('div') as HTMLElement;
    r.addClass(box, 'select-search');
    const input = r.createElement('input') as HTMLInputElement;
    r.setAttribute(input, 'type', 'search');
    r.setAttribute(input, 'placeholder', 'Search…');
    r.setAttribute(input, 'aria-label', 'Search the list');
    r.setAttribute(input, 'autocomplete', 'off');
    r.setAttribute(input, 'spellcheck', 'false');
    const empty = r.createElement('p') as HTMLElement;
    r.addClass(empty, 'select-search__empty');
    r.appendChild(empty, r.createText('No matches'));
    r.setStyle(empty, 'display', 'none');
    r.appendChild(box, input);
    r.appendChild(box, empty);
    r.insertBefore(panel, box, panel.firstChild);
    this.box = box;

    r.listen(input, 'input', () => this.filter(input.value, empty));
    r.listen(input, 'keydown', (event: KeyboardEvent) => {
      if (event.key === 'Escape') return; // let it reach the panel, which closes
      // The panel may sit inside the mat-select element: never let a key reach the
      // select's own handler twice (double arrow moves, space-selects, type-ahead jumps).
      event.stopPropagation();
      if (LIST_KEYS.has(event.key)) {
        event.preventDefault();
        this.select._handleKeydown(event);
      } else if (event.key === 'Tab') {
        this.select.close();
      }
    });
    input.focus({ preventScroll: true });
  }

  private filter(query: string, empty: HTMLElement): void {
    this.hidden.clear();
    for (const option of this.select.options) {
      const show = query.trim() === '' || matchesSearch(option.viewValue, query);
      option._getHostElement().style.display = show ? '' : 'none';
      if (!show) this.hidden.add(option);
    }
    this.showGroups();
    const anyVisible = this.hidden.size < this.select.options.length;
    empty.style.display = anyVisible ? 'none' : '';
    if (anyVisible) this.select._keyManager.setFirstItemActive();
  }

  /** A group heading is shown only while at least one of its options is. */
  private showGroups(): void {
    const visible = new Set(
      this.select.options.filter((o) => !this.hidden.has(o)).map((o) => groupElement(o)),
    );
    for (const option of this.select.options) {
      const group = groupElement(option);
      if (group) group.style.display = visible.has(group) ? '' : 'none';
    }
  }

  private detach(): void {
    // Options are re-used the next time the panel opens: show them all again.
    for (const option of this.hidden) option._getHostElement().style.display = '';
    this.hidden.clear();
    this.showGroups();
    this.box?.remove();
    this.box = null;
  }
}
