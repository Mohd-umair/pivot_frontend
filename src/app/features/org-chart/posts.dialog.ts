import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';

import { SelectSearch } from '../../shared/ui/select-search.directive';
import { countPosts } from './chart-tree';
import { OrgChart } from './org-chart.models';

export interface PostsDialogData {
  readonly chart: OrgChart;
  /** The package chosen on the page; null = all packages. */
  readonly package: string | null;
  /** The tower chosen on the page; null = the whole project. */
  readonly tower: string | null;
  /** Only those who change the chart are told who waits in Not placed yet. */
  readonly canEdit: boolean;
}

/**
 * The posts of the project by position: how many the chart has, how many are
 * filled and how many are vacant. For those who change the chart also how many
 * people of the project wait for a post, and how many posts nobody here can take.
 */
@Component({
  selector: 'app-posts-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatDialogModule, MatFormFieldModule, MatSelectModule, SelectSearch],
  template: `
    <h2 mat-dialog-title>Posts of {{ data.chart.project.code }}</h2>
    <mat-dialog-content>
      <p class="sum">
        <strong>{{ total().posts }}</strong> {{ total().posts === 1 ? 'post' : 'posts' }} on the
        chart: <strong>{{ total().filled }}</strong> filled,
        <strong>{{ total().vacant }}</strong> vacant.
      </p>
      @if (packages.length > 0) {
        <mat-form-field class="tower">
          <mat-label>Package</mat-label>
          <mat-select [value]="pack()" (valueChange)="pack.set($event); tower.set('')">
            <mat-option value="">All packages</mat-option>
            @for (p of packages; track p.id) {
              <mat-option [value]="p.id">{{ p.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      }
      @if (towers().length > 0) {
        <mat-form-field class="tower">
          <mat-label>Tower</mat-label>
          <mat-select [value]="tower()" (valueChange)="tower.set($event)">
            <mat-option value="">All towers</mat-option>
            @for (t of towers(); track t.id) {
              <mat-option [value]="t.id">{{ t.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      }
      @if (rows().length > 0) {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Posts by position
            </caption>
            <thead>
              <tr>
                <th scope="col">Position</th>
                <th scope="col" class="num">Posts</th>
                <th scope="col" class="num">Filled</th>
                <th scope="col" class="num">Vacant</th>
                @if (data.canEdit) {
                  <th scope="col" class="num">Not placed yet</th>
                  <th scope="col" class="num">To find</th>
                }
              </tr>
            </thead>
            <tbody>
              @for (r of rows(); track r.title) {
                <tr>
                  <td>{{ r.title }}</td>
                  <td class="num">{{ r.posts }}</td>
                  <td class="num">{{ r.filled }}</td>
                  <td class="num" [class.short]="r.vacant > 0">{{ r.vacant }}</td>
                  @if (data.canEdit) {
                    <td class="num">{{ r.waiting }}</td>
                    <td class="num" [class.short]="r.toFind > 0">{{ r.toFind }}</td>
                  }
                </tr>
              }
            </tbody>
          </table>
        </div>
        @if (data.canEdit) {
          <p class="note">
            Not placed yet: people of this project with that position who have no post on the chart.
            To find: vacant posts that none of them can take, so somebody must come from another
            project or be recruited.
          </p>
        }
      } @else {
        <p class="note">There are no posts here yet.</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>Close</button>
    </mat-dialog-actions>
  `,
  styles: `
    .sum {
      margin: 0 0 16px;
    }
    .tower {
      width: 280px;
      max-width: 100%;
      margin-right: 12px;
    }
    .note {
      margin: 12px 0 0;
      color: var(--app-label);
      font-size: 13px;
    }
    td.short {
      color: var(--mat-sys-error);
      font-weight: 600;
    }
  `,
})
export class PostsDialog {
  protected readonly data = inject<PostsDialogData>(MAT_DIALOG_DATA);

  /** Packages that have a post, or are still in use. */
  protected readonly packages = this.data.chart.packages.filter(
    (p) => p.is_active || this.data.chart.members.some((m) => m.package === p.id),
  );
  /** '' = all packages. */
  protected readonly pack = signal(
    this.packages.some((p) => p.id === this.data.package) ? (this.data.package ?? '') : '',
  );
  /** Towers that have a post, or are still in use; with a package chosen, only its towers. */
  protected readonly towers = computed(() =>
    this.data.chart.towers.filter(
      (t) =>
        (!this.pack() || t.package === this.pack()) &&
        (t.is_active || this.data.chart.members.some((m) => m.tower === t.id)),
    ),
  );
  /** '' = all towers. */
  protected readonly tower = signal(
    this.towers().some((t) => t.id === this.data.tower) ? (this.data.tower ?? '') : '',
  );

  protected readonly rows = computed(() => {
    const tower = this.tower();
    const pack = this.pack();
    return countPosts(
      this.data.chart.members.filter(
        (m) => (!tower || m.tower === tower) && (!pack || m.package === pack),
      ),
      this.data.chart.waiting,
    );
  });
  protected readonly total = computed(() => {
    const rows = this.rows();
    const sum = (key: 'posts' | 'filled' | 'vacant'): number =>
      rows.reduce((n, r) => n + r[key], 0);
    return { posts: sum('posts'), filled: sum('filled'), vacant: sum('vacant') };
  });
}
