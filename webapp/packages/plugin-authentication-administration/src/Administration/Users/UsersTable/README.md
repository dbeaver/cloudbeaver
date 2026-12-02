# Users pagination and sorting

The Users table requests consecutive pages of 100 users as the user scrolls:
offset 0, then 100, 200, and so on.
`useUsersTable` owns the current request, next offset, and ordered user IDs;
`UsersResource` provides the query and shared user cache.

## Frontend/backend contract

`getUsersList` calls
`listUsers(page: PageInput!, filter: AdminUserFilterInput!, order: AdminUserOrderInput)`.

- The table sends the next offset with a fixed `page.limit: 100`.
- The offset advances by the raw response length only after an accepted response,
  independently of duplicate IDs.
- Each request uses the current `filter.userIdMask`, `filter.enabledState`,
  and optional `filter.authRole`. Omitting the role includes all roles.
- `order.field` accepts `USER_ID`, `AUTH_ROLE`, `ENABLED`, or `LAST_LOGIN`.
  `order.ascending` defaults to `true`.
- The server applies filtering and ordering before offset/limit. Equal sort
  values are ordered by `userId` ascending; missing roles and login timestamps
  are always last. Without `order`, the existing `userId` ascending order applies.
- The response is an array, without a total count or an explicit next-page flag.
  A full page permits another request; a shorter response establishes the end.
  Exactly 100, 200, etc. results therefore require one additional empty request.

Changing filters or sorting clears the displayed IDs and starts a fresh request
at offset zero. Returning to a previous filter also starts a fresh request.
User creation, deletion, and role/status changes reload the first 100 users.
These requests start after the new view commits.

Refresh clears the displayed IDs and reloads the first page. Resetting pagination
also scrolls to the top. Loading more keeps the previous rows visible and appends
the next page. A failed request leaves its offset unchanged for a retry.

Only the latest request may update the shared cache and append displayed IDs.
Late responses and errors are ignored, including after unmount. User records remain
available to other consumers through the existing cache.

The table resolves its IDs in server order, independently of cache insertion order.
Each accepted response appends IDs in server order, excluding duplicates.
Pages are not a shared snapshot: concurrent changes can shift offsets and cause
missing rows or outdated ordering. Refresh rebuilds the list from the first page;
deduplication prevents repeated rows but does not recover skipped records.

The shared `useOffsetPagination`, `CachedResource`, and `ResourceOffsetPagination`
implementations are unchanged. Existing resource consumers retain their pagination.

## Column sorting

Name, role (when available), status, and last login use the DataGrid's existing
single-column sorting controls, including Enter/Space keyboard support. Sorting
cycles through ascending, descending, and reset to name ascending. Teams and
authentication methods are not sortable.

Local ID/new-user sorting is not applied: new users participate in the server's
order instead of being pinned above the sorted result.

## Result states

- Multiple pages: request the next offset on scroll and append the result.
  Do not request more while loading.
- One short page: display the returned users and stop requesting more.
- No results: display zero rows and stop requesting more.
- Exactly a full page: request the next page; if it is empty, retain the displayed
  rows and stop.

## Filtering and cache

Name, status, and role filtering run on the server before ordering and pagination.
The frontend displays the returned page without filtering it again. Each load
performs one request; further pages are requested by scrolling.

Name search follows the backend's SQL `LIKE` and database collation semantics,
including wildcard characters, rather than a local literal substring check.

User records stay in the shared `UsersResource` cache. The table keeps its own
ordered IDs and next offset; it does not cache pages for previous filters or sorts.
Changing the query always starts with a fresh first page.

Regression scenarios include switching A → B → A with pending requests,
0/1/99/100/101/200 results, changing every sort direction after several pages,
equal sort values, missing login timestamps, refresh after several pages, and
creating, deleting, or changing a user's status while a filter is active.
