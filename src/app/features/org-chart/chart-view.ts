import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';

import { ChartMember } from './org-chart.models';

/** What all boxes of one chart share: closed parts, photos and the person just found. */
@Injectable()
export class ChartView {
  readonly closed = signal<ReadonlySet<string>>(new Set());
  /** By employee id. They arrive after the chart. */
  readonly photos = signal<Readonly<Record<string, string>>>({});
  readonly found = signal<string | null>(null);
  /** While a box is dragged: the box itself, and the box it would be dropped on. */
  readonly dragged = signal<string | null>(null);
  readonly dropAt = signal<string | null>(null);
  readonly clicked = new Subject<ChartMember>();

  toggle(id: string): void {
    this.closed.update((ids) => {
      const next = new Set(ids);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }
}

/** The box of a member in the page, for scrolling to it. */
export const boxId = (member: string): string => `chart-box-${member}`;
