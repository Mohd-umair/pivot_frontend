import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { filter } from 'rxjs';

import { HasPermissionDirective } from '../../../core/auth/has-permission.directive';
import { AuthService } from '../../../core/auth/auth.service';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { confirmAction } from '../../../shared/ui/confirm.dialog';
import { PageHeader } from '../../../shared/ui/page-header';
import { Badge } from '../ui/admin-badges';
import { AlertPreviewDialog, AlertRuleDialog, AlertRuleDialogData } from './alert-rule.dialogs';
import { SettingsGateway } from './settings.gateways';
import { AlertRule, AlertRuleOptions, SettingItem } from './settings.models';

/**
 * Admin > Settings: the business settings (refresher interval, due-soon
 * window) and the alert rules that drive the 07:00 compliance emails.
 */
@Component({
  selector: 'app-settings-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HasPermissionDirective,
    FormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatMenuModule,
    MatProgressBarModule,
    PageHeader,
    Badge,
  ],
  template: `
    <app-page-header
      title="Settings"
      subtitle="Limits and the daily alert emails. Every change is audited."
    />

    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }

    @if (canSeeSettings) {
      <section class="panel" aria-labelledby="general-title">
        <h2 id="general-title" class="panel__title">Limits</h2>
        <p class="panel__subtitle">The line next to each number says where it is used.</p>
        <form class="settings" (ngSubmit)="saveSettings()">
          @for (s of settings(); track s.key) {
            <div class="setting">
              <mat-form-field subscriptSizing="dynamic">
                <mat-label>{{ s.label }}</mat-label>
                <input
                  matInput
                  [type]="s.type === 'integer' ? 'number' : 'text'"
                  [name]="s.key"
                  [ngModel]="draft()[s.key]"
                  (ngModelChange)="setDraft(s.key, $event)"
                  [disabled]="!canEditSettings()"
                  required
                />
              </mat-form-field>
              <p class="muted setting__help">
                {{ s.description }}
                <span class="setting__default">Default {{ s.default }}.</span>
              </p>
            </div>
          }
          @if (canEditSettings()) {
            <div>
              <button mat-flat-button type="submit" [disabled]="!dirty() || savingSettings()">
                Save settings
              </button>
            </div>
          }
        </form>
      </section>
    }

    @if (canSeeRules) {
      <section class="panel panel--flush" aria-labelledby="rules-title">
        <div class="panel__header rules-head">
          <div>
            <h2 id="rules-title" class="panel__title">Alert rules</h2>
            <p class="panel__subtitle">
              Emailed every morning at 07:00 (Dubai): one digest per project to people holding a
              role on that project, one all-projects digest to people holding it on all projects.
            </p>
          </div>
          <div class="rules-actions">
            <button mat-stroked-button type="button" [disabled]="!options()" (click)="preview()">
              <mat-icon>visibility</mat-icon>
              Preview today
            </button>
            <button
              *appHasPermission="'admin.alert-rules.add'"
              mat-flat-button
              type="button"
              [disabled]="!options()"
              (click)="edit()"
            >
              <mat-icon>add</mat-icon>
              New rule
            </button>
          </div>
        </div>
        <div style="min-height: 4px">
          @if (loading()) {
            <mat-progress-bar mode="indeterminate" aria-label="Loading alert rules" />
          }
        </div>
        @if (!loading() && rules().length === 0) {
          <p class="empty">No alert rules. Nobody receives alert emails.</p>
        } @else if (rules().length > 0) {
          <div class="table-wrap">
            <table class="data-table">
              <caption class="sr-only">
                Alert rules
              </caption>
              <thead>
                <tr>
                  <th scope="col">Alert</th>
                  <th scope="col">Window</th>
                  <th scope="col">Sent to</th>
                  <th scope="col">Channel</th>
                  <th scope="col">Status</th>
                  <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                @for (r of rules(); track r.id) {
                  <tr [class.clickable]="canEditRules()" (click)="canEditRules() && edit(r)">
                    <td>{{ r.event_label }}</td>
                    <td>{{ usesDays(r) ? r.days_before + ' days ahead' : 'Any time overdue' }}</td>
                    <td>
                      <span class="roles">
                        @for (role of r.recipients; track role.id) {
                          <span class="role" [class.role--off]="!role.is_active">
                            <span
                              class="dot"
                              [style.background]="role.colour"
                              aria-hidden="true"
                            ></span>
                            {{ role.name }}
                          </span>
                        }
                      </span>
                    </td>
                    <td>{{ r.channel_label }}</td>
                    <td>
                      @if (r.is_active) {
                        <app-badge label="Active" icon="check_circle" tone="valid" />
                      } @else {
                        <app-badge label="Paused" icon="pause_circle" tone="missing" />
                      }
                    </td>
                    <td class="actions" (click)="$event.stopPropagation()">
                      @if (canEditRules() || canDeleteRules()) {
                        <button
                          mat-icon-button
                          type="button"
                          [matMenuTriggerFor]="menu"
                          [attr.aria-label]="'Actions for ' + r.event_label"
                        >
                          <mat-icon>more_vert</mat-icon>
                        </button>
                        <mat-menu #menu="matMenu" xPosition="before">
                          @if (canEditRules()) {
                            <button mat-menu-item type="button" (click)="edit(r)">
                              <mat-icon>edit</mat-icon>
                              Edit
                            </button>
                            <button mat-menu-item type="button" (click)="toggle(r)">
                              <mat-icon>{{
                                r.is_active ? 'pause_circle' : 'play_circle'
                              }}</mat-icon>
                              {{ r.is_active ? 'Pause' : 'Activate' }}
                            </button>
                          }
                          @if (canDeleteRules()) {
                            <button mat-menu-item type="button" (click)="remove(r)">
                              <mat-icon>delete</mat-icon>
                              Delete
                            </button>
                          }
                        </mat-menu>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>
    }
  `,
  styleUrl: '../admin.scss',
  styles: `
    .settings {
      display: grid;
      gap: 16px;
      margin-top: 12px;
      max-width: 720px;
    }
    .setting {
      display: grid;
      grid-template-columns: 240px 1fr;
      gap: 16px;
      align-items: center;
    }
    .setting__help {
      margin: 0;
      font-size: 13px;
    }
    .setting__default {
      white-space: nowrap;
    }
    .rules-head {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      justify-content: space-between;
      align-items: flex-start;
      margin: 0;
      padding: var(--app-card-head-pad-y) var(--app-card-pad-x);
    }
    .rules-head .panel__subtitle {
      max-width: 70ch;
    }
    .rules-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .roles {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 4px 12px;
    }
    .role {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
    }
    .role--off {
      opacity: 0.6;
      text-decoration: line-through;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      flex: none;
    }
    .capitalize {
      text-transform: capitalize;
    }
    @media (max-width: 700px) {
      .setting {
        grid-template-columns: 1fr;
        gap: 4px;
      }
    }
  `,
})
export class SettingsPage {
  private readonly gateway = inject(SettingsGateway);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  /** The page opens with either; only that part is shown and loaded. */
  protected readonly canSeeSettings = this.auth.can('admin.settings.view');
  protected readonly canSeeRules = this.auth.can('admin.alert-rules.view');
  protected readonly canEditSettings = computed(() => this.auth.can('admin.settings.edit'));
  protected readonly canEditRules = computed(() => this.auth.can('admin.alert-rules.edit'));
  protected readonly canDeleteRules = computed(() => this.auth.can('admin.alert-rules.delete'));

  protected readonly settings = signal<readonly SettingItem[]>([]);
  protected readonly draft = signal<Record<string, number | string>>({});
  protected readonly savingSettings = signal(false);
  protected readonly dirty = computed(() =>
    this.settings().some((s) => String(this.draft()[s.key] ?? '') !== String(s.value ?? '')),
  );

  protected readonly rules = signal<readonly AlertRule[]>([]);
  protected readonly options = signal<AlertRuleOptions | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  constructor() {
    if (this.canSeeSettings) {
      this.gateway
        .settings()
        .pipe(takeUntilDestroyed())
        .subscribe({
          next: (items) => this.showSettings(items),
          error: (err: unknown) => this.error.set(apiErrorMessage(err, 'Could not load settings.')),
        });
    }
    if (this.canSeeRules) this.loadRules();
  }

  protected setDraft(key: string, value: number | string): void {
    this.draft.update((d) => ({ ...d, [key]: value }));
  }

  protected saveSettings(): void {
    if (!this.dirty() || this.savingSettings()) return;
    const values: Record<string, number | string> = {};
    for (const s of this.settings()) {
      const v = this.draft()[s.key];
      if (String(v ?? '') !== String(s.value ?? ''))
        values[s.key] = s.type === 'integer' ? Number(v) : v;
    }
    this.savingSettings.set(true);
    this.gateway.saveSettings(values).subscribe({
      next: (items) => {
        this.savingSettings.set(false);
        this.showSettings(items);
        this.toast('Settings saved');
      },
      error: (err: unknown) => {
        this.savingSettings.set(false);
        this.toast(apiErrorMessage(err, 'Could not save the settings.'));
      },
    });
  }

  protected usesDays(rule: AlertRule): boolean {
    return this.options()?.events.find((e) => e.value === rule.event)?.uses_days_before ?? true;
  }

  protected edit(rule?: AlertRule): void {
    const options = this.options();
    if (!options) return;
    this.dialog
      .open<AlertRuleDialog, AlertRuleDialogData, AlertRule>(AlertRuleDialog, {
        data: { options, rule },
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.toast(rule ? 'Alert rule saved' : 'Alert rule added');
        this.loadRules();
      });
  }

  protected toggle(rule: AlertRule): void {
    this.gateway.updateRule(rule.id, { is_active: !rule.is_active }).subscribe({
      next: () => {
        this.toast(rule.is_active ? 'Alert rule paused' : 'Alert rule activated');
        this.loadRules();
      },
      error: (err: unknown) => this.toast(apiErrorMessage(err)),
    });
  }

  protected remove(rule: AlertRule): void {
    confirmAction(this.dialog, {
      title: 'Delete this alert rule?',
      message: `${rule.event_label} will no longer be emailed to ${rule.recipients.map((r) => r.name).join(', ')}. Pausing keeps the rule for later.`,
      confirmLabel: 'Delete rule',
      destructive: true,
    })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() =>
        this.gateway.removeRule(rule.id).subscribe({
          next: () => {
            this.toast('Alert rule deleted');
            this.loadRules();
          },
          error: (err: unknown) => this.toast(apiErrorMessage(err)),
        }),
      );
  }

  protected preview(): void {
    this.dialog.open(AlertPreviewDialog, { data: this.options() });
  }

  private showSettings(items: readonly SettingItem[]): void {
    this.settings.set(items);
    this.draft.set(Object.fromEntries(items.map((s) => [s.key, s.value ?? ''])));
  }

  private loadRules(): void {
    this.loading.set(true);
    this.gateway
      .rules()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ rules, options }) => {
          this.rules.set(rules);
          this.options.set(options);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load the alert rules.'));
          this.loading.set(false);
        },
      });
  }

  private toast(message: string): void {
    this.snackBar.open(message, 'Dismiss', { duration: 5000 });
  }
}
