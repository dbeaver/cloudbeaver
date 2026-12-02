# Users pagination and sorting

The Users table loads results on scroll in batches of 100. `useOffsetPagination`
tracks the requested range; `UsersResource` owns requests and cached user records.
Each `UsersResourceFilterKey`, including its sort field and direction, has its own
page metadata.

## Frontend/backend contract

`getUsersList` calls
`listUsers(page: PageInput!, filter: AdminUserFilterInput!, order: AdminUserOrderInput)`.

- `page.offset` is the zero-based position in the **filtered** result set.
- `page.limit` is the maximum number of records to return.
- `filter.userIdMask` and `filter.enabledState` are sent on every page request.
- `order.field` accepts `USER_ID`, `AUTH_ROLE`, `ENABLED`, or `LAST_LOGIN`.
  `order.ascending` defaults to `true`.
- The server applies filtering and ordering before offset/limit. Equal sort
  values are ordered by `userId` ascending; missing roles and login timestamps
  are always last. Without `order`, the existing `userId` ascending order applies.
- The response is an array, without a total count or an explicit next-page flag.
  A full page permits another request; a short page establishes the end.
  Exactly 100, 200, etc. results therefore require one final empty request.

Changing the server filter or sorting discards the previous and destination page ranges,
resets the requested offset to zero, and clears the cached end/error state.
Returning to a previous filter starts a fresh query. Shared user records remain
available to other consumers. Responses started before a reset must not repopulate
the discarded pages or replace user records. Resets happen after the new target
commits, so speculative renders do not discard the current view's pages.

Refreshing the table also discards its pages and loads from offset zero, rather
than combining refreshed leading pages with stale trailing pages.

The table reads only the IDs belonging to its current pages. It does not add
matching records from the global user cache. Page IDs are read in server order,
regardless of when individual user records entered the shared cache.

## Column sorting

Name, role (when available), status, and last login use the DataGrid's existing
single-column sorting controls, including Enter/Space keyboard support. Sorting
cycles through ascending, descending, and reset to name ascending. Teams and
authentication methods are not sortable.

Local ID/new-user sorting is not applied: new users participate in the server's
order instead of being pinned above the sorted result.

## Result states

| Results             | Behavior                                                                                                                |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Multiple pages      | Append the next batch on scroll, using the same filter. Do not advance while the requested page is loading or outdated. |
| One short page      | Display the returned users and stop requesting pages.                                                                   |
| No results          | Display zero rows and stop requesting pages.                                                                            |
| Exactly a full page | Keep the displayed rows when the next request returns an empty array, then stop.                                        |

## Existing presentation and future filters

The current UI additionally applies its existing name/status predicates and the
role filter locally. Filtering by role is separate from sorting by role.

Role is not part of `AdminUserFilterInput` yet, so it only filters loaded users.
If local filtering hides all loaded users, the table automatically requests the
next page until a match is found or the server result ends.
Moving role or another filter to the server requires an optional API input,
regenerated SDK types, and inclusion in both `UsersResourceFilterKey` and the
request mapping. Every server-side filter must participate in the key so its
pages cannot be reused for a different query.

Before removing the local name predicate, agree on the search semantics:
the current frontend uses a case-insensitive literal substring, whereas the
backend uses SQL `LIKE` and database collation.

Regression scenarios include switching A → B → A with pending requests,
0/1/99/100/101/200 results, changing every sort direction after several pages,
equal sort values, missing login timestamps, refresh after several pages, and
creating, deleting, or changing a user's status while a filter is active.
