import { Breadcrumb, Crumb } from '../../../shared/ui/breadcrumb';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormArray,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
} from '@angular/forms';
import { STEPPER_GLOBAL_OPTIONS } from '@angular/cdk/stepper';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS, MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { SelectSearch } from '../../../shared/ui/select-search.directive';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatStepper, MatStepperModule } from '@angular/material/stepper';
import { Router } from '@angular/router';
import { Observable, catchError, concatMap, from, last, map, of, switchMap, toArray } from 'rxjs';

import { Permission } from '../../../core/auth/auth.models';
import { AuthService } from '../../../core/auth/auth.service';
import { ProjectContextService } from '../../../core/project/project-context.service';
import { FileUpload } from '../../../shared/files/file-upload';
import { LightboxScope } from '../../../shared/ui/lightbox/lightbox-scope';
import { FilesGateway } from '../../../shared/files/files.gateway';
import { applyServerErrors } from '../../../shared/forms/server-errors';
import { HasUnsavedChanges } from '../../../shared/forms/unsaved-changes.guard';
import { apiErrorMessage, apiFieldErrors } from '../../../shared/http/api-error';
import { PageHeader } from '../../../shared/ui/page-header';
import { addMonthsNoOverflow, businessToday } from '../../../shared/util/dates';
import { EmployeesGateway } from '../employees.gateway';
import { ProjectLabelPipe } from '../../../shared/util/project-label';
import {
  CONTRACT_LABELS,
  DOCUMENT_LABELS,
  DocumentType,
  EMPTY_OPTIONS,
  Employee,
  STATUS_LABELS,
  isTwoSided,
} from '../employees.models';
import {
  EMPLOYEE_NO_ERRORS,
  SERVER_FIELD_PATHS,
  buildEmployeeForm,
  contactGroup,
  documentCopies,
  documentGroup,
  hrPayload,
  newEmployeePayload,
  patchFromEmployee,
  enterEditMode,
  isRequiredDocument,
} from './employee-form';
import { FieldError } from '../../../shared/forms/field-error';
import { DateInput } from '../../../shared/forms/date-input';
import { DOC_NUMBER_ERRORS } from '../profile/document.dialog';

const MAX_CONTACTS = 5;

/**
 * Add (Personal → IDs → Emergency → Assignment) or edit (Personal → Job)
 * an employee. In edit mode documents and contacts are managed on the
 * profile tabs, each with its own endpoint and audit trail.
 */
@Component({
  selector: 'app-employee-form-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DateInput,
    Breadcrumb,
    FieldError,
    ProjectLabelPipe,
    ReactiveFormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatSelectModule,
    SelectSearch,
    MatStepperModule,
    PageHeader,
    FileUpload,
    LightboxScope,
  ],
  providers: [
    { provide: STEPPER_GLOBAL_OPTIONS, useValue: { showError: true } },
    {
      provide: MAT_FORM_FIELD_DEFAULT_OPTIONS,
      useValue: { appearance: 'outline', subscriptSizing: 'dynamic' },
    },
  ],
  templateUrl: './employee-form.page.html',
  styleUrls: ['../../admin/admin.scss', './employee-form.page.scss'],
  host: { '(window:beforeunload)': 'onBeforeUnload($event)' },
})
export class EmployeeFormPage implements HasUnsavedChanges {
  private readonly gateway = inject(EmployeesGateway);
  private readonly files = inject(FilesGateway);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);
  private readonly fb = inject(FormBuilder);
  private readonly projectContext = inject(ProjectContextService);

  /** Route param: present when editing. */
  readonly id = input<string>();
  protected readonly mode = computed(() => (this.id() ? 'edit' : 'create'));

  private readonly stepper = viewChild(MatStepper);

  private readonly auth = inject(AuthService);

  // Inputs are not set yet at construction: build for create, switch in the effect below.
  protected readonly form = buildEmployeeForm(this.fb);
  protected readonly documents = this.form.controls.documents;
  protected readonly contacts = this.form.controls.contacts;

  protected readonly options = toSignal(
    this.gateway.options().pipe(catchError(() => of(EMPTY_OPTIONS))),
    { initialValue: EMPTY_OPTIONS },
  );
  protected readonly editableProjects = computed(() =>
    this.options().projects.filter((p) => p.can_add),
  );

  /** The steps show when the user may add these on any project they can add employees to. */
  protected readonly documentsStep = computed(() => this.addsOnSome('employees.documents.add'));
  protected readonly contactsStep = computed(() => this.addsOnSome('employees.contacts.add'));
  private readonly project = toSignal(this.form.controls.assignment.controls.project.valueChanges, {
    initialValue: '',
  });
  /** What is filled in above but cannot be saved on the chosen project; null when all of it can. */
  protected readonly leftOut = computed(() => {
    if (!this.project()) return null;
    const parts = [
      this.documentsStep() && !this.savesDocuments() ? 'ID documents' : null,
      this.contactsStep() && !this.savesContacts() ? 'emergency contacts' : null,
    ].filter(Boolean);
    return parts.length ? parts.join(' and ') : null;
  });
  private readonly savesDocuments = computed(() => this.addsHere('employees.documents.add'));
  private readonly savesContacts = computed(() => this.addsHere('employees.contacts.add'));

  protected readonly contractLabels = CONTRACT_LABELS;
  protected readonly statusLabels = STATUS_LABELS;
  protected readonly documentLabels = DOCUMENT_LABELS;
  protected readonly isRequiredDocument = isRequiredDocument;
  protected readonly maxContacts = MAX_CONTACTS;
  protected readonly today = businessToday();
  /** Latest joining / start date the API takes. */
  protected readonly nextYear = addMonthsNoOverflow(this.today, 12);
  protected readonly employeeNoErrors = EMPLOYEE_NO_ERRORS;
  protected readonly docNumberErrors = DOC_NUMBER_ERRORS;

  protected readonly employee = signal<Employee | null>(null);
  protected readonly crumbs = computed<Crumb[]>(() =>
    this.mode() === 'edit'
      ? [
          { label: 'Employees', link: '/employees' },
          { label: this.employee()?.full_name ?? 'Employee', link: ['/employees', this.id()] },
          { label: 'Edit' },
        ]
      : [{ label: 'Employees', link: '/employees' }, { label: 'Add employee' }],
  );
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  /** Set while the document copies are uploaded after the employee was created. */
  private readonly uploading = signal(false);
  protected readonly savingLabel = computed(() => {
    if (this.uploading()) return 'Uploading copies…';
    if (this.saving()) return 'Saving…';
    return this.mode() === 'edit' ? 'Save changes' : 'Add employee';
  });
  protected readonly error = signal<string | null>(null);
  /** Bumped when the arrays change, so signal-based computeds re-run. */
  private readonly arrays = signal(0);
  private saved = false;

  protected readonly availableDocTypes = computed<DocumentType[]>(() => {
    this.arrays();
    const taken = new Set(
      (this.documents.getRawValue() as { doc_type: DocumentType }[]).map((d) => d.doc_type),
    );
    return (Object.keys(DOCUMENT_LABELS) as DocumentType[]).filter((t) => !taken.has(t));
  });

  constructor() {
    // The route id is not known yet here, so start as "create"; enterEditMode drops these again.
    this.documents.push(documentGroup(this.fb, 'passport'));
    this.documents.push(documentGroup(this.fb, 'emirates_id'));

    // Switch to edit once the id is set; the route reuses the component per id.
    effect(() => {
      const id = this.id();
      if (!id) return;
      untracked(() => {
        enterEditMode(this.form);
        this.loadEmployee(id);
      });
    });

    // Documents and contacts are saved only where the user may add them; a disabled part does
    // not block saving and is not sent.
    effect(() => {
      const [documents, contacts] = [this.savesDocuments(), this.savesContacts()];
      untracked(() => {
        if (this.mode() === 'edit') return;
        setEnabled(this.documents, documents);
        setEnabled(this.contacts, contacts);
      });
    });

    // Default project: the one picked in the top bar, if the user may add employees there.
    effect(() => {
      const projects = this.editableProjects();
      untracked(() => {
        const control = this.form.controls.assignment.controls.project;
        if (this.mode() === 'edit' || control.value) return;
        const preferred = this.projectContext.selectedId();
        const pick =
          projects.find((p) => p.id === preferred) ?? (projects.length === 1 ? projects[0] : null);
        if (pick) control.setValue(pick.id);
      });
    });
  }

  private addsOnSome(permission: Permission): boolean {
    return this.editableProjects().some((p) => this.auth.can(permission, p.id));
  }

  /** On the chosen project; before one is chosen, on any the user can add to. */
  private addsHere(permission: Permission): boolean {
    const id = this.project();
    return id ? this.auth.can(permission, id) : this.addsOnSome(permission);
  }

  hasUnsavedChanges(): boolean {
    return !this.saved && this.form.dirty;
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  private loadEmployee(id: string): void {
    this.loading.set(true);
    this.gateway.get(id).subscribe({
      next: (e) => {
        this.employee.set(e);
        patchFromEmployee(this.form, e);
        if (!e.abilities.update) this.error.set('You can view this employee but not edit it.');
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.error.set(apiErrorMessage(err, 'Could not load this employee.'));
        this.loading.set(false);
      },
    });
  }

  protected readonly isTwoSided = isTwoSided;

  /** "Passport front" / "Passport back": the label used for upload errors and previews. */
  private copyLabel(type: DocumentType, side?: 'front' | 'back'): string {
    return side ? `${DOCUMENT_LABELS[type]} ${side}` : DOCUMENT_LABELS[type];
  }

  protected docLabel(type: DocumentType): string {
    return DOCUMENT_LABELS[type] ?? type;
  }

  // ---------------------------------------------------------------- arrays
  protected docGroups(): FormGroup[] {
    return this.documents.controls;
  }

  protected addDocument(type: DocumentType): void {
    this.documents.push(documentGroup(this.fb, type));
    setEnabled(this.documents, this.savesDocuments());
    this.documents.markAsDirty();
    this.arrays.update((v) => v + 1);
  }

  protected removeAt(array: FormArray, index: number): void {
    const wasPrimary = array === this.contacts && array.at(index).value.is_primary === true;
    array.removeAt(index);
    array.markAsDirty();
    if (wasPrimary && array.length > 0) array.at(0).patchValue({ is_primary: true });
    this.arrays.update((v) => v + 1);
  }

  protected addContact(): void {
    this.contacts.push(contactGroup(this.fb, this.contacts.length === 0));
    setEnabled(this.contacts, this.savesContacts());
    this.contacts.markAsDirty();
  }

  /** Exactly one primary contact. */
  protected setPrimary(index: number): void {
    this.contacts.controls.forEach((c, i) => c.patchValue({ is_primary: i === index }));
    this.contacts.markAsDirty();
  }

  // ---------------------------------------------------------------- submit
  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      this.error.set('Not saved yet: some fields need attention.');
      this.goToFirstInvalidStep();
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    const id = this.id();
    const request = id
      ? this.gateway.updateHr(id, hrPayload(this.form, 'edit'))
      : this.gateway.create(newEmployeePayload(this.form));
    request.subscribe({
      next: (e) => {
        this.saved = true;
        if (id) {
          this.finish(e, 'Changes saved');
          return;
        }
        this.uploading.set(true);
        this.uploadCopies(e.id).subscribe((failed) =>
          failed.length === 0
            ? this.finish(e, `${e.full_name} added`)
            : this.finish(
                e,
                `${e.full_name} added, but the ${failed.join(', ')} copy could not be uploaded. ` +
                  'Add it on the Documents tab.',
                true,
              ),
        );
      },
      error: (err: unknown) => {
        const fields = apiFieldErrors(err);
        const unmatched = applyServerErrors(this.form, fields, SERVER_FIELD_PATHS);
        this.error.set(
          unmatched[0] ??
            (Object.keys(fields).length
              ? 'Some fields need attention.'
              : apiErrorMessage(err, 'The employee could not be saved.')),
        );
        this.saving.set(false);
        this.goToFirstInvalidStep();
      },
    });
  }

  /**
   * Uploads the chosen copies onto the documents the API just created (one
   * request each, through the checked and logged files endpoint). Resolves with
   * the labels of the copies that failed; never errors.
   */
  private uploadCopies(employeeId: string): Observable<string[]> {
    const copies = documentCopies(this.form);
    if (copies.length === 0) return of([]);
    const failedAll = copies.map((c) => this.copyLabel(c.doc_type, c.side));
    return this.gateway.documents(employeeId).pipe(
      switchMap((docs) =>
        from(copies).pipe(
          concatMap((c) => {
            const doc = docs.find((d) => d.doc_type === c.doc_type);
            const label = this.copyLabel(c.doc_type, c.side);
            if (!doc) return of(label);
            return this.files
              .upload(c.file, {
                category: 'identity_document',
                employee: employeeId,
                record: doc.id,
                ...(c.side ? { side: c.side } : {}),
              })
              .pipe(
                last(),
                map(() => null),
                catchError(() => of(label)),
              );
          }),
          toArray(),
          map((results) => results.filter((r): r is string => r !== null)),
        ),
      ),
      catchError(() => of(failedAll)),
    );
  }

  private finish(e: Employee, message: string, long = false): void {
    this.uploading.set(false);
    this.snackBar.open(message, long ? 'OK' : undefined, { duration: long ? 10000 : 3000 });
    void this.router.navigate(['/employees', e.id]);
  }

  private goToFirstInvalidStep(): void {
    const stepper = this.stepper();
    if (!stepper) return;
    const create = this.mode() === 'create';
    const groups = [
      this.form.controls.personal,
      ...(create && this.documentsStep() ? [this.documents] : []),
      ...(create && this.contactsStep() ? [this.contacts] : []),
      this.form.controls.assignment,
    ];
    const index = groups.findIndex((g) => g.invalid);
    if (index >= 0) stepper.selectedIndex = index;
  }
}

/** Enables or disables a part only when that changes something. */
function setEnabled(control: AbstractControl, enabled: boolean): void {
  if (control.enabled === enabled) return;
  if (enabled) control.enable();
  else control.disable();
}
