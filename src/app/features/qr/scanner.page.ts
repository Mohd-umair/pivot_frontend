import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Router, RouterLink } from '@angular/router';
import type { IScannerControls } from '@zxing/browser';

import { APP_CONFIG } from '../../core/config/app-config';
import { tagCodeFromScan } from './scan-code';

type CameraState = 'starting' | 'scanning' | 'denied' | 'unavailable' | 'insecure';

const CAMERA_MESSAGES: Record<Exclude<CameraState, 'starting' | 'scanning'>, string> = {
  denied: 'Camera permission was refused. Allow the camera for this site in the browser settings.',
  unavailable: 'No camera was found on this device.',
  insecure: 'The camera only works over HTTPS. Open the app from its secure address.',
};

/**
 * Full-screen helmet scanner for signed-in users (route /scan). The decoder
 * (@zxing/browser) is loaded only when this page opens. Only our own tag URLs
 * are followed; any other QR content is ignored.
 */
@Component({
  selector: 'app-scanner-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule],
  template: `
    <div class="scanner">
      <video #video class="scanner__video" muted playsinline aria-hidden="true"></video>
      <div class="scanner__frame" aria-hidden="true"></div>

      <header class="scanner__top">
        <a mat-icon-button routerLink="/qr" aria-label="Close scanner" class="on-dark">
          <mat-icon>close</mat-icon>
        </a>
        <span class="scanner__title">Scan helmet QR</span>
      </header>

      <footer class="scanner__bottom">
        <p class="scanner__status" role="status">
          @switch (camera()) {
            @case ('starting') {
              Starting the camera…
            }
            @case ('scanning') {
              {{ hint() ?? 'Point the camera at the sticker on the helmet.' }}
            }
            @default {
              {{ cameraMessage() }}
            }
          }
        </p>
        <form class="manual" (submit)="$event.preventDefault(); openTyped()">
          <mat-form-field subscriptSizing="dynamic" class="manual__field">
            <mat-label>Or type the tag code</mat-label>
            <input
              matInput
              [value]="typed()"
              (input)="typed.set($any($event.target).value)"
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
              maxlength="40"
            />
          </mat-form-field>
          <button mat-flat-button type="submit">Open</button>
        </form>
      </footer>
    </div>
  `,
  styleUrl: './scanner.page.scss',
})
export class ScannerPage implements OnDestroy {
  private readonly router = inject(Router);
  private readonly config = inject(APP_CONFIG);
  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');

  protected readonly camera = signal<CameraState>('starting');
  protected readonly hint = signal<string | null>(null);
  protected readonly typed = signal('');
  protected readonly cameraMessage = computed(() => {
    const state = this.camera();
    return state === 'starting' || state === 'scanning' ? '' : CAMERA_MESSAGES[state];
  });

  private controls: IScannerControls | null = null;
  private destroyed = false;
  private done = false;

  constructor() {
    afterNextRender(() => void this.start());
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.controls?.stop();
  }

  protected openTyped(): void {
    const code = this.parse(this.typed());
    if (code) this.open(code);
    else this.hint.set('That is not a valid tag code.');
  }

  private async start(): Promise<void> {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      this.camera.set(window.isSecureContext ? 'unavailable' : 'insecure');
      return;
    }
    try {
      const { BrowserQRCodeReader } = await import('@zxing/browser');
      const reader = new BrowserQRCodeReader(undefined, { delayBetweenScanAttempts: 150 });
      const controls = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: 'environment' } }, audio: false },
        this.video().nativeElement,
        (result) => {
          if (result && !this.done) this.onText(result.getText());
        },
      );
      if (this.destroyed) {
        controls.stop();
        return;
      }
      this.controls = controls;
      this.camera.set('scanning');
    } catch (err: unknown) {
      const name = err instanceof DOMException ? err.name : '';
      this.camera.set(
        name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unavailable',
      );
    }
  }

  private onText(text: string): void {
    const code = this.parse(text);
    if (code) {
      this.done = true;
      this.open(code);
    } else {
      this.hint.set('This QR code is not a Pivot helmet tag.');
    }
  }

  private parse(text: string): string | null {
    return tagCodeFromScan(text, this.config.scanBaseUrl, window.location.origin);
  }

  private open(code: string): void {
    this.controls?.stop();
    navigator.vibrate?.(60);
    void this.router.navigate(['/s', code]);
  }
}
