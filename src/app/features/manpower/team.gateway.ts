import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiUrl } from '../../core/http/api-url';
import { TeamChoice, TeamDay, TeamOptions, TeamResult } from './team.models';

/** The signed-in foreman's own team (manpower.team). */
export abstract class TeamGateway {
  abstract options(): Observable<TeamOptions>;
  abstract day(project: string, date: string): Observable<TeamDay>;
  /** Adds people, or changes the zone and category of those already in the team. */
  abstract choose(choice: TeamChoice): Observable<TeamResult>;
  /** Sends the day to the engineer; it cannot be changed after that. */
  abstract send(project: string, date: string): Observable<void>;
  abstract remove(
    project: string,
    date: string,
    people: readonly string[],
    laterToo: boolean,
  ): Observable<void>;
}

interface Envelope<T> {
  readonly data: T;
}

@Injectable()
export class HttpTeamGateway extends TeamGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  options(): Observable<TeamOptions> {
    return this.http
      .get<Envelope<TeamOptions>>(this.url.to('manpower/team/options'))
      .pipe(map((r) => r.data));
  }

  day(project: string, date: string): Observable<TeamDay> {
    const params = new HttpParams().set('project', project).set('date', date);
    return this.http
      .get<Envelope<TeamDay>>(this.url.to('manpower/team'), { params })
      .pipe(map((r) => r.data));
  }

  choose(choice: TeamChoice): Observable<TeamResult> {
    return this.http
      .post<Envelope<TeamResult>>(this.url.to('manpower/team'), choice)
      .pipe(map((r) => r.data));
  }

  send(project: string, date: string): Observable<void> {
    return this.http
      .post<unknown>(this.url.to('manpower/team/send'), { project, date })
      .pipe(map(() => undefined));
  }

  remove(
    project: string,
    date: string,
    people: readonly string[],
    laterToo: boolean,
  ): Observable<void> {
    return this.http
      .delete<unknown>(this.url.to('manpower/team'), {
        body: { project, date, people, later_too: laterToo },
      })
      .pipe(map(() => undefined));
  }
}
