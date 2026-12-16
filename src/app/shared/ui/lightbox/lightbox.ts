import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injectable,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';

/** One image shown in the lightbox. `src` can be any URL, including a blob: object URL. */
export interface LightboxItem {
  readonly src: string;
  /** Short title, e.g. "Passport · front". Also used as the image's alt text. */
  readonly title: string;
  /** Optional second line, e.g. the file name and size. */
  readonly caption?: string;
}

interface LightboxData {
  readonly items: readonly LightboxItem[];
  readonly start: number;
}

const ZOOM_STEPS = [1, 1.5, 2, 3, 4] as const;

/**
 * Full-screen image viewer: next / previous across all items, zoom, and keyboard
 * control (← → to move, + / − / 0 to zoom, Esc to close). Clicking the dark
 * area around the image closes it.
 */
@Component({
  selector: 'app-lightbox',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  // A click on the dark area around the image closes, like a click on the backdrop.
  host: { '(click)': 'onBackgroundClick($event)' },
  template: `
    <header class="bar">
      <div class="bar__text">
        <span class="bar__title">{{ current().title }}</span>
        @if (current().caption; as caption) {
          <span class="bar__caption">{{ caption }}</span>
        }
      </div>
      @if (items.length > 1) {
        <span class="bar__count" aria-live="polite">{{ index() + 1 }} / {{ items.length }}</span>
      }
      <button
        mat-icon-button
        type="button"
        (click)="zoomOut()"
        [disabled]="zoomIndex() === 0"
        aria-label="Zoom out"
        matTooltip="Zoom out (−)"
      >
        <mat-icon>zoom_out</mat-icon>
      </button>
      <button
        mat-button
        type="button"
        class="bar__zoom"
        (click)="resetZoom()"
        aria-label="Reset zoom"
        matTooltip="Fit to screen (0)"
      >
        {{ zoomPercent() }}%
      </button>
      <button
        mat-icon-button
        type="button"
        (click)="zoomIn()"
        [disabled]="zoomIndex() === zoomSteps.length - 1"
        aria-label="Zoom in"
        matTooltip="Zoom in (+)"
      >
        <mat-icon>zoom_in</mat-icon>
      </button>
      <a
        mat-icon-button
        [href]="current().src"
        target="_blank"
        rel="noopener"
        aria-label="Open in a new tab"
        matTooltip="Open in a new tab"
      >
        <mat-icon>open_in_new</mat-icon>
      </a>
      <button
        mat-icon-button
        type="button"
        (click)="close()"
        aria-label="Close viewer"
        matTooltip="Close (Esc)"
      >
        <mat-icon>close</mat-icon>
      </button>
    </header>

    <div class="stage" [class.stage--zoomed]="zoomed()">
      <button
        type="button"
        class="stage__btn"
        (click)="toggleZoom()"
        [attr.aria-label]="zoomed() ? 'Fit to screen' : 'Zoom in'"
      >
        <img
          #img
          class="stage__img"
          [src]="current().src"
          [alt]="current().title"
          [style.width.px]="zoomedWidth()"
          draggable="false"
        />
      </button>
    </div>

    @if (items.length > 1) {
      <button
        mat-fab
        type="button"
        class="nav nav--prev"
        (click)="prev()"
        aria-label="Previous image"
      >
        <mat-icon>chevron_left</mat-icon>
      </button>
      <button mat-fab type="button" class="nav nav--next" (click)="next()" aria-label="Next image">
        <mat-icon>chevron_right</mat-icon>
      </button>
      <nav class="strip" aria-label="All images">
        @for (item of items; track $index; let i = $index) {
          <button
            type="button"
            class="strip__thumb"
            [class.strip__thumb--active]="i === index()"
            [attr.aria-current]="i === index() ? 'true' : null"
            [attr.aria-label]="'Show ' + item.title"
            (click)="go(i)"
          >
            <img [src]="item.src" alt="" />
          </button>
        }
      </nav>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: flex;
      flex-direction: column;
      width: 100vw;
      height: 100vh;
      height: 100dvh;
      color: #fff;
      outline: none;
    }
    .bar {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 8px 12px 8px 20px;
      background: rgb(0 0 0 / 0.45);
      z-index: 1;
    }
    .bar button,
    .bar a {
      color: #fff;
    }
    .bar button:disabled {
      color: rgb(255 255 255 / 0.38);
    }
    .bar__text {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-width: 0;
    }
    .bar__title {
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .bar__caption {
      font-size: 12px;
      opacity: 0.75;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .bar__count {
      margin-right: 8px;
      font-size: 13px;
      opacity: 0.85;
      font-variant-numeric: tabular-nums;
    }
    .bar__zoom {
      min-width: 64px;
      font-variant-numeric: tabular-nums;
    }
    .stage {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 0;
      padding: 16px 88px;
      overflow: hidden;
    }
    .stage--zoomed {
      overflow: auto;
      align-items: flex-start;
      justify-content: flex-start;
    }
    .stage__btn {
      display: flex;
      align-items: center;
      justify-content: center;
      max-width: 100%;
      max-height: 100%;
      padding: 0;
      border: 0;
      background: none;
      cursor: zoom-in;
    }
    .stage__btn:focus-visible {
      outline: 2px solid #fff;
      outline-offset: 4px;
    }
    .stage--zoomed .stage__btn {
      max-width: none;
      max-height: none;
      margin: auto;
      cursor: zoom-out;
    }
    .stage__img {
      display: block;
      max-width: 100%;
      max-height: calc(100vh - 170px);
      object-fit: contain;
      border-radius: 4px;
      box-shadow: 0 8px 32px rgb(0 0 0 / 0.5);
      user-select: none;
    }
    .stage--zoomed .stage__img {
      max-width: none;
      max-height: none;
      height: auto;
    }
    .nav {
      position: absolute;
      top: 50%;
      translate: 0 -50%;
    }
    .nav--prev {
      left: 16px;
    }
    .nav--next {
      right: 16px;
    }
    .strip {
      display: flex;
      justify-content: center;
      gap: 8px;
      padding: 10px;
      overflow-x: auto;
      background: rgb(0 0 0 / 0.45);
    }
    .strip__thumb {
      flex: none;
      width: 64px;
      height: 48px;
      padding: 0;
      border: 2px solid transparent;
      border-radius: 6px;
      background: rgb(255 255 255 / 0.08);
      overflow: hidden;
      cursor: pointer;
      opacity: 0.6;
    }
    .strip__thumb img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .strip__thumb:hover,
    .strip__thumb:focus-visible {
      opacity: 1;
    }
    .strip__thumb--active {
      border-color: #fff;
      opacity: 1;
    }
    @media (max-width: 600px) {
      .stage {
        padding: 8px;
      }
      .nav {
        top: auto;
        bottom: 76px;
        translate: none;
      }
    }
  `,
})
export class LightboxComponent {
  private readonly data = inject<LightboxData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<LightboxComponent>);

  protected readonly items = this.data.items;
  protected readonly zoomSteps = ZOOM_STEPS;
  protected readonly index = signal(clampIndex(this.data.start, this.items.length));
  protected readonly current = computed(() => this.items[this.index()]);
  protected readonly zoomIndex = signal(0);
  protected readonly zoom = computed(() => ZOOM_STEPS[this.zoomIndex()]);
  protected readonly zoomed = computed(() => this.zoomIndex() > 0);
  protected readonly zoomPercent = computed(() => Math.round(this.zoom() * 100));

  private readonly img = viewChild<ElementRef<HTMLImageElement>>('img');
  /** Width of the image when fitted to the screen, measured when zooming starts. */
  private readonly fitWidth = signal<number | null>(null);
  protected readonly zoomedWidth = computed(() => {
    const base = this.fitWidth();
    return this.zoomed() && base ? Math.round(base * this.zoom()) : null;
  });

  constructor() {
    // Keys reach the dialog container (which holds focus), not this element.
    this.ref
      .keydownEvents()
      .pipe(takeUntilDestroyed())
      .subscribe((e) => this.onKey(e));
  }

  protected next(): void {
    this.go((this.index() + 1) % this.items.length);
  }

  protected prev(): void {
    this.go((this.index() - 1 + this.items.length) % this.items.length);
  }

  protected go(i: number): void {
    this.index.set(clampIndex(i, this.items.length));
    this.resetZoom();
  }

  protected zoomIn(): void {
    this.setZoom(Math.min(this.zoomIndex() + 1, ZOOM_STEPS.length - 1));
  }

  protected zoomOut(): void {
    this.setZoom(Math.max(this.zoomIndex() - 1, 0));
  }

  protected resetZoom(): void {
    this.setZoom(0);
  }

  protected toggleZoom(): void {
    this.setZoom(this.zoomIndex() === 0 ? 2 : 0);
  }

  private setZoom(step: number): void {
    if (step > 0 && this.zoomIndex() === 0) {
      this.fitWidth.set(this.img()?.nativeElement.clientWidth || null);
    }
    this.zoomIndex.set(step);
  }

  protected onBackgroundClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (target.classList.contains('stage') || target.classList.contains('strip')) this.close();
  }

  protected close(): void {
    this.ref.close();
  }

  onKey(event: KeyboardEvent): void {
    switch (event.key) {
      case 'ArrowRight':
        if (this.items.length > 1) this.next();
        break;
      case 'ArrowLeft':
        if (this.items.length > 1) this.prev();
        break;
      case '+':
      case '=':
        this.zoomIn();
        break;
      case '-':
        this.zoomOut();
        break;
      case '0':
        this.resetZoom();
        break;
      default:
        return; // Esc is handled by the dialog itself.
    }
    event.preventDefault();
  }
}

/** Opens images full screen. Reusable anywhere (form previews, profile Documents tab). */
@Injectable({ providedIn: 'root' })
export class Lightbox {
  private readonly dialog = inject(MatDialog);

  open(items: readonly LightboxItem[], start = 0): MatDialogRef<LightboxComponent> | null {
    if (items.length === 0) return null;
    return this.dialog.open<LightboxComponent, LightboxData>(LightboxComponent, {
      data: { items, start },
      width: '100vw',
      height: '100vh',
      maxWidth: '100vw',
      maxHeight: '100vh',
      panelClass: 'app-lightbox-panel',
      backdropClass: 'app-lightbox-backdrop',
      autoFocus: 'dialog',
      restoreFocus: true,
      ariaLabel: 'Image viewer',
    });
  }
}

export function clampIndex(i: number, length: number): number {
  if (length <= 0) return 0;
  return Math.min(Math.max(Math.trunc(i) || 0, 0), length - 1);
}
