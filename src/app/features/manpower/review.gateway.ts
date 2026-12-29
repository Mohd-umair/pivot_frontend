import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiUrl } from '../../core/http/api-url';
import { Project } from '../../core/project/project.models';
import { NewCorrection, ProblemsOfDay, TeamDetail, TeamsOfDay } from './review.models';

/** The engineer's approvals (manpower.approve) and the timekeeper's problems (manpower.correct). */
export abstract class ReviewGateway {
  abstract approvalProjects(): Observable<readonly Project[]>;
  /** project null = every project the user may approve. */
  abstract teams(date: string, project: string | null): Observable<TeamsOfDay>;
  abstract team(id: string): Observable<TeamDetail>;
  abstract decide(
    id: string,
    decision: 'approve' | 'return',
    note: string | null,
  ): Observable<TeamDetail>;

  abstract problemProjects(): Observable<readonly Project[]>;
  abstract problems(project: string, date: string): Observable<ProblemsOfDay>;
  abstract settle(correction: NewCorrection): Observable<void>;
  abstract takeBack(id: string): Observable<void>;
}

interface Envelope<T> {
  readonly data: T;
}

@Injectable()
export class HttpReviewGateway extends ReviewGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  approvalProjects(): Observable<readonly Project[]> {
    return this.projects('approvals');
  }

  teams(date: string, project: string | null): Observable<TeamsOfDay> {
    let params = new HttpParams().set('date', date);
    if (project) params = params.set('project', project);
    return this.http
      .get<Envelope<TeamsOfDay>>(this.url.to('manpower/approvals'), { params })
      .pipe(map((r) => r.data));
  }

  team(id: string): Observable<TeamDetail> {
    return this.http
      .get<Envelope<TeamDetail>>(this.url.to(`manpower/approvals/${id}`))
      .pipe(map((r) => r.data));
  }

  decide(id: string, decision: 'approve' | 'return', note: string | null): Observable<TeamDetail> {
    return this.http
      .post<Envelope<TeamDetail>>(this.url.to(`manpower/approvals/${id}`), { decision, note })
      .pipe(map((r) => r.data));
  }

  problemProjects(): Observable<readonly Project[]> {
    return this.projects('problems');
  }

  problems(project: string, date: string): Observable<ProblemsOfDay> {
    const params = new HttpParams().set('project', project).set('date', date);
    return this.http
      .get<Envelope<ProblemsOfDay>>(this.url.to('manpower/problems'), { params })
      .pipe(map((r) => r.data));
  }

  settle(correction: NewCorrection): Observable<void> {
    return this.http
      .post<unknown>(this.url.to('manpower/problems'), correction)
      .pipe(map(() => undefined));
  }

  takeBack(id: string): Observable<void> {
    return this.http
      .delete<unknown>(this.url.to(`manpower/problems/${id}`))
      .pipe(map(() => undefined));
  }

  private projects(page: 'approvals' | 'problems'): Observable<readonly Project[]> {
    return this.http
      .get<Envelope<{ projects: readonly Project[] }>>(this.url.to(`manpower/${page}/options`))
      .pipe(map((r) => r.data.projects));
  }
}
