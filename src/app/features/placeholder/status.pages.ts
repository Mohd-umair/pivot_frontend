import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, RouterLink } from '@angular/router';

/** Placeholder for modules on the roadmap; route data carries title + phase. */
@Component({
  selector: 'app-coming-soon-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  template: `
    <div class="state">
      <mat-icon fontSet="material-symbols-rounded" aria-hidden="true">construction</mat-icon>
      <h1>{{ data['title'] }}</h1>
      <p>This module is planned for {{ data['phase'] }} of the build plan.</p>
    </div>
  `,
  styleUrl: './status.pages.scss',
})
export class ComingSoonPage {
  protected readonly data = inject(ActivatedRoute).snapshot.data;
}

@Component({
  selector: 'app-forbidden-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, MatButtonModule, RouterLink],
  template: `
    <div class="state">
      <mat-icon fontSet="material-symbols-rounded" aria-hidden="true">lock</mat-icon>
      <h1>No access</h1>
      <p>Your role does not include this page. Ask your administrator if you need it.</p>
      <a mat-stroked-button routerLink="/">Back to start</a>
    </div>
  `,
  styleUrl: './status.pages.scss',
})
export class ForbiddenPage {}

@Component({
  selector: 'app-not-found-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, MatButtonModule, RouterLink],
  template: `
    <div class="state">
      <mat-icon fontSet="material-symbols-rounded" aria-hidden="true">travel_explore</mat-icon>
      <h1>Page not found</h1>
      <p>The page you asked for does not exist.</p>
      <a mat-stroked-button routerLink="/">Back to start</a>
    </div>
  `,
  styleUrl: './status.pages.scss',
})
export class NotFoundPage {}
