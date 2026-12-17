import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';

import { apiErrorMessage } from '../../../shared/http/api-error';
import { FileUpload } from '../../../shared/files/file-upload';
import { Card } from '../../../shared/ui/card';
import { FilesGateway } from '../../../shared/files/files.gateway';
import { Employee } from '../employees.models';

/**
 * Employee photo, shown on the profile and the helmet scan card. HR drops a
 * JPG / PNG here; the API re-encodes it as a small JPEG without metadata.
 */
@Component({
  selector: 'app-photo-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Card, MatIconModule, FileUpload],
  template: `
    <app-card nested title="Photo" subtitle="Shown on the profile and on the helmet scan card.">
      <div class="photo-panel">
        <div class="photo">
          @if (employee().photo; as src) {
            <img [src]="src" [alt]="'Photo of ' + employee().full_name" />
          } @else {
            <mat-icon aria-hidden="true">person</mat-icon>
            <span class="sr-only">No photo</span>
          }
        </div>
        <div class="side">
          @if (employee().abilities.update) {
            <app-file-upload
              category="photo"
              [file]="chosen()"
              [progress]="uploading() ? percent() : null"
              [removable]="false"
              status="uploading…"
              [placeholder]="
                employee().photo
                  ? 'Drop a new photo or click to replace'
                  : 'Drop a photo or click to choose'
              "
              (picked)="upload($event)"
            />
            @if (error(); as message) {
              <p class="error" role="alert">{{ message }}</p>
            }
          }
        </div>
      </div>
    </app-card>
  `,
  styleUrl: '../../admin/admin.scss',
  styles: `
    :host {
      display: block;
      margin-bottom: 20px;
      padding-bottom: 20px;
      border-bottom: 1px solid var(--app-rule);
    }
    .photo-panel {
      display: flex;
      gap: 20px;
      align-items: flex-start;
    }
    .photo {
      flex: none;
      display: grid;
      place-items: center;
      width: 112px;
      height: 140px;
      border-radius: var(--app-card-radius);
      overflow: hidden;
      background: var(--mat-sys-surface-container-high);
      color: var(--mat-sys-on-surface-variant);
    }
    .photo img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .photo mat-icon {
      width: 48px;
      height: 48px;
      font-size: 48px;
    }
    .side {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .side .panel__subtitle {
      margin: 0;
    }
    .error {
      margin: 0;
      font-size: 13px;
      color: var(--mat-sys-error);
    }
    @media (max-width: 599px) {
      .photo-panel {
        flex-direction: column;
      }
    }
  `,
})
export class PhotoPanel {
  private readonly gateway = inject(FilesGateway);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  readonly employee = input.required<Employee>();
  /** The profile reloads the employee to show the new photo. */
  readonly changed = output();

  protected readonly uploading = signal(false);
  /** The photo being uploaded; cleared when done (the panel then shows the saved photo). */
  protected readonly chosen = signal<File | null>(null);
  protected readonly percent = signal(0);
  protected readonly error = signal<string | null>(null);

  protected upload(file: File): void {
    this.chosen.set(file);
    this.uploading.set(true);
    this.percent.set(0);
    this.error.set(null);
    this.gateway
      .upload(file, { category: 'photo', employee: this.employee().id })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (state) => {
          if (state.kind === 'progress') {
            this.percent.set(state.percent);
            return;
          }
          this.uploading.set(false);
          this.chosen.set(null);
          this.snackBar.open('Photo saved.', undefined, { duration: 3000 });
          this.changed.emit();
        },
        error: (err: unknown) => {
          this.uploading.set(false);
          this.chosen.set(null);
          this.error.set(apiErrorMessage(err, 'The photo could not be uploaded.'));
        },
      });
  }
}
