---
name: cloudbeaver-frontend-loaders
description: "Only for CloudBeaver frontend targets under webapp/, including repositories that inherit these workflows. Load when implementing or reviewing spinners, skeletons, or loading states, or fixing layout shifts during loading."
---

# CloudBeaver frontend loaders

## Choose feedback for the pending work

| Situation | Feedback | Why |
| --- | --- | --- |
| First load of a known page, tab, drawer, form, or table | Skeleton in the region that will receive content. In administration this includes direct links, reloads, and the route's lazy chunk. | The user sees where content will appear and the layout has room for it. |
| Independent regions finish at different times | Render each ready region and keep the fallback inside the region that is still pending. A ready header, search field, or action can appear while its table loads. | Users can read or interact with ready content, and slow requests affect only their own region. |
| Refresh, filtering, or revalidation with valid content already visible | Keep the current content and its outer layout. For a perceptible delay, show feedback in the toolbar or the control that started the request. | The user keeps their place and can see which action is pending. |
| An action is running and its duration is unknown, such as Save, Delete, or Test Connection | Use the existing action's loading state or one local spinner in a reserved slot. | The spinner confirms that the action started and identifies what is busy. |
| The operation reports measurable progress, such as an import | Use a labeled determinate progress indicator. Native `<progress>` takes `value` and `max`. | Progress gives the user information about how much work remains. |

## Keep geometry and behavior stable

- Reuse the final layout, panel, and table containers. Match the placeholder's position, width, height, gaps, and wrapping to the real content at the same viewport. Keep action buttons in their final slots. When their labels or icons determine width, size the placeholder with the same translated button and icon.
- Use the public `Skeleton` primitive from `@dbeaver/ui-kit`. One shape suffices for a table or content area. Give each region one visible skeleton, owned by the component that will fill it. The surrounding route and lazy-tab boundaries can reserve the layout with a quiet fallback while the region becomes available.
- Trace the whole loading path from direct URL and initial HTML through lazy chunks to data. For admin navigation, pass a ready-to-render fallback to every boundary that can expose a spinner. Keep the menu interactive while unrelated sections load and honor loaders that determine navigation restrictions. Reuse the page and table layouts from `@cloudbeaver/core-administration`. A `Loader` with an explicit `fallback` can provide an error boundary while rendering a skeleton.
- Pass `getLoaderState(resource)` to a state-driven `Loader`. React development profiling inspects props and can trigger the resource’s suspending `data` getter when the whole result is passed. Mount unrelated controls outside the data boundary. In CloudBeaver, reading `useResource().data` can suspend the component. Read it inside the region that waits for it, or use `tryGetData` with the resource's explicit loading and error states. Preserve permissions, action prerequisites, cancellation, retries, and the distinction between pending, empty, and failed results.

## Make progress accessible and verify it

- Hide decorative shapes from assistive technology with `aria-hidden="true"`. Use one localized, polite status announcement for the pending region when feedback is needed. Use `aria-busy` on a named region to defer announcements during updates, and clear it on completion. Keep any live status meant to announce loading outside the busy region.
- Keep focus on the initiating control or its normal destination. Prefer static skeletons and respect `prefers-reduced-motion` for animated feedback. A standalone indeterminate indicator needs an accessible name. For native `<progress>`, omit `value` when progress is unknown.
- Check cold navigation and reload with the code chunk and API response delayed independently. Verify that the menu, header, actions, and content edges stay within a few pixels of their settled positions at wide and narrow widths, including buttons with longer translations. Inspect the first painted frame for a spinner flash. Confirm that ready actions work and empty or error states replace the placeholder. Use frame-by-frame recordings or the browser's Layout Shifts track to find movement during and after navigation.
