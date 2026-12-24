import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { SelectSearch } from '../../../shared/ui/select-search.directive';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AgGridAngular } from 'ag-grid-angular';
import {
  CellClickedEvent,
  CellKeyDownEvent,
  CellStyleModule,
  ColDef,
  ColumnApiModule,
  FullWidthCellKeyDownEvent,
  GridApi,
  GridOptions,
  GridReadyEvent,
  IDatasource,
  ICellRendererParams,
  IGetRowsParams,
  InfiniteRowModelModule,
  ModuleRegistry,
  RowSelectionModule,
  RowSelectionOptions,
  themeQuartz,
} from 'ag-grid-community';
import { catchError, debounceTime, distinctUntilChanged, of } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { ProjectContextService } from '../../../core/project/project-context.service';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { CountCard, CountCards } from '../../../shared/ui/count-cards';
import { PageHeader } from '../../../shared/ui/page-header';
import { confirmAction } from '../../../shared/ui/confirm.dialog';
import { promptText } from '../../../shared/ui/prompt.dialog';
import { ComplianceStatus } from '../../../shared/ui/status-pill';
import { displayDate } from '../../../shared/util/dates';
import { EmployeesGateway } from '../employees.gateway';
import {
  COMPLIANCE_LABELS,
  CONTRACT_LABELS,
  ContractType,
  EMPTY_OPTIONS,
  EmployeeFilters,
  EmployeeRow,
  EmployeeStatus,
  EmployeeSummary,
  NO_FILTERS,
  STATUS_LABELS,
} from '../employees.models';
import { ComplianceCell, EmployeeStatusCell } from '../ui/employee-badges';
import { TransferDialog, TransferDialogData, TransferDialogResult } from '../ui/transfer.dialog';
import { ProjectLabelPipe, projectLabel, projectShort } from '../../../shared/util/project-label';
import {
  GridSort,
  SORTABLE_COLUMNS,
  SavedView,
  SavedViewsStore,
  activeFilterCount,
  blockToPage,
  toApiSort,
} from './employee-grid';
import { EmployeeRowActions, RowActionsParams } from './employee-row-actions';
import { ReportDownloads } from '../../reports/report-downloads';

// Community modules only (no Enterprise licence): the infinite row model
// pages, sorts and filters on the server.
ModuleRegistry.registerModules([
  InfiniteRowModelModule,
  RowSelectionModule,
  ColumnApiModule,
  CellStyleModule,
]);

const PAGE_SIZE = 50;
const ACTIONS_COL = 'actions';

/** Cells that open the profile on click/Enter: not the checkbox or actions column. */
function opensProfile(colId: string): boolean {
  return !colId.startsWith('ag-Grid-') && colId !== ACTIONS_COL;
}

/** Only columns the API can sort on are sortable. */
function withServerSort(columns: ColDef<EmployeeRow>[]): ColDef<EmployeeRow>[] {
  return columns.map((c) => ({ ...c, sortable: !!c.colId && c.colId in SORTABLE_COLUMNS }));
}

/** Text on up to three lines; the full text shows when the mouse rests on it. */
function wrappedText(params: ICellRendererParams<EmployeeRow, string>): HTMLElement {
  const text = params.value ?? '';
  const el = document.createElement('span');
  el.className = 'wrapped-text';
  el.textContent = text;
  el.title = text;
  return el;
}

interface FilterChip {
  readonly key: keyof Omit<EmployeeFilters, 'search'>;
  readonly value: string;
  readonly label: string;
}

/**
 * Employee list. AG Grid Community has no server-side row model, so this
 * uses the infinite row model: every block of 50 rows is one API page, and
 * sorting/filtering happen in SQL (ProjectScope keeps rows in the user's projects).
 */
@Component({
  selector: 'app-employees-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ProjectLabelPipe,
    AgGridAngular,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatChipsModule,
    MatDividerModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatMenuModule,
    MatProgressBarModule,
    MatSelectModule,
    SelectSearch,
    MatTooltipModule,
    CountCards,
    PageHeader,
  ],
  templateUrl: './employees.page.html',
  styleUrls: ['../../admin/admin.scss', './employees.page.scss'],
})
export class EmployeesPage {
  private readonly gateway = inject(EmployeesGateway);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);
  private readonly projectContext = inject(ProjectContextService);
  protected readonly auth = inject(AuthService);
  protected readonly reports = inject(ReportDownloads);

  protected readonly contractLabels = CONTRACT_LABELS;
  protected readonly statusLabels = STATUS_LABELS;
  protected readonly complianceLabels = COMPLIANCE_LABELS;
  protected readonly complianceValues = Object.keys(COMPLIANCE_LABELS) as ComplianceStatus[];

  protected readonly options = toSignal(
    this.gateway.options().pipe(catchError(() => of(EMPTY_OPTIONS))),
    { initialValue: EMPTY_OPTIONS },
  );
  protected readonly canCreate = computed(() => this.options().projects.some((p) => p.can_edit));
  protected readonly canTransfer = computed(() => this.auth.can('hr.edit'));
  /** Induction filter and column: only for users who may see the HSE part. */
  protected readonly canSeeHse = computed(() => this.auth.can('hse.view'));

  // ---------------------------------------------------------------- number cards
  protected readonly summary = signal<EmployeeSummary | null>(null);
  private readonly summaryReload = signal(0);
  protected readonly cards = computed<CountCard[]>(() => {
    const s = this.summary();
    const cards: CountCard[] = [
      { label: 'Employees', value: s?.total ?? null, icon: 'groups' },
      { label: 'Active', value: s?.active ?? null, icon: 'check_circle', tone: 'valid' },
    ];
    if (this.canSeeHse()) {
      cards.push(
        {
          label: 'Induction missing',
          value: s?.induction_missing ?? null,
          icon: 'help',
          tone: 'missing',
        },
        {
          label: 'Induction overdue',
          value: s?.induction_overdue ?? null,
          icon: 'error',
          tone: 'overdue',
        },
      );
    }
    cards.push({
      label: 'ID missing',
      value: s?.id_missing ?? null,
      icon: 'badge',
      tone: 'missing',
    });
    return cards;
  });

  // ---------------------------------------------------------------- filters
  protected readonly searchText = signal('');
  protected readonly filters = signal<EmployeeFilters>({
    ...NO_FILTERS,
    project: [this.projectContext.selectedId()].filter((id): id is string => !!id),
  });
  protected readonly filterCount = computed(() => activeFilterCount(this.filters()));

  protected readonly chips = computed<FilterChip[]>(() => {
    const f = this.filters();
    const o = this.options();
    const name = <T extends { id: string }>(
      list: readonly T[],
      id: string,
      show: (x: T) => string,
    ) => {
      const item = list.find((x) => x.id === id);
      return item ? show(item) : 'Unknown';
    };
    return [
      ...f.project.map((v) => ({
        key: 'project' as const,
        value: v,
        label: `Project: ${name(o.projects, v, projectShort)}`,
      })),
      ...f.position.map((v) => ({
        key: 'position' as const,
        value: v,
        label: `Position: ${name(o.positions, v, (p) => p.title)}`,
      })),
      ...f.contract_type.map((v) => ({
        key: 'contract_type' as const,
        value: v,
        label: `Contract: ${CONTRACT_LABELS[v]}`,
      })),
      ...f.status.map((v) => ({
        key: 'status' as const,
        value: v,
        label: `Status: ${STATUS_LABELS[v]}`,
      })),
      ...(f.compliance
        ? [
            {
              key: 'compliance' as const,
              value: f.compliance,
              label: `Induction: ${COMPLIANCE_LABELS[f.compliance]}`,
            },
          ]
        : []),
    ];
  });

  // ---------------------------------------------------------------- grid
  private api: GridApi<EmployeeRow> | null = null;
  protected readonly total = signal<number | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly selected = signal<readonly EmployeeRow[]>([]);

  protected readonly theme = themeQuartz.withParams({
    accentColor: 'var(--mat-sys-primary)',
    backgroundColor: 'var(--mat-sys-surface)',
    foregroundColor: 'var(--mat-sys-on-surface)',
    headerBackgroundColor: 'var(--mat-sys-surface-container-low)',
    headerTextColor: 'var(--mat-sys-on-surface-variant)',
    borderColor: 'var(--mat-sys-outline-variant)',
    rowHoverColor: 'var(--mat-sys-surface-container)',
    selectedRowBackgroundColor: 'color-mix(in srgb, var(--mat-sys-primary) 10%, transparent)',
    fontFamily: 'inherit',
    fontSize: 13,
    headerFontWeight: 600,
    spacing: 6,
    cellHorizontalPadding: 10,
    rowHeight: 56,
    headerHeight: 42,
    wrapperBorderRadius: 0,
    wrapperBorder: false,
  });

  /**
   * Widths add up to what a 1536 px screen shows beside the open sidebar, so no column
   * hides behind a sideways scroll; long names wrap ('cell-wrap').
   */
  private readonly allColumns: ColDef<EmployeeRow>[] = [
    ...withServerSort([
      {
        colId: 'employee_no',
        field: 'employee_no',
        headerName: 'Emp. no',
        width: 88,
        cellClass: 'mono',
      },
      {
        colId: 'full_name',
        field: 'full_name',
        headerName: 'Name',
        flex: 1,
        minWidth: 188,
        cellClass: 'name-cell cell-wrap',
        cellRenderer: wrappedText,
      },
      {
        colId: 'contract_type',
        field: 'contract_type',
        headerName: 'Contract',
        width: 96,
        valueFormatter: (p) => (p.value ? CONTRACT_LABELS[p.value as ContractType] : ''),
      },
      {
        colId: 'position',
        headerName: 'Position',
        minWidth: 120,
        flex: 1,
        cellClass: 'cell-wrap',
        cellRenderer: wrappedText,
        valueGetter: (p) => p.data?.position?.title ?? '',
      },
      {
        colId: 'project',
        headerName: 'Project',
        minWidth: 135,
        flex: 1,
        cellClass: 'cell-wrap',
        cellRenderer: wrappedText,
        valueGetter: (p) => projectLabel(p.data?.project),
      },
      {
        colId: 'status',
        field: 'status',
        headerName: 'Status',
        width: 96,
        cellRenderer: EmployeeStatusCell,
        cellClass: 'cell-badge',
      },
      {
        colId: 'joining_date',
        field: 'joining_date',
        headerName: 'Joined',
        width: 102,
        valueFormatter: (p) => displayDate(p.value as string | null),
      },
      {
        colId: 'induction',
        headerName: 'Induction',
        width: 106,
        valueGetter: (p) => p.data?.compliance?.induction_status ?? null,
        cellRenderer: ComplianceCell,
        cellClass: 'cell-badge',
      },
      {
        colId: 'id_docs',
        headerName: 'ID documents',
        width: 112,
        valueGetter: (p) => p.data?.compliance?.id_status ?? null,
        cellRenderer: ComplianceCell,
        cellClass: 'cell-badge',
      },
      {
        colId: 'blood_group',
        field: 'blood_group',
        headerName: 'Blood group',
        width: 92,
        hide: true,
      },
    ]),
    {
      colId: ACTIONS_COL,
      headerName: 'Actions',
      width: 114,
      pinned: 'right',
      lockPinned: true,
      resizable: false,
      sortable: false,
      suppressMovable: true,
      cellClass: 'cell-actions',
      cellRenderer: EmployeeRowActions,
      cellRendererParams: {
        onDelete: (row: EmployeeRow) => this.remove(row),
      } satisfies RowActionsParams,
    },
  ];
  // The Induction column only for users who may see the HSE part (not the medical team).
  protected readonly columns = this.allColumns.filter(
    (c) => c.colId !== 'induction' || this.canSeeHse(),
  );

  /** Columns the user can show or hide (employee no and name always stay). */
  protected readonly choosable = this.columns
    .filter((c) => c.colId !== 'employee_no' && c.colId !== 'full_name' && c.colId !== ACTIONS_COL)
    .map((c) => ({ id: c.colId ?? '', label: c.headerName ?? '' }));
  protected readonly hidden = signal<ReadonlySet<string>>(
    new Set(this.columns.filter((c) => c.hide).map((c) => c.colId ?? '')),
  );

  protected readonly rowSelection: RowSelectionOptions = {
    mode: 'multiRow',
    checkboxes: true,
    headerCheckbox: false,
    enableClickSelection: false,
  };

  protected readonly gridOptions: GridOptions<EmployeeRow> = {
    rowModelType: 'infinite',
    cacheBlockSize: PAGE_SIZE,
    maxBlocksInCache: 20,
    infiniteInitialRowCount: 1,
    maxConcurrentDatasourceRequests: 2,
    getRowId: (p) => p.data.id,
    suppressCellFocus: false,
    defaultColDef: { resizable: true, suppressMovable: false, wrapHeaderText: true },
  };

  private readonly datasource: IDatasource = {
    getRows: (params: IGetRowsParams) => {
      const query = {
        ...this.filters(),
        ...toApiSort(params.sortModel as GridSort[]),
        page: blockToPage(params.startRow, PAGE_SIZE),
        per_page: PAGE_SIZE,
      };
      this.loading.set(true);
      this.error.set(null);
      this.gateway.list(query).subscribe({
        next: (page) => {
          this.total.set(page.meta.total);
          params.successCallback([...page.data], page.meta.total);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load employees.'));
          params.failCallback();
          this.loading.set(false);
        },
      });
    },
  };

  // ---------------------------------------------------------------- views
  private readonly views = new SavedViewsStore(localStorage, this.auth.user()?.id ?? 'anonymous');
  protected readonly savedViews = signal<SavedView[]>(this.views.list());

  constructor() {
    // ?search= from the top bar's global search.
    inject(ActivatedRoute)
      .queryParamMap.pipe(takeUntilDestroyed())
      .subscribe((q) => {
        const search = (q.get('search') ?? '').slice(0, 100);
        this.searchText.set(search);
        this.filters.update((f) => ({ ...f, search }));
      });

    toObservable(this.searchText)
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((search) =>
        this.filters.update((f) => (f.search === search ? f : { ...f, search })),
      );

    // The top bar's project switcher narrows the list like a project filter.
    effect(() => {
      const id = this.projectContext.selectedId();
      untracked(() => this.filters.update((f) => ({ ...f, project: id ? [id] : [] })));
    });

    // The number cards follow the same filters as the list.
    effect((onCleanup) => {
      this.summaryReload();
      const sub = this.gateway.summary(this.filters()).subscribe({
        next: (s) => this.summary.set(s),
        error: () => this.summary.set(null),
      });
      onCleanup(() => sub.unsubscribe());
    });

    // Any filter change reloads from the first row.
    effect(() => {
      this.filters();
      untracked(() => {
        if (!this.api) return;
        this.api.deselectAll();
        this.api.purgeInfiniteCache();
      });
    });
  }

  /** Excel of every row matching the current filters and sort (not only the loaded page). */
  protected exportList(): void {
    const sortModel = (this.api?.getColumnState() ?? [])
      .filter((c) => c.sort)
      .map((c) => ({ colId: c.colId, sort: c.sort }) as GridSort);
    this.reports.download('employees', { ...this.filters(), ...toApiSort(sortModel) });
  }

  protected onGridReady(e: GridReadyEvent<EmployeeRow>): void {
    this.api = e.api;
    e.api.setGridOption('datasource', this.datasource);
    this.destroyRef.onDestroy(() => (this.api = null));
  }

  protected onSelectionChanged(): void {
    this.selected.set(this.api?.getSelectedRows() ?? []);
  }

  protected onCellClicked(e: CellClickedEvent<EmployeeRow>): void {
    // The checkbox column selects and the actions column has its own buttons;
    // every other cell opens the profile.
    if (!e.data || !opensProfile(e.column.getColId())) return;
    this.open(e.data);
  }

  protected onCellKeyDown(
    e: CellKeyDownEvent<EmployeeRow> | FullWidthCellKeyDownEvent<EmployeeRow>,
  ): void {
    const key = (e.event as KeyboardEvent | null)?.key;
    if (key !== 'Enter' || !e.data || !('column' in e)) return;
    if (opensProfile(e.column.getColId())) this.open(e.data);
  }

  protected open(row: EmployeeRow): void {
    void this.router.navigate(['/employees', row.id]);
  }

  protected remove(row: EmployeeRow): void {
    confirmAction(this.dialog, {
      title: 'Delete employee?',
      message: `${row.full_name} (${row.employee_no}) will be removed from lists. The record is kept for audit and can be restored by a re-import.`,
      confirmLabel: 'Delete',
      destructive: true,
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((ok) => {
        if (!ok) return;
        this.gateway.remove(row.id).subscribe({
          next: () => {
            this.snackBar.open(`${row.full_name} deleted`, undefined, { duration: 3000 });
            this.api?.deselectAll();
            this.api?.purgeInfiniteCache();
            this.summaryReload.update((n) => n + 1);
          },
          error: (err: unknown) =>
            this.snackBar.open(apiErrorMessage(err, 'Could not delete the employee.'), 'Close', {
              duration: 6000,
            }),
        });
      });
  }

  // ---------------------------------------------------------------- filter UI
  protected setFilter<K extends keyof EmployeeFilters>(key: K, value: EmployeeFilters[K]): void {
    this.filters.update((f) => ({ ...f, [key]: value }));
  }

  protected removeChip(chip: FilterChip): void {
    this.filters.update((f) => {
      if (chip.key === 'compliance') return { ...f, compliance: null };
      const list = f[chip.key] as readonly string[];
      return { ...f, [chip.key]: list.filter((v) => v !== chip.value) };
    });
  }

  protected clearFilters(): void {
    this.searchText.set('');
    this.filters.set(NO_FILTERS);
    if (this.projectContext.selectedId()) this.projectContext.select(null);
  }

  protected toggleColumn(id: string, visible: boolean): void {
    this.api?.setColumnsVisible([id], visible);
    this.hidden.update((h) => {
      const next = new Set(h);
      if (visible) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // ---------------------------------------------------------------- saved views
  protected applyView(view: SavedView): void {
    for (const c of this.choosable) {
      const visible = !view.hiddenColumns.includes(c.id);
      if (visible === this.hidden().has(c.id)) this.toggleColumn(c.id, visible);
    }
    this.api?.applyColumnState({
      state: view.sort ? [{ colId: view.sort.colId, sort: view.sort.sort }] : [],
      defaultState: { sort: null },
    });
    this.filters.set({ ...view.filters, search: this.filters().search });
  }

  protected saveView(): void {
    promptText(this.dialog, {
      title: 'Save view',
      label: 'View name',
      confirmLabel: 'Save',
      hint: 'Saves filters, columns and sort on this browser. Search text is not saved.',
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((name) => {
        if (!name) return;
        const sorted = this.api?.getColumnState().find((c) => c.sort);
        this.savedViews.set(
          this.views.save({
            name,
            // The store drops the search text (it may hold a person's name).
            filters: this.filters(),
            hiddenColumns: [...this.hidden()],
            sort: sorted ? { colId: sorted.colId, sort: sorted.sort } : null,
          }),
        );
        this.snackBar.open(`View "${name}" saved`, undefined, { duration: 3000 });
      });
  }

  protected deleteView(view: SavedView, event: Event): void {
    event.stopPropagation();
    this.savedViews.set(this.views.remove(view.name));
  }

  // ---------------------------------------------------------------- bulk
  protected clearSelection(): void {
    this.api?.deselectAll();
  }

  protected transferSelected(): void {
    const rows = this.selected();
    if (rows.length === 0) return;
    this.dialog
      .open<TransferDialog, TransferDialogData, TransferDialogResult>(TransferDialog, {
        data: {
          options: this.options(),
          employees: rows.map((r) => ({
            id: r.id,
            project: r.project ?? null,
            details: r,
          })),
        },
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        if (!result) return;
        const skipped = result.unchanged ? ` (${result.unchanged} already on that project)` : '';
        this.snackBar.open(`${result.transferred} transferred${skipped}`, undefined, {
          duration: 4000,
        });
        this.api?.deselectAll();
        this.api?.purgeInfiniteCache();
        this.summaryReload.update((n) => n + 1);
      });
  }

  protected readonly statusValues: EmployeeStatus[] = ['active', 'on_leave', 'left'];
  protected readonly contractValues: ContractType[] = ['LABOUR', 'STAFF'];
}
