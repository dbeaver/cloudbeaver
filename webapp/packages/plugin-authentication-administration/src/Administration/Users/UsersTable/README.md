# Users pagination and sorting

The Users table follows the Query Manager's growing-prefix approach: it requests
the first 100 users, then the first 200, 300, and so on as the user scrolls.
`useUsersTable` owns the current request, limit, and ordered user IDs;
`UsersResource` provides the query and shared user cache.

## Frontend/backend contract

`getUsersList` calls
`listUsers(page: PageInput!, filter: AdminUserFilterInput!, order: AdminUserOrderInput)`.

- The table always sends `page.offset: 0`.
- `page.limit` grows by 100 when more data is requested.
- Each request uses the current `filter.userIdMask`, `filter.enabledState`,
  and optional `filter.authRole`. Omitting the role includes all roles.
- `order.field` accepts `USER_ID`, `AUTH_ROLE`, `ENABLED`, or `LAST_LOGIN`.
  `order.ascending` defaults to `true`.
- The server applies filtering and ordering before offset/limit. Equal sort
  values are ordered by `userId` ascending; missing roles and login timestamps
  are always last. Without `order`, the existing `userId` ascending order applies.
- The response is an array, without a total count or an explicit next-page flag.
  A full prefix permits another request; a shorter response establishes the end.
  Exactly 100, 200, etc. results therefore require one additional larger request.

Changing filters or sorting clears the displayed IDs and starts a fresh request
with limit 100. Returning to a previous filter also starts a fresh request.
User creation, deletion, and role/status changes reload the first 100 users.
These requests start after the new view commits.

Refresh clears the displayed IDs and reloads the current limit. Loading more keeps
the previous complete result visible until its replacement arrives.

Only the latest request may update the shared cache and replace the displayed IDs.
Late responses and errors are ignored, including after unmount. User records remain
available to other consumers through the existing cache.

The table resolves its IDs in server order, independently of cache insertion order.
Each accepted response replaces the entire result; it is never appended to older
pages. This avoids combining rows from different snapshots when users change
between requests, at the cost of transferring the prefix again on each load.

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

- Multiple pages: increase the limit on scroll and replace the complete result.
  Do not request more while loading.
- One short page: display the returned users and stop requesting more.
- No results: display zero rows and stop requesting more.
- Exactly a full page: request a larger prefix; if its response is shorter than
  the new limit, display that response and stop.

## Existing presentation and future filters

The current UI additionally applies its existing name/status predicates.
Role filtering runs on the server before ordering and pagination, using the
existing security-controller role filter. Changing the role starts a fresh query,
just like other server-side filters. The table does not scan unfiltered pages to
find role matches.

Before removing the local name predicate, agree on the search semantics:
the current frontend uses a case-insensitive literal substring, whereas the
backend uses SQL `LIKE` and database collation.

Regression scenarios include switching A → B → A with pending requests,
0/1/99/100/101/200 results, changing every sort direction after several pages,
equal sort values, missing login timestamps, refresh after several pages, and
creating, deleting, or changing a user's status while a filter is active.
