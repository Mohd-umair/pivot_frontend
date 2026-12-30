import { ChangeDetectionStrategy, Component, Signal, computed, signal } from '@angular/core';
import { ICellRendererAngularComp } from 'ag-grid-angular';
import { ICellRendererParams } from 'ag-grid-community';

import { worksInOffice } from '../../../shared/employee/default-photo';
import { PersonPhoto } from '../../../shared/employee/person-photo';
import { EmployeeRow } from '../employees.models';

export interface NameCellParams {
  /** Small photos by employee id; they arrive after the rows. */
  readonly photos: Signal<Readonly<Record<string, string>>>;
}

type Params = ICellRendererParams<EmployeeRow> & NameCellParams;

/** Photo (or the default drawing) and name of one grid row; long names wrap. */
@Component({
  selector: 'app-employee-name-cell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PersonPhoto],
  template: `
    @if (row(); as r) {
      <app-person-photo [contract]="r.contract_type" [office]="office(r)" [photo]="photo()" />
      <span class="wrapped-text" [title]="r.full_name">{{ r.full_name }}</span>
    }
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: 10px;
      height: 100%;
    }
    app-person-photo {
      width: 36px;
      height: 36px;
    }
  `,
})
export class EmployeeNameCell implements ICellRendererAngularComp {
  private readonly params = signal<Params | null>(null);
  protected readonly row = computed(() => this.params()?.data);
  protected readonly office = worksInOffice;
  protected readonly photo = computed(() => this.params()?.photos()[this.row()?.id ?? '']);

  agInit(params: Params): void {
    this.params.set(params);
  }

  refresh(params: Params): boolean {
    this.params.set(params);
    return true;
  }
}
