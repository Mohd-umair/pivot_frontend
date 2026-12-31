import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiUrl } from '../../core/http/api-url';
import { Project } from '../../core/project/project.models';
import {
  Candidates,
  ChartImport,
  ChartPerson,
  ChartPosition,
  ChartSetup,
  Designation,
  Need,
  OrgChart,
  PartPayload,
  PlacePayload,
  PostPayload,
  RequirementSaved,
  RequirementScope,
  StaffRequirement,
  StructureBox,
} from './org-chart.models';

export type PartKind = 'packages' | 'towers' | 'sections';

/** The organisation chart of a project, and its packages, towers and departments. */
export abstract class OrgChartGateway {
  /** The projects whose chart the user may open. */
  abstract projects(): Observable<readonly Project[]>;
  abstract chart(project: string): Observable<OrgChart>;
  /**
   * The standard structure as boxes of a chart. With a project its own people and posts are
   * counted; with null those of every project whose chart the user may open.
   */
  abstract structure(project: string | null): Observable<readonly StructureBox[]>;
  /** Small photos by employee id; at most PHOTOS_AT_ONCE people in one call. */
  abstract photos(
    project: string,
    people: readonly string[],
  ): Observable<Readonly<Record<string, string>>>;
  /** People of other projects who can be added to this chart too. */
  abstract findPeople(project: string, search: string): Observable<readonly ChartPerson[]>;
  /** People of the whole company who could take this vacant post (org-chart.candidates.view). */
  abstract candidates(
    project: string,
    post: string,
    search: string,
    others: boolean,
  ): Observable<Candidates>;
  abstract place(payload: PlacePayload): Observable<void>;
  /** The designations a post can have. */
  abstract positions(): Observable<readonly ChartPosition[]>;
  /** A vacant post: adds one (or `count` of the same) when id is null. */
  abstract savePost(id: string | null, payload: PostPayload): Observable<void>;
  /** The person leaves the post; the post stays, vacant. */
  abstract vacate(member: string): Observable<void>;
  /** The post goes off the chart, with whoever is in it. */
  abstract remove(member: string): Observable<void>;
  /** The people of the project with their managers, as the upload reads them. */
  abstract list(project: string): Observable<Blob>;
  /** save = false only checks the file. */
  abstract import(project: string, file: File, save: boolean): Observable<ChartImport>;
  abstract setup(project: string): Observable<ChartSetup>;
  /** Adds one when id is null. */
  abstract savePart(kind: PartKind, id: string | null, payload: PartPayload): Observable<void>;
  abstract deletePart(kind: PartKind, id: string): Observable<void>;
  abstract designations(): Observable<readonly Designation[]>;
  abstract showDesignation(id: string, show: boolean | null): Observable<void>;
  /** The standard structure: under which designation this one normally works; null = nobody. */
  abstract worksUnder(id: string, under: string | null): Observable<void>;
  /** Fills in the structure from the sample chart where nobody chose yet. Emits how many lines it filled. */
  abstract draftStructure(): Observable<number>;
  /** `pack`: the id of a package, 'none' for the posts in no package, null for the whole project. */
  abstract requirement(project: string, pack?: RequirementScope): Observable<StaffRequirement>;
  /** Only the designations whose number changed. */
  abstract saveRequirement(
    project: string,
    needs: readonly Need[],
    pack?: RequirementScope,
  ): Observable<RequirementSaved>;
}

export const PHOTOS_AT_ONCE = 40;

interface Envelope<T> {
  readonly data: T;
}

@Injectable()
export class HttpOrgChartGateway extends OrgChartGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  projects(): Observable<readonly Project[]> {
    return this.get('projects');
  }

  chart(project: string): Observable<OrgChart> {
    return this.get('', new HttpParams().set('project', project));
  }

  structure(project: string | null): Observable<readonly StructureBox[]> {
    return this.get('structure', project ? new HttpParams().set('project', project) : undefined);
  }

  photos(project: string, people: readonly string[]): Observable<Readonly<Record<string, string>>> {
    let params = new HttpParams().set('project', project);
    for (const id of people) params = params.append('people[]', id);
    return this.get('photos', params);
  }

  findPeople(project: string, search: string): Observable<readonly ChartPerson[]> {
    return this.get('people', new HttpParams().set('project', project).set('search', search));
  }

  candidates(
    project: string,
    post: string,
    search: string,
    others: boolean,
  ): Observable<Candidates> {
    return this.get(
      'candidates',
      new HttpParams()
        .set('project', project)
        .set('post', post)
        .set('search', search)
        .set('others', others ? '1' : '0'),
    );
  }

  place(payload: PlacePayload): Observable<void> {
    return this.http.post<unknown>(this.to('members'), payload).pipe(map(() => undefined));
  }

  savePost(id: string | null, payload: PostPayload): Observable<void> {
    const request = id
      ? this.http.put<unknown>(this.one('posts', id), payload)
      : this.http.post<unknown>(this.to('posts'), payload);
    return request.pipe(map(() => undefined));
  }

  positions(): Observable<readonly ChartPosition[]> {
    return this.get('positions');
  }

  vacate(member: string): Observable<void> {
    return this.http
      .delete<unknown>(`${this.one('members', member)}/person`)
      .pipe(map(() => undefined));
  }

  remove(member: string): Observable<void> {
    return this.http.delete<unknown>(this.one('members', member)).pipe(map(() => undefined));
  }

  list(project: string): Observable<Blob> {
    return this.http.get(this.to('list.xlsx'), {
      params: new HttpParams().set('project', project),
      responseType: 'blob',
    });
  }

  import(project: string, file: File, save: boolean): Observable<ChartImport> {
    const body = new FormData();
    body.set('project', project);
    body.set('file', file);
    body.set('save', save ? '1' : '0');
    return this.http.post<Envelope<ChartImport>>(this.to('import'), body).pipe(map((r) => r.data));
  }

  setup(project: string): Observable<ChartSetup> {
    return this.get('setup', new HttpParams().set('project', project));
  }

  savePart(kind: PartKind, id: string | null, payload: PartPayload): Observable<void> {
    const request = id
      ? this.http.put<unknown>(this.one(kind, id), payload)
      : this.http.post<unknown>(this.to(kind), payload);
    return request.pipe(map(() => undefined));
  }

  deletePart(kind: PartKind, id: string): Observable<void> {
    return this.http.delete<unknown>(this.one(kind, id)).pipe(map(() => undefined));
  }

  designations(): Observable<readonly Designation[]> {
    return this.get('designations');
  }

  showDesignation(id: string, show: boolean | null): Observable<void> {
    return this.http
      .put<unknown>(this.one('designations', id), { show_on_chart: show })
      .pipe(map(() => undefined));
  }

  worksUnder(id: string, under: string | null): Observable<void> {
    return this.http
      .put<unknown>(this.one('designations', id), { works_under: under })
      .pipe(map(() => undefined));
  }

  draftStructure(): Observable<number> {
    return this.http
      .post<Envelope<{ filled: number }>>(this.to('designations/draft'), {})
      .pipe(map((r) => r.data.filled));
  }

  requirement(project: string, pack: RequirementScope = null): Observable<StaffRequirement> {
    const params = new HttpParams().set('project', project);
    return this.get('requirement', pack === null ? params : params.set('package', pack));
  }

  saveRequirement(
    project: string,
    needs: readonly Need[],
    pack: RequirementScope = null,
  ): Observable<RequirementSaved> {
    return this.http
      .put<Envelope<RequirementSaved>>(this.to('requirement'), {
        project,
        needs,
        ...(pack === null ? {} : { package: pack }),
      })
      .pipe(map((r) => r.data));
  }

  private get<T>(path: string, params?: HttpParams): Observable<T> {
    return this.http.get<Envelope<T>>(this.to(path), { params }).pipe(map((r) => r.data));
  }

  private one(list: string, id: string): string {
    return this.to(`${list}/${encodeURIComponent(id)}`);
  }

  private to(path: string): string {
    return this.url.to(path ? `org-chart/${path}` : 'org-chart');
  }
}
