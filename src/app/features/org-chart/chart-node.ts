import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

import { projectShort } from '../../shared/util/project-label';
import { ChartNode } from './chart-tree';
import { ChartView, boxId } from './chart-view';
import { PersonPhoto } from '../../shared/employee/person-photo';

/**
 * One box of the chart with everything under it; draws itself again for each
 * person below. The lines are borders of the empty space around the boxes:
 * a bar over parts that stand side by side, a line on the left of a column.
 */
@Component({
  selector: 'app-chart-node',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, PersonPhoto],
  host: { role: 'treeitem', '[attr.aria-expanded]': 'node().below ? open() : null' },
  template: `
    @let m = node().member;
    <div
      class="box"
      [id]="id()"
      [class.away]="away()"
      [class.aside]="node().aside"
      [class.found]="view.found() === m.id"
    >
      <button
        type="button"
        class="person"
        (click)="view.clicked.next(m)"
        [attr.aria-label]="m.person.full_name + ', ' + (m.person.position?.title ?? '')"
      >
        <app-person-photo
          [contract]="m.person.contract_type"
          [photo]="view.photos()[m.person.id]"
          [away]="away()"
        />
        <span class="text">
          <span class="name">{{ m.person.full_name }}</span>
          <span class="title">{{ m.person.position?.title }}</span>
          @if (away() || m.is_shared) {
            <span class="tags">
              @if (away()) {
                <span class="tag">On leave</span>
              }
              @if (m.is_shared) {
                <span class="tag">{{ home() }}</span>
              }
            </span>
          }
        </span>
      </button>
      @if (node().below; as below) {
        <button
          type="button"
          class="fold"
          (click)="view.toggle(m.id)"
          [attr.aria-label]="
            (open() ? 'Close' : 'Open') + ' the team of ' + m.person.full_name + ', ' + below
          "
        >
          {{ below }}
          <mat-icon aria-hidden="true">{{ open() ? 'expand_less' : 'expand_more' }}</mat-icon>
        </button>
      }
    </div>

    @if (node().below && open()) {
      <div role="group" class="team" [class.side]="!node().column">
        @for (part of node().parts; track part.key) {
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
      </div>
    }
  `,
  styleUrl: './chart-node.scss',
})
export class ChartNodeBox {
  protected readonly view = inject(ChartView);
  readonly node = input.required<ChartNode>();

  protected readonly id = computed(() => boxId(this.node().member.id));
  protected readonly open = computed(() => !this.view.closed().has(this.node().member.id));
  protected readonly away = computed(() => this.node().member.person.status === 'on_leave');
  protected readonly home = computed(() => projectShort(this.node().member.person.project));
}
