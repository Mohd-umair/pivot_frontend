import { FormBuilder, FormControl, FormGroup, Validators } from '@angular/forms';

import { DOC_NUMBER_PATTERN } from '../profile/document.dialog';
import { PHONE_PATTERN } from '../profile/contact.dialog';
import {
  ContactPayload,
  ContractType,
  DocumentPayload,
  DocumentType,
  Employee,
  EmployeeHrPayload,
  EmployeeStatus,
  NewEmployee,
  isTwoSided,
} from '../employees.models';
import { FileSide } from '../../../shared/files/files.models';
import { FieldErrorMessages } from '../../../shared/forms/field-error';

/** Same rule as the API (StoreEmployeeRequest). */
export const EMPLOYEE_NO_PATTERN = /^[A-Za-z0-9\-/]+$/;

/** Field messages for the employee number (see FieldError). */
export const EMPLOYEE_NO_ERRORS: FieldErrorMessages = {
  pattern: 'Use letters, digits, "-" or "/" only.',
};

/** API field -> form path, for mapping 422 errors onto the stepper's controls. */
export const SERVER_FIELD_PATHS: Readonly<Record<string, string>> = {
  employee_no: 'personal.employee_no',
  full_name: 'personal.full_name',
  contract_type: 'personal.contract_type',
  status: 'personal.status',
  date_of_birth: 'personal.date_of_birth',
  nationality: 'personal.nationality',
  blood_group: 'personal.blood_group',
  project: 'assignment.project',
  start_date: 'assignment.start_date',
  joining_date: 'assignment.joining_date',
  position: 'assignment.position',
  department: 'assignment.department',
  previous_engagement_note: 'assignment.previous_engagement_note',
  other_info: 'assignment.other_info',
};

export function buildEmployeeForm(fb: FormBuilder) {
  const f = fb.nonNullable;
  return f.group({
    personal: f.group({
      employee_no: [
        '',
        [Validators.required, Validators.maxLength(30), Validators.pattern(EMPLOYEE_NO_PATTERN)],
      ],
      full_name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(255)]],
      contract_type: ['LABOUR' as ContractType, Validators.required],
      status: ['active' as EmployeeStatus],
      date_of_birth: [''],
      nationality: [''],
      blood_group: [''],
    }),
    documents: f.array<FormGroup>([]),
    contacts: f.array<FormGroup>([]),
    assignment: f.group({
      project: ['', Validators.required],
      start_date: [''],
      joining_date: [''],
      position: [''],
      department: [''],
      previous_engagement_note: ['', Validators.maxLength(2000)],
      other_info: ['', Validators.maxLength(2000)],
    }),
  });
}

export type EmployeeForm = ReturnType<typeof buildEmployeeForm>;

/**
 * Edit mode: employee no is fixed; the project changes only through a transfer.
 * Documents and contacts are edited on the profile, so their (required) blank
 * rows are dropped: they are not on screen and would block saving.
 */
export function enterEditMode(form: EmployeeForm): void {
  form.controls.documents.clear();
  form.controls.contacts.clear();
  form.controls.personal.controls.employee_no.disable();
  form.controls.assignment.controls.project.disable();
  form.controls.assignment.controls.start_date.disable();
}

export function documentGroup(fb: FormBuilder, docType: DocumentType): FormGroup {
  return fb.nonNullable.group({
    doc_type: [docType, Validators.required],
    doc_number: [
      '',
      [
        Validators.required,
        Validators.minLength(3),
        Validators.maxLength(40),
        Validators.pattern(DOC_NUMBER_PATTERN),
      ],
    ],
    provider: ['', Validators.maxLength(150)],
    issue_date: [''],
    expiry_date: [''],
    // Scan of the document (the front of a two-sided one): uploaded right after the employee is created.
    copy: new FormControl<File | null>(null, Validators.required),
    // Back side, only for two-sided documents (passport).
    back_copy: new FormControl<File | null>(null, isTwoSided(docType) ? Validators.required : []),
  });
}

/** The chosen copies (front, then back) per document type, in form order. */
export function documentCopies(
  form: EmployeeForm,
): { doc_type: DocumentType; file: File; side?: FileSide }[] {
  if (form.controls.documents.disabled) return [];
  return form.controls.documents.controls.flatMap((g) => {
    const docType = g.controls['doc_type'].value as DocumentType;
    const front = g.controls['copy'].value as File | null;
    const back = g.controls['back_copy'].value as File | null;
    if (!isTwoSided(docType)) return front ? [{ doc_type: docType, file: front }] : [];
    return [
      ...(front ? [{ doc_type: docType, file: front, side: 'front' as const }] : []),
      ...(back ? [{ doc_type: docType, file: back, side: 'back' as const }] : []),
    ];
  });
}

export function isRequiredDocument(docType: DocumentType): boolean {
  return docType === 'passport' || docType === 'emirates_id';
}

export function contactGroup(fb: FormBuilder, primary: boolean): FormGroup {
  return fb.nonNullable.group({
    contact_name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(150)]],
    relationship: ['', Validators.maxLength(50)],
    phone: ['', [Validators.required, Validators.pattern(PHONE_PATTERN)]],
    alt_phone: ['', Validators.pattern(PHONE_PATTERN)],
    is_primary: [primary],
  });
}

const orNull = (v: string): string | null => (v.trim() === '' ? null : v.trim());

/** Collapses runs of spaces, as the API and the HR import do. */
export function cleanName(v: string): string {
  return v.trim().replace(/\s+/g, ' ');
}

export function hrPayload(form: EmployeeForm, mode: 'create' | 'edit'): EmployeeHrPayload {
  const p = form.controls.personal.getRawValue();
  const a = form.controls.assignment.getRawValue();
  return {
    full_name: cleanName(p.full_name),
    contract_type: p.contract_type,
    ...(mode === 'edit' ? { status: p.status } : {}),
    date_of_birth: orNull(p.date_of_birth),
    nationality: orNull(p.nationality),
    blood_group: orNull(p.blood_group),
    joining_date: orNull(a.joining_date),
    position: orNull(a.position),
    department: orNull(a.department),
    previous_engagement_note: orNull(a.previous_engagement_note),
    other_info: orNull(a.other_info),
  };
}

export function newEmployeePayload(form: EmployeeForm): NewEmployee {
  const a = form.controls.assignment.getRawValue();
  const documents = form.controls.documents.getRawValue() as Record<string, string>[];
  const contacts = form.controls.contacts.getRawValue() as (Record<string, string> & {
    is_primary: boolean;
  })[];
  return {
    ...hrPayload(form, 'create'),
    employee_no: form.controls.personal.getRawValue().employee_no.trim(),
    project: a.project,
    start_date: orNull(a.start_date),
    // A disabled part is one the user may not add on this project.
    documents: (form.controls.documents.disabled ? [] : documents).map((d): DocumentPayload => ({
      doc_type: d['doc_type'] as DocumentType,
      doc_number: d['doc_number'].trim(),
      provider: orNull(d['provider']),
      issue_date: orNull(d['issue_date']),
      expiry_date: orNull(d['expiry_date']),
    })),
    contacts: (form.controls.contacts.disabled ? [] : contacts).map((c): ContactPayload => ({
      contact_name: cleanName(c['contact_name']),
      relationship: orNull(c['relationship']),
      phone: c['phone'].trim(),
      alt_phone: orNull(c['alt_phone']),
      is_primary: c.is_primary,
    })),
  };
}

/** Loads an employee into the edit form. */
export function patchFromEmployee(form: EmployeeForm, e: Employee): void {
  form.controls.personal.patchValue({
    employee_no: e.employee_no,
    full_name: e.full_name,
    contract_type: e.contract_type,
    status: e.status,
    date_of_birth: e.date_of_birth ?? '',
    nationality: e.nationality?.code ?? '',
    blood_group: e.blood_group ?? '',
  });
  form.controls.assignment.patchValue({
    project: e.project?.id ?? '',
    joining_date: e.joining_date ?? '',
    position: e.position?.id ?? '',
    department: e.department?.id ?? '',
    previous_engagement_note: e.previous_engagement_note ?? '',
    other_info: e.other_info ?? '',
  });
  form.markAsPristine();
}
