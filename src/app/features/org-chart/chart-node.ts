import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

import { worksInOffice } from '../../shared/employee/default-photo';
import { PersonPhoto } from '../../shared/employee/person-photo';
import { projectShort } from '../../shared/util/project-label';
import { ChartNode } from './chart-tree';
import { ChartView, boxId } from './chart-view';
import { ChartMember, ChartPerson, boxName } from './org-chart.models';

/**
 * One box of the chart with everything under it; draws itself again for each
 * box below. The lines are borders of the empty space around the boxes:
 * a bar over parts that stand side by side, a line on the left of a column.
 * People who lead together stand in one row with a bar above and below them.
 * A team with more than one row of parts is drawn as bands under each other,
 * on a line that runs down their left side.
 */
@Component({
  selector: 'app-chart-node',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, NgTemplateOutlet, PersonPhoto],
  host: { role: 'treeitem', '[attr.aria-expanded]': 'node().below ? open() : null' },
  template: `
    <div
      class="heads"
      [class.joint]="node().partners.length > 0"
      [style.--heads]="node().partners.length + 1"
      [class.top]="!node().member.reports_to"
      [class.led]="shown()"
    >
      <ng-container
        *ngTemplateOutlet="box; context: { $implicit: node().member, aside: node().aside }"
      />
      @for (p of node().partners; track p.member.id) {
        <ng-container *ngTemplateOutlet="box; context: { $implicit: p.member, aside: p.aside }" />
      }
    </div>

    <ng-template #box let-m let-aside="aside">
      <div
        class="box"
        [id]="id(m)"
        [class.away]="m.person?.status === 'on_leave'"
        [class.vacant]="!m.person && !m.designation"
        [class.designation]="!!m.designation"
        [attr.data-tone]="m.designation?.tone"
        [class.aside]="aside"
        [class.found]="view.found() === m.id"
        [class.drop]="view.dropAt() === m.id"
        [class.dragged]="view.dragged() === m.id"
      >
        <button
          type="button"
          class="person"
          (click)="view.clicked.next(m)"
          [attr.aria-label]="label(m)"
        >
          @if (m.person; as person) {
            <app-person-photo
              [contract]="person.contract_type"
              [office]="office(person)"
              [photo]="view.photos()[person.id]"
              [away]="person.status === 'on_leave'"
            />
            <span class="text">
              <span class="name">{{ person.full_name }}</span>
              <span class="title">{{ person.position?.title }}</span>
              @if (person.status === 'on_leave' || m.is_shared) {
                <span class="tags">
                  @if (person.status === 'on_leave') {
                    <span class="tag">On leave</span>
                  }
                  @if (m.is_shared) {
                    <span class="tag">{{ home(person) }}</span>
                  }
                </span>
              }
            </span>
          } @else if (m.designation; as d) {
            <span class="seat" aria-hidden="true"><mat-icon>badge</mat-icon></span>
            <span class="text">
              <span class="name">{{ m.post }}</span>
              @if (d.line) {
                <span class="title">{{ d.line }}</span>
              }
              @if (d.tags.length > 0) {
                <span class="tags">
                  @for (tag of d.tags; track tag) {
                    <span class="tag">{{ tag }}</span>
                  }
                </span>
              }
            </span>
          } @else {
            <span class="seat" aria-hidden="true"><mat-icon>person_outline</mat-icon></span>
            <span class="text">
              <span class="name">{{ m.post }}</span>
              @if (ownName(m); as position) {
                <span class="title">{{ position }}</span>
              }
              @if (m.was; as name) {
                <span class="title">Was {{ name }}</span>
              }
              <span class="tags"><span class="tag">Vacant</span></span>
            </span>
          }
        </button>
        @if (m === node().member && node().below; as below) {
          <button
            type="button"
            class="fold"
            (click)="view.toggle(m.id)"
            [attr.aria-label]="
              (open() ? 'Close' : 'Open') + ' the team of ' + name(m) + ', ' + below
            "
          >
            {{ below }}
            <mat-icon aria-hidden="true">{{ open() ? 'expand_less' : 'expand_more' }}</mat-icon>
          </button>
        }
      </div>
    </ng-template>

    @if (shown()) {
      @if (node().rows.length > 1) {
        <div role="group" class="team bands">
          @for (row of node().rows; track row[0].key) {
            <div class="band">
              <ng-container *ngTemplateOutlet="parts; context: { $implicit: row }" />
            </div>
          }
        </div>
      } @else {
        <div role="group" class="team" [class.side]="!node().column">
          <ng-container *ngTemplateOutlet="parts; context: { $implicit: node().parts }" />
        </div>
      }
    }

    <ng-template #parts let-list>
      @for (part of list; track part.key) {
        @if (part.title) {
          <div class="item">
            <section class="block" [attr.data-tone]="part.tone">
              <h3 class="block-title">
                {{ part.title }} <span class="count">{{ part.people }}</span>
              </h3>
              <div class="inner" [class.side]="!node().column">
                @for (column of part.columns; track column[0].member.id) {
                  <div class="item" [class.list]="node().column || column.length > 1">
                    @for (child of column; track child.member.id) {
                      <app-chart-node [node]="child" />
                    }
                  </div>
                }
              </div>
            </section>
          </div>
        } @else {
          @for (column of part.columns; track column[0].member.id) {
            <div class="item" [class.list]="node().column || column.length > 1">
              @for (child of column; track child.member.id) {
                <app-chart-node [node]="child" />
              }
            </div>
          }
        }
      }
    </ng-template>
  `,
  styleUrl: './chart-node.scss',
})
export class ChartNodeBox {
  protected readonly view = inject(ChartView);
  readonly node = input.required<ChartNode>();

  protected readonly open = computed(() => !this.view.closed().has(this.node().member.id));
  /** The team is on the screen. */
  protected readonly shown = computed(() => this.node().below > 0 && this.open());

  protected readonly id = (m: ChartMember): string => boxId(m.id);
  protected readonly name = boxName;
  protected readonly office = worksInOffice;
  protected readonly home = (person: ChartPerson): string => projectShort(person.project);
  /** The position of a vacant post, when its own name says something else. */
  protected readonly ownName = (m: ChartMember): string | null =>
    m.post_name && m.position && m.position.title.toLowerCase() !== m.post_name.toLowerCase()
      ? m.position.title
      : null;

  protected label(m: ChartMember): string {
    if (m.designation)
      return [m.post, m.designation.line, ...m.designation.tags].filter(Boolean).join(', ');
    return m.person
      ? `${m.person.full_name}, ${m.person.position?.title ?? ''}`
      : `Vacant post, ${m.post ?? ''}`;
  }
}
