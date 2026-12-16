import { DOCUMENT, Injectable, effect, inject, signal } from '@angular/core';

const STORAGE_KEY = 'ir.theme';

/**
 * Light by default, dark on request. The Material 3 theme is built with
 * theme-type: color-scheme, so flipping the root `color-scheme` switches
 * every component's tokens with no extra CSS.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly doc = inject(DOCUMENT);
  readonly isDark = signal(localStorage.getItem(STORAGE_KEY) === 'dark');

  constructor() {
    effect(() => {
      const dark = this.isDark();
      const root = this.doc.documentElement;
      root.style.colorScheme = dark ? 'dark' : 'light';
      root.classList.toggle('dark', dark);
      localStorage.setItem(STORAGE_KEY, dark ? 'dark' : 'light');
    });
  }

  toggle(): void {
    this.isDark.update((d) => !d);
  }
}
