import {
  CdkDrag,
  CdkDragDrop,
  CdkDragHandle,
  CdkDragMove,
  CdkDragPlaceholder,
  CdkDropList,
} from '@angular/cdk/drag-drop';
import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { filter, forkJoin, startWith } from 'rxjs';

import { HasPermissionDirective } from '../../../core/auth/has-permission.directive';
import { AuthService } from '../../../core/auth/auth.service';
import { MenuItemType } from '../../../core/menu/menu.models';
import { MenuService } from '../../../core/menu/menu.service';
import { applyServerErrors } from '../../../shared/forms/server-errors';
import { apiErrorMessage, apiFieldErrors } from '../../../shared/http/api-error';
import { confirmAction } from '../../../shared/ui/confirm.dialog';
import { PageHeader } from '../../../shared/ui/page-header';
import { MenuAdminGateway } from './menu-admin.gateway';
import { MenuAdminItem, MenuItemPayload, MenuOptions } from './menu-admin.models';
import {
  dropProblem,
  findNode,
  isContainer,
  locate,
  moveNode,
  parentChoices,
  subtreeIds,
  toMoves,
} from './menu-tree';
import { FieldError } from '../../../shared/forms/field-error';

type Target = 'route' | 'url';

const ROOT_LIST = 'menu-list-root';
const listId = (parentId: number | null) =>
  parentId === null ? ROOT_LIST : `menu-list-${parentId}`;

/**
 * Admin > Settings > Menu: edit the sidebar without SQL.
 * Left: the whole menu tree (inactive items too); drag an item to change its
 * position or parent, or use the arrow buttons. Right: the selected item's form.
 * Who sees an item is still decided per user by its permission (GET me/menu);
 * after every change the sidebar reloads so the admin sees the result at once.
 */
@Component({
  selector: 'app-menu-manager-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HasPermissionDirective,
    FieldError,
    CdkDrag,
    CdkDragHandle,
    CdkDragPlaceholder,
    CdkDropList,
    NgTemplateOutlet,
    ReactiveFormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatTooltipModule,
    PageHeader,
  ],
  templateUrl: './menu-manager.page.html',
  styleUrls: ['../admin.scss', './menu-manager.page.scss'],
})
export class MenuManagerPage {
  private readonly gateway = inject(MenuAdminGateway);
  private readonly auth = inject(AuthService);
  private readonly sidebar = inject(MenuService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly document = inject(DOCUMENT);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly tree = signal<readonly MenuAdminItem[]>([]);
  protected readonly trashed = signal<readonly MenuAdminItem[]>([]);
  protected readonly options = signal<MenuOptions | null>(null);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly formError = signal<string | null>(null);

  /** Change and move items; adding, restoring and deleting are permissions of their own. */
  protected readonly canEdit = computed(() => this.auth.can('admin.menu.edit'));

  /** Selected item id, or 'new' while adding one. */
  protected readonly selectedId = signal<number | 'new' | null>(null);
  protected readonly selected = computed(() => {
    const id = this.selectedId();
    return typeof id === 'number' ? findNode(this.tree(), id) : null;
  });

  /** Every drop list id, deepest first, so the innermost list wins a drop. */
  protected readonly listIds = computed(() => {
    const ids: { id: string; depth: number }[] = [{ id: ROOT_LIST, depth: 0 }];
    const walk = (nodes: readonly MenuAdminItem[], depth: number) => {
      for (const n of nodes) {
        if (!isContainer(n)) continue;
        ids.push({ id: listId(n.id), depth: depth + 1 });
        walk(n.children ?? [], depth + 1);
      }
    };
    walk(this.tree(), 0);
    return ids.sort((a, b) => b.depth - a.depth).map((x) => x.id);
  });

  protected readonly form = this.fb.group({
    type: this.fb.control<MenuItemType>('link', Validators.required),
    label: this.fb.control('', [Validators.required, Validators.maxLength(100)]),
    parent_id: this.fb.control<number | null>(null),
    icon: this.fb.control<string | null>(null),
    target: this.fb.control<Target>('route'),
    route: this.fb.control<string | null>(null),
    external_url: this.fb.control<string | null>(null, Validators.pattern(/^https?:\/\/\S+$/)),
    open_in_new_tab: this.fb.control(false),
    permission_key: this.fb.control<string | null>(null),
    is_active: this.fb.control(true),
  });

  private readonly formValue = toSignal(
    this.form.valueChanges.pipe(startWith(this.form.getRawValue())),
    { initialValue: this.form.getRawValue() },
  );
  protected readonly formType = computed(() => this.formValue().type ?? 'link');
  protected readonly formTarget = computed(() => this.formValue().target ?? 'route');
  protected readonly formIcon = computed(() => this.formValue().icon ?? null);

  protected readonly parents = computed(() => parentChoices(this.tree(), this.selected()));
  /** Known routes plus the current one when it is not in the list (older data). */
  protected readonly routes = computed(() => {
    const known = this.options()?.routes ?? [];
    const current = this.selected()?.route;
    return current && !known.some((r) => r.path === current)
      ? [...known, { path: current, label: `${current} (not in the list)` }]
      : known;
  });
  protected readonly icons = computed(() => {
    const known = this.options()?.icons ?? [];
    const current = this.selected()?.icon;
    return current && !known.includes(current) ? [current, ...known] : known;
  });
  protected readonly permissionLabels = computed(() => {
    const labels = new Map<string, string>();
    for (const m of this.options()?.permissions ?? [])
      for (const p of m.permissions) labels.set(p.key, p.label);
    return labels;
  });

  /** Innermost drop list under the pointer while dragging (see canEnter). */
  private hoverListId: string | null = null;

  constructor() {
    forkJoin({
      tree: this.gateway.tree(),
      trashed: this.gateway.trashed(),
      options: this.gateway.options(),
    })
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: ({ tree, trashed, options }) => {
          this.tree.set(tree);
          this.trashed.set(trashed);
          this.options.set(options);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.loading.set(false);
          this.error.set(apiErrorMessage(err, 'Could not load the menu.'));
        },
      });

    // A section is a top-level heading: no parent.
    this.form.controls.type.valueChanges.pipe(takeUntilDestroyed()).subscribe((type) => {
      if (type === 'section') this.form.controls.parent_id.setValue(null);
    });
  }

  /* ---------- tree ---------- */

  protected listId = listId;
  protected isContainer = isContainer;

  protected iconFor(node: MenuAdminItem): string {
    if (node.icon) return node.icon;
    return node.type === 'section' ? 'title' : node.type === 'group' ? 'folder' : 'link';
  }

  protected permissionLabel(key: string | null): string {
    if (!key) return 'Everyone signed in';
    return this.permissionLabels().get(key) ?? `${key} (unknown: hidden from everyone)`;
  }

  protected dragMoved(event: CdkDragMove<MenuAdminItem>): void {
    const { x, y } = event.pointerPosition;
    const el = this.document.elementFromPoint(x, y);
    this.hoverListId = el?.closest('.cdk-drop-list')?.id ?? null;
  }

  protected dragStarted(): void {
    this.hoverListId = null;
  }

  /**
   * The CDK measures every drop list once, when a drag starts. Moving the
   * placeholder into another (nested) list shifts the lists below it, so ask
   * the CDK to measure again: it does that for the lists waiting to receive
   * the item whenever the page scrolls.
   */
  protected listEntered(): void {
    const view = this.document.defaultView;
    view?.requestAnimationFrame(() => this.document.dispatchEvent(new Event('scroll')));
  }

  /**
   * Only the innermost list under the pointer may take the item (nested CDK
   * lists would otherwise let the outer one win), and only if the tree rules
   * allow it there. At drag start no pointer list is known yet, so every
   * allowed list gets ready to receive.
   */
  protected readonly canEnter = (
    drag: CdkDrag<MenuAdminItem>,
    drop: CdkDropList<number | null>,
  ): boolean => {
    if (this.hoverListId !== null && drop.id !== this.hoverListId) return false;
    return dropProblem(this.tree(), drag.data, drop.data) === null;
  };

  protected dropped(event: CdkDragDrop<number | null, number | null, MenuAdminItem>): void {
    this.hoverListId = null;
    const parentId = event.container.data;
    if (event.previousContainer === event.container && event.previousIndex === event.currentIndex)
      return;
    this.saveOrder(moveNode(this.tree(), event.item.data.id, parentId, event.currentIndex));
  }

  protected canMove(node: MenuAdminItem, step: -1 | 1): boolean {
    const at = locate(this.tree(), node.id);
    if (!at) return false;
    const to = at.index + step;
    return to >= 0 && to < at.siblings;
  }

  protected move(node: MenuAdminItem, step: -1 | 1): void {
    const at = locate(this.tree(), node.id);
    if (!at || !this.canMove(node, step)) return;
    this.saveOrder(moveNode(this.tree(), node.id, at.parentId, at.index + step));
  }

  private saveOrder(next: readonly MenuAdminItem[]): void {
    const before = this.tree();
    if (next === before || this.busy()) return;
    this.tree.set(next); // show the move at once; undone if the server refuses
    this.busy.set(true);
    this.gateway.reorder(toMoves(next)).subscribe({
      next: (tree) => {
        this.busy.set(false);
        this.tree.set(tree);
        this.sidebar.reload();
        this.toast('Menu order saved');
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.tree.set(before);
        this.toast(apiErrorMessage(err, 'Could not save the new order.'));
      },
    });
  }

  /* ---------- form ---------- */

  protected select(node: MenuAdminItem): void {
    this.selectedId.set(node.id);
    this.formError.set(null);
    this.form.reset({
      type: node.type,
      label: node.label,
      parent_id: node.parent_id,
      icon: node.icon,
      target: node.external_url ? 'url' : 'route',
      route: node.route,
      external_url: node.external_url,
      open_in_new_tab: node.open_in_new_tab,
      permission_key: node.permission_key,
      is_active: node.is_active,
    });
    if (this.canEdit()) this.form.enable();
    else this.form.disable();
  }

  protected addSection(): void {
    this.startNew('section', null);
  }

  /** New link inside the selected section / group (or next to the selected link). */
  protected addChild(): void {
    const sel = this.selected();
    const parentId = sel ? (isContainer(sel) ? sel.id : sel.parent_id) : null;
    this.startNew('link', parentId);
  }

  private startNew(type: MenuItemType, parentId: number | null): void {
    this.selectedId.set('new');
    this.formError.set(null);
    this.form.reset({
      type,
      label: '',
      parent_id: parentId,
      icon: null,
      target: 'route',
      route: null,
      external_url: null,
      open_in_new_tab: false,
      permission_key: null,
      is_active: true,
    });
    this.form.enable();
  }

  protected cancel(): void {
    const sel = this.selected();
    if (sel) this.select(sel);
    else this.selectedId.set(null);
  }

  protected save(): void {
    if (this.busy() || this.form.disabled) return;
    this.form.markAllAsTouched();
    const v = this.form.getRawValue();
    if (v.type === 'link' && v.target === 'route' && !v.route)
      this.form.controls.route.setErrors({ required: true });
    if (v.type === 'link' && v.target === 'url' && !v.external_url)
      this.form.controls.external_url.setErrors({ required: true });
    if (this.form.invalid) return;

    const isLink = v.type === 'link';
    const payload: MenuItemPayload = {
      type: v.type,
      label: v.label.trim(),
      parent_id: v.type === 'section' ? null : v.parent_id,
      icon: v.icon || null,
      route: isLink && v.target === 'route' ? v.route : null,
      external_url: isLink && v.target === 'url' ? v.external_url : null,
      open_in_new_tab: isLink && v.open_in_new_tab,
      permission_key: v.permission_key || null,
      is_active: v.is_active,
    };

    const id = this.selectedId();
    const request =
      typeof id === 'number' ? this.gateway.update(id, payload) : this.gateway.create(payload);
    this.busy.set(true);
    this.formError.set(null);
    request.subscribe({
      next: (saved) => {
        this.busy.set(false);
        this.toast(typeof id === 'number' ? 'Menu item saved' : 'Menu item added');
        this.reload(saved.id);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        const unmatched = applyServerErrors(this.form, apiFieldErrors(err));
        const message = unmatched[0] ?? apiErrorMessage(err, 'Could not save the menu item.');
        if (unmatched.length > 0 || Object.keys(apiFieldErrors(err)).length === 0)
          this.formError.set(message);
      },
    });
  }

  protected remove(node: MenuAdminItem): void {
    const inside = subtreeIds(node).size - 1;
    confirmAction(this.dialog, {
      title: `Delete "${node.label}"?`,
      message:
        (inside > 0
          ? `The ${inside} item${inside === 1 ? '' : 's'} inside it will be deleted too. `
          : '') + 'You can bring it back later from "Deleted items".',
      confirmLabel: 'Delete',
      destructive: true,
    })
      .pipe(filter(Boolean))
      .subscribe(() => {
        this.busy.set(true);
        this.gateway.remove(node.id).subscribe({
          next: () => {
            this.busy.set(false);
            this.selectedId.set(null);
            this.toast('Menu item deleted');
            this.reload(null);
          },
          error: (err: unknown) => {
            this.busy.set(false);
            this.toast(apiErrorMessage(err, 'Could not delete the menu item.'));
          },
        });
      });
  }

  protected restore(node: MenuAdminItem): void {
    this.busy.set(true);
    this.gateway.restore(node.id).subscribe({
      next: (item) => {
        this.busy.set(false);
        this.toast(`"${item.label}" restored`);
        this.reload(item.id);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.toast(apiErrorMessage(err, 'Could not restore the menu item.'));
      },
    });
  }

  /** Fresh tree + deleted list after a change, then the sidebar. */
  private reload(selectId: number | null): void {
    forkJoin({ tree: this.gateway.tree(), trashed: this.gateway.trashed() }).subscribe({
      next: ({ tree, trashed }) => {
        this.tree.set(tree);
        this.trashed.set(trashed);
        const node = selectId === null ? null : findNode(tree, selectId);
        if (node) this.select(node);
        else this.selectedId.set(null);
      },
      error: (err: unknown) => this.error.set(apiErrorMessage(err, 'Could not reload the menu.')),
    });
    this.sidebar.reload();
  }

  private toast(message: string): void {
    this.snackBar.open(message, 'Dismiss', { duration: 4000 });
  }
}
