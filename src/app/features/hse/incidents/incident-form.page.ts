import { Breadcrumb, Crumb } from '../../../shared/ui/breadcrumb';
import { formatDate } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  FormBuilder,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import {
  MatAutocompleteModule,
  MatAutocompleteSelectedEvent,
} from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { SelectSearch } from '../../../shared/ui/select-search.directive';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, map, of, switchMap } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { ProjectContextService } from '../../../core/project/project-context.service';
import { applyServerErrors } from '../../../shared/forms/server-errors';
import { apiErrorMessage, apiFieldErrors } from '../../../shared/http/api-error';
import { confirmAction } from '../../../shared/ui/confirm.dialog';
import { BUSINESS_TIME_ZONE, displayDateTime } from '../../../shared/util/dates';
import { projectLabel } from '../../../shared/util/project-label';
import { EmployeesGateway } from '../../employees/employees.gateway';
import { EmployeeRow, NO_FILTERS } from '../../employees/employees.models';
import { HseGateway } from '../hse.gateway';
import { EMPTY_HSE_OPTIONS, EmployeeRef, Incident, IncidentPayload } from '../hse.models';
import { FieldError } from '../../../shared/forms/field-error';
import { DateInput } from '../../../shared/forms/date-input';
import { HelpButton } from '../../../shared/ui/help/help-button';

const MAX_WORKERS = 100;

/** Now in Dubai as YYYY-MM-DDTHH:mm (the API's local incident time format). */
function dubaiNow(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

/** One involved worker: the name is kept for display, only the id is sent. */
function workerGroup(
  fb: NonNullableFormBuilder,
  ref: EmployeeRef,
  injury: string | null = null,
  lostDays: number | null = null,
) {
  return fb.group({
    employee: [ref.id, Validators.required],
    employee_no: [ref.employee_no],
    full_name: [ref.full_name],
    injury_type: [injury ?? ''],
    lost_days: [lostDays as number | null, [Validators.min(0), Validators.max(3650)]],
  });
}
type WorkerGroup = ReturnType<typeof workerGroup>;

/** An ISO timestamp as a Dubai local datetime-local value. */
function toDubaiLocal(iso: string): string {
  return formatDate(iso, "yyyy-MM-dd'T'HH:mm", 'en-US', '+0400');
}

/**
 * Report, view or edit an incident. Several workers can be involved, each
 * with an injury and lost days. Users without safety.incidents.edit on the incident's
 * project see it read-only.
 */
@Component({
  selector: 'app-incident-form-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DateInput,
    Breadcrumb,
    HelpButton,
    FieldError,
    ReactiveFormsModule,
    RouterLink,
    MatAutocompleteModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatSelectModule,
    SelectSearch,
  ],
  templateUrl: './incident-form.page.html',
  styleUrls: ['../../admin/admin.scss', './incident-form.page.scss'],
})
export class IncidentFormPage {
  private readonly gateway = inject(HseGateway);
  private readonly employees = inject(EmployeesGateway);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly projectContext = inject(ProjectContextService);
  private readonly fb = inject(FormBuilder).nonNullable;

  /** Route param: an incident ULID, absent on /incidents/new. */
  readonly id = input<string>();

  protected readonly incident = signal<Incident | null>(null);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly dateTime = displayDateTime;
  protected readonly label = projectLabel;
  protected readonly maxWorkers = MAX_WORKERS;
  /** Latest time that can be reported; moves on while the page is open. */
  protected get now(): string {
    return dubaiNow();
  }

  protected readonly options = toSignal(
    this.gateway.options().pipe(catchError(() => of(EMPTY_HSE_OPTIONS))),
    { initialValue: EMPTY_HSE_OPTIONS },
  );

  protected readonly isNew = computed(() => !this.id());
  protected readonly crumbs = computed<Crumb[]>(() => [
    { label: 'Incidents', link: '/incidents' },
    {
      label: this.isNew()
        ? 'Report incident'
        : `Incident ${this.incident()?.report_no ?? ''}`.trim(),
    },
  ]);
  protected readonly editable = computed(() =>
    this.isNew() ? true : (this.incident()?.abilities.update ?? false),
  );
  protected readonly projects = computed(() =>
    this.projectContext.projects().filter((p) => this.auth.can('safety.incidents.add', p.id)),
  );

  protected readonly form = this.fb.group({
    project: [this.projectContext.selectedId() ?? '', Validators.required],
    incident_type: ['', Validators.required],
    occurred_at: [dubaiNow(), Validators.required],
    report_no: [''],
    description: [''],
    employees: this.fb.array<WorkerGroup>([]),
  });

  /** Picker: workers on the chosen project matching the typed text. */
  protected readonly pickerText = signal('');
  private readonly projectId = toSignal(this.form.controls.project.valueChanges, {
    initialValue: this.form.controls.project.value,
  });
  protected readonly matches = toSignal(
    toObservable(
      computed(() => ({ text: this.pickerText().trim(), project: this.projectId() })),
    ).pipe(
      debounceTime(250),
      distinctUntilChanged((a, b) => a.text === b.text && a.project === b.project),
      switchMap(({ text, project }) =>
        text.length < 2 || !project
          ? of([] as readonly EmployeeRow[])
          : this.employees
              .list({
                ...NO_FILTERS,
                search: text,
                project: [project],
                page: 1,
                per_page: 10,
                sort: null,
                direction: null,
              })
              .pipe(
                map((r) => r.data),
                catchError(() => of([] as readonly EmployeeRow[])),
              ),
      ),
    ),
    { initialValue: [] as readonly EmployeeRow[] },
  );

  constructor() {
    effect(() => {
      const id = this.id();
      if (id) untracked(() => this.load(id));
    });

    // From a profile: "Report incident" pre-fills that worker and their project.
    const preset = inject(ActivatedRoute).snapshot.queryParamMap.get('employee');
    if (preset) {
      this.employees.get(preset).subscribe({
        next: (e) => {
          if (e.project) this.form.controls.project.setValue(e.project.id);
          this.addWorker(e);
        },
        error: () => undefined,
      });
    }
  }

  private load(id: string): void {
    this.loading.set(true);
    this.gateway.incident(id).subscribe({
      next: (i) => {
        this.incident.set(i);
        this.form.reset({
          project: i.project?.id ?? '',
          incident_type: i.incident_type.id,
          occurred_at: toDubaiLocal(i.occurred_at),
          report_no: i.report_no,
          description: i.description ?? '',
        });
        this.form.controls.employees.clear();
        for (const w of i.employees) {
          this.form.controls.employees.push(
            workerGroup(this.fb, w, w.injury_type?.id ?? null, w.lost_days),
          );
        }
        this.form.controls.project.disable();
        if (!i.abilities.update) this.form.disable();
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.error.set(apiErrorMessage(err, 'Could not load this incident.'));
        this.loading.set(false);
      },
    });
  }

  protected projectName(id: string): string {
    return this.label(this.projectContext.projects().find((p) => p.id === id) ?? null);
  }

  protected pick(event: MatAutocompleteSelectedEvent): void {
    this.addWorker(event.option.value as EmployeeRow);
    this.pickerText.set('');
    event.option.deselect();
  }

  private addWorker(e: EmployeeRef): void {
    const list = this.form.controls.employees;
    if (list.length >= MAX_WORKERS || list.controls.some((c) => c.value.employee === e.id)) return;
    list.push(workerGroup(this.fb, e));
  }

  protected removeWorker(index: number): void {
    this.form.controls.employees.removeAt(index);
  }

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    if (this.form.controls.employees.length === 0) {
      this.error.set('Add at least one worker involved.');
      return;
    }
    const v = this.form.getRawValue();
    const payload: IncidentPayload = {
      incident_type: v.incident_type,
      occurred_at: v.occurred_at,
      report_no: v.report_no.trim() || null,
      description: v.description.trim() || null,
      employees: v.employees.map((w) => ({
        employee: w.employee,
        injury_type: w.injury_type || null,
        lost_days:
          w.lost_days === null || (w.lost_days as unknown) === '' ? null : Number(w.lost_days),
      })),
    };
    const existing = this.incident();
    const request = existing
      ? this.gateway.updateIncident(existing.id, payload)
      : this.gateway.createIncident({ ...payload, project: v.project });

    this.saving.set(true);
    this.error.set(null);
    request.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.snackBar.open(`Incident ${saved.report_no} saved`, undefined, { duration: 3000 });
        if (existing) {
          this.incident.set(saved);
          this.form.markAsPristine();
        } else {
          void this.router.navigate(['/incidents', saved.id], { replaceUrl: true });
        }
      },
      error: (err: unknown) => {
        const fields = apiFieldErrors(err);
        const unmatched = applyServerErrors(this.form, fields);
        this.error.set(unmatched[0] ?? (Object.keys(fields).length ? null : apiErrorMessage(err)));
        this.saving.set(false);
      },
    });
  }

  protected remove(): void {
    const i = this.incident();
    if (!i) return;
    confirmAction(this.dialog, {
      title: `Delete incident ${i.report_no}?`,
      message: 'The incident and its list of workers will be removed. It is kept in the audit log.',
      confirmLabel: 'Delete',
      destructive: true,
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((ok) => {
        if (!ok) return;
        this.gateway.removeIncident(i.id).subscribe({
          next: () => {
            this.snackBar.open(`Incident ${i.report_no} deleted`, undefined, { duration: 3000 });
            void this.router.navigate(['/incidents']);
          },
          error: (err: unknown) => this.error.set(apiErrorMessage(err)),
        });
      });
  }
}
