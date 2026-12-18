---
name: cloudbeaver-frontend-loaders
description: "Only for CloudBeaver frontend UI under the owning repository's webapp/, including repositories explicitly inheriting this workflow. Load when building pages or tabs that load asynchronously, implementing or reviewing skeletons, spinners, or Loader fallbacks, or diagnosing flicker, blank frames, or layout shifts during loading."
---

# CloudBeaver loading states

Start with the loaded screen. Identify what can appear immediately and what has to wait. For a table like Teams, match the title, buttons, search field, and toolbar so the first row stays in place when the data arrives.

## Choose what to show

- **First load.** Show a skeleton where the page, tab, drawer, form, or table will appear. Give each independently loading region one visible fallback. Keep navigation available unless a pending check restricts access.
- **Refresh or filtering.** Keep valid content visible. Preserve focus, scroll position, and selection where still applicable. Show activity on the control that started a slow request.
- **Actions.** Use the button's busy state or a local spinner with an accessible name. For measurable progress, use a labeled `<progress>` with `value` and `max`.

## Cover the first frame

Trace the transition from route activation through the lazy import to the data request. For direct links and reloads, start at the initial HTML. A table skeleton inside a lazy tab cannot appear until the tab's code arrives.

Use `TabPanel.loadingSlot` or `TabPanelList.getLoadingSlot` for the wait before the tab mounts. Register `loadingPanel: () => PanelSkeleton` alongside `panel` on a tab, or `getLoadingComponent: () => PageSkeleton` alongside `getContentComponent` on an administration item. Keep the markup in TSX. Use `importLazyComponent` for custom layouts and `createTablePageSkeleton` for standard table pages. Use the list callback for layouts that depend on form state or tab options. Keep feature IDs out of the parent.

If the detailed skeleton also loads lazily, render a simple fallback immediately. A thin bar over an empty page still looks like a blank frame. Reserve the header height and align the content across all three stages — the initial fallback, the local skeleton, and the loaded view. Show cached content directly.

## Use the existing Loader

Give the existing `Loader` a `fallback`. If none covers the pending region, wrap just that region. Keep ready controls outside it. Preserve the existing requests, `FormPart` lifecycle, cancellation, and Retry behavior. Use the loading state you already have instead of adding a readiness flag, effect, or second reload.

- **Suspense.** Put `<Loader suspense fallback={<PanelSkeleton />}>` above the component that reads `resource.data`. If the parent reads it first, the parent can suspend before the loader mounts. Check the existing tab boundary before adding a loader around a whole panel. In Suspense mode, `fallback={null}` selects the default spinner.
- **Tables.** Read `resource.data` under the parent Suspense boundary. A normal refresh keeps the loaded rows visible. Avoid passing the whole `useResource` result as a prop. React can read its `data` getter while comparing props in development.
- **Errors and actions.** Keep the existing error boundary, Retry behavior, and button conditions. Adding a skeleton should not require changing how a page reads data, suppressing errors, or adding status messages. Keep any disabled placeholder controls in the skeleton.

Distinguish pending, empty, and failed results. For example, Domain Manager shows setup choices only after confirming that no certificate is configured. Until then, reserve space for the certificate form.

## Match the loaded layout

Use `Skeleton` from `@dbeaver/ui-kit`. In administration, reuse the page, form, and table skeletons from `@cloudbeaver/core-administration` where they fit. Share the real layout containers, spacing, and wrapping rules. Use the same loading path in administration and the configuration wizard, accounting for controls that only one mode shows.

- **Tables.** Match the toolbar, notices, column headers, and a few rows at the real row height. Include selection or search only where present. Keep the skeleton independent of the heavy grid import.
- **Forms and settings.** Match the field groups, label and input widths, sidebar, and space for extension fields. A few representative shapes per group are enough. One large rectangle hides the structure.
- **Actions.** Share the buttons or action slot so icons and translated labels determine width. Disable actions until their data and permissions are ready. If only placeholders can render, reserve the same space without adding a panel behind them.

The UI kit hides decorative shapes from assistive technology. Use one localized `role="status"` per pending region when needed. Keep it outside any region marked `aria-busy` and clear the busy state on completion. Prefer static shapes and respect reduced motion.

## Verify the transition

1. Open a direct link, reload, switch tabs, then revisit a cached tab. Delay JavaScript and API responses separately. Inspect the first painted frame and each transition for gaps, spinner flashes, and duplicate placeholders.
2. Compare the header, actions, and first row or field at narrow and wide widths, including long translations. Check that positions stay within a few pixels throughout. Exercise affected modes and editions, including CE, EE, TE, and AWS where applicable.
3. Check refresh, empty results, failure, Retry, and Cancel where available. Confirm that ready controls work and dependent actions stay disabled until safe. Compare unexpected behavior with the base branch before changing shared loading logic.
