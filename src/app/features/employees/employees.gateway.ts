import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiUrl } from '../../core/http/api-url';
import {
  Assignment,
  ContactPayload,
  DocumentPayload,
  EmergencyContact,
  Employee,
  EmployeeHrPayload,
  EmployeeOptions,
  EmployeeQuery,
  EmployeeFilters,
  EmployeeRow,
  EmployeeSummary,
  HistoryEntry,
  IdentityDocument,
  NewEmployee,
  Paged,
  TransferPayload,
} from './employees.models';

/** Port for the employees API (bound in app.config.ts); pages never touch HttpClient. */
export abstract class EmployeesGateway {
  abstract list(query: EmployeeQuery): Observable<Paged<EmployeeRow>>;
  /** Small photos (data: URIs) by employee id, for at most one page of the list. */
  abstract photos(ids: readonly string[]): Observable<Readonly<Record<string, string>>>;
  /** Counts for the same filters as the list. */
  abstract summary(filters: EmployeeFilters): Observable<EmployeeSummary>;
  abstract options(): Observable<EmployeeOptions>;
  abstract get(id: string): Observable<Employee>;
  abstract create(employee: NewEmployee): Observable<Employee>;
  abstract updateHr(id: string, hr: Partial<EmployeeHrPayload>): Observable<Employee>;
  abstract remove(id: string): Observable<void>;

  abstract documents(id: string): Observable<readonly IdentityDocument[]>;
  abstract addDocument(id: string, doc: DocumentPayload): Observable<IdentityDocument>;
  abstract updateDocument(
    id: string,
    docId: string,
    doc: Partial<DocumentPayload>,
  ): Observable<IdentityDocument>;
  abstract removeDocument(id: string, docId: string): Observable<void>;
  /** Full number; the API logs every call. */
  abstract revealDocument(id: string, docId: string): Observable<string>;

  abstract contacts(id: string): Observable<readonly EmergencyContact[]>;
  abstract addContact(id: string, contact: ContactPayload): Observable<EmergencyContact>;
  abstract updateContact(
    id: string,
    contactId: string,
    contact: Partial<ContactPayload>,
  ): Observable<EmergencyContact>;
  abstract removeContact(id: string, contactId: string): Observable<void>;

  abstract assignments(id: string): Observable<readonly Assignment[]>;
  abstract transfer(id: string, transfer: TransferPayload): Observable<Assignment>;
  abstract bulkTransfer(
    ids: readonly string[],
    transfer: TransferPayload,
  ): Observable<{ transferred: number; unchanged: number }>;

  abstract history(id: string, page: number): Observable<Paged<HistoryEntry>>;
}

/** Query -> HTTP params. Arrays use Laravel's `key[]=` form; empty values are left out. */
export function employeeQueryParams(query: Partial<EmployeeQuery>): HttpParams {
  let params = new HttpParams();
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) {
      for (const item of value as unknown[]) params = params.append(`${key}[]`, String(item));
    } else if (value !== null && value !== undefined && value !== '') {
      params = params.set(key, String(value));
    }
  }
  return params;
}

interface Envelope<T> {
  readonly data: T;
}

@Injectable()
export class HttpEmployeesGateway extends EmployeesGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  list(query: EmployeeQuery): Observable<Paged<EmployeeRow>> {
    const params = employeeQueryParams({ ...query, search: query.search.trim() });
    return this.http.get<Paged<EmployeeRow>>(this.url.to('employees'), { params });
  }
  photos(ids: readonly string[]): Observable<Readonly<Record<string, string>>> {
    let params = new HttpParams();
    for (const id of ids) params = params.append('people[]', id);
    return this.data(this.http.get(this.url.to('employees/photos'), { params }));
  }
  summary(filters: EmployeeFilters): Observable<EmployeeSummary> {
    const params = employeeQueryParams({ ...filters, search: filters.search.trim() });
    return this.data<EmployeeSummary>(this.http.get(this.url.to('employees/summary'), { params }));
  }
  options(): Observable<EmployeeOptions> {
    return this.data<EmployeeOptions>(this.http.get(this.url.to('employees/options')));
  }
  get(id: string): Observable<Employee> {
    return this.data<Employee>(this.http.get(this.path(id)));
  }
  create(employee: NewEmployee): Observable<Employee> {
    return this.data<Employee>(this.http.post(this.url.to('employees'), employee));
  }
  updateHr(id: string, hr: Partial<EmployeeHrPayload>): Observable<Employee> {
    return this.data<Employee>(this.http.patch(`${this.path(id)}/hr`, hr));
  }
  remove(id: string): Observable<void> {
    return this.http.delete(this.path(id)).pipe(map(() => undefined));
  }

  documents(id: string): Observable<readonly IdentityDocument[]> {
    return this.data<IdentityDocument[]>(this.http.get(`${this.path(id)}/documents`));
  }
  addDocument(id: string, doc: DocumentPayload): Observable<IdentityDocument> {
    return this.data<IdentityDocument>(this.http.post(`${this.path(id)}/documents`, doc));
  }
  updateDocument(
    id: string,
    docId: string,
    doc: Partial<DocumentPayload>,
  ): Observable<IdentityDocument> {
    return this.data<IdentityDocument>(this.http.patch(this.docPath(id, docId), doc));
  }
  removeDocument(id: string, docId: string): Observable<void> {
    return this.http.delete(this.docPath(id, docId)).pipe(map(() => undefined));
  }
  revealDocument(id: string, docId: string): Observable<string> {
    return this.data<{ doc_number: string }>(
      this.http.post(`${this.docPath(id, docId)}/reveal`, {}),
    ).pipe(map((d) => d.doc_number));
  }

  contacts(id: string): Observable<readonly EmergencyContact[]> {
    return this.data<EmergencyContact[]>(this.http.get(`${this.path(id)}/emergency-contacts`));
  }
  addContact(id: string, contact: ContactPayload): Observable<EmergencyContact> {
    return this.data<EmergencyContact>(
      this.http.post(`${this.path(id)}/emergency-contacts`, contact),
    );
  }
  updateContact(
    id: string,
    contactId: string,
    contact: Partial<ContactPayload>,
  ): Observable<EmergencyContact> {
    return this.data<EmergencyContact>(this.http.patch(this.contactPath(id, contactId), contact));
  }
  removeContact(id: string, contactId: string): Observable<void> {
    return this.http.delete(this.contactPath(id, contactId)).pipe(map(() => undefined));
  }

  assignments(id: string): Observable<readonly Assignment[]> {
    return this.data<Assignment[]>(this.http.get(`${this.path(id)}/assignments`));
  }
  transfer(id: string, transfer: TransferPayload): Observable<Assignment> {
    return this.data<Assignment>(this.http.post(`${this.path(id)}/assignments`, transfer));
  }
  bulkTransfer(
    ids: readonly string[],
    transfer: TransferPayload,
  ): Observable<{ transferred: number; unchanged: number }> {
    return this.data<{ transferred: number; unchanged: number }>(
      this.http.post(this.url.to('employees/transfers'), { ...transfer, employees: ids }),
    );
  }

  history(id: string, page: number): Observable<Paged<HistoryEntry>> {
    const params = new HttpParams().set('page', page).set('per_page', 25);
    return this.http.get<Paged<HistoryEntry>>(`${this.path(id)}/history`, { params });
  }

  private data<T>(request: Observable<unknown>): Observable<T> {
    return request.pipe(map((r) => (r as Envelope<T>).data));
  }
  private path(id: string): string {
    return this.url.to(`employees/${encodeURIComponent(id)}`);
  }
  private docPath(id: string, docId: string): string {
    return `${this.path(id)}/documents/${encodeURIComponent(docId)}`;
  }
  private contactPath(id: string, contactId: string): string {
    return `${this.path(id)}/emergency-contacts/${encodeURIComponent(contactId)}`;
  }
}
