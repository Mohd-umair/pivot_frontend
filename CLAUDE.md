# Pivot frontend (Angular): notes for Claude and developers

## Rule: keep the in-app help in step with the code

Every page has a help (?) button next to its title, and the top bar has a global
"Everything I can do" help. Both show what the signed-in user can do, built from
their permissions by the backend (`GET /api/v1/me/help`). The text lives in the
backend repo's **`config/help.php`**; this app only shows it.

**Whenever functionality changes, update the help too (same change, both repos):**

- A new page: give its route `data: { help: '<key>' }` and add that page to the
  backend's `config/help.php`. `<app-page-header>` then shows the (?) button by
  itself; a page without the header adds `<app-help-button />` near its title.
  A spec (`src/app/core/help/help.spec.ts`) fails if a page route has no help key.
- A new button, action or screen part, or one that is removed or needs another
  permission: change the matching line(s) of that page in `config/help.php`.
- A button renamed or moved: fix every help `steps` line that names it. Each help
  line opens into numbered steps written for someone who has never used the app,
  so they must match the screen word for word.

Only what a user CAN do is shown; role names come from the database, never from code.

Code: `src/app/core/help/` (models, gateway), `src/app/shared/ui/help/`
(help button, page help dialog, global help dialog).

## Standing rules

- Roles are dynamic data; the UI checks permissions only (`AuthService.can()`),
  never role names. The permission list `core/auth/permissions.generated.ts` is made by
  `php artisan permissions:typescript` in the backend repo; do not edit it by hand.
- One shared upload box (`<app-file-upload>`), one shared field error
  (`<mat-error appFieldError>`); do not add other variants.
- Every date box (`type="date"` / `datetime-local`) in a form: add `DateInput`
  (`shared/forms/date-input.ts`) to the component's `imports` and set `[min]` / `[max]`.
  Show DATE values with `displayDate()`, never the `date` pipe with 'UTC' (a day early in Dubai).
- Every popup uses the one size in `src/app/shared/ui/dialog-defaults.ts`; do not pass
  a width to `dialog.open()`. A popup that adds or edits something for one employee
  starts with `<app-employee-details>` (`src/app/shared/employee/`).
- Users never see "HR / HSE / Medical" labels. The employee profile is one page
  with plain sections, no tabs.
- API URLs are built only by `ApiUrl`; features talk to the API through
  `<feature>.gateway.ts` (abstract class + Http implementation).
