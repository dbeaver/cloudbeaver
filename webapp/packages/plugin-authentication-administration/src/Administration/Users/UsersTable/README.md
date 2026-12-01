# Users pagination

The Users table loads results on scroll in batches of 100. `useOffsetPagination`
tracks the requested range; `UsersResource` owns requests and cached user records.
Each `UsersResourceFilterKey` has its own page metadata.

## Frontend/backend contract

`getUsersList` calls `listUsers(page: PageInput!, filter: AdminUserFilterInput!)`.

- `page.offset` is the zero-based position in the **filtered** result set.
- `page.limit` is the maximum number of records to return.
- `filter.userIdMask` and `filter.enabledState` are sent on every page request.
- The server applies filters before offset/limit and returns users in a stable
  `userId` order.
- The response is an array, without a total count or an explicit next-page flag.
  A full page permits another request; a short page establishes the end.
  Exactly 100, 200, etc. results therefore require one final empty request.

Changing the server filter discards the previous and destination page ranges,
resets the requested offset to zero, and clears the cached end/error state.
Returning to a previous filter starts a fresh query. Shared user records remain
available to other consumers. Responses started before a reset must not repopulate
the discarded pages or replace user records.

The table reads only the IDs belonging to its current pages. It does not add
matching records from the global user cache.

## Result states

| Results             | Behavior                                                                                                                |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Multiple pages      | Append the next batch on scroll, using the same filter. Do not advance while the requested page is loading or outdated. |
| One short page      | Display the returned users and stop requesting pages.                                                                   |
| No results          | Display zero rows and stop requesting pages.                                                                            |
| Exactly a full page | Keep the displayed rows when the next request returns an empty array, then stop.                                        |

## Existing presentation and future filters

The current UI additionally applies its existing name/status predicates and the
role filter locally, sorts loaded users by ID, and places newly created users
first. These presentation rules are separate from the server's pagination order.

Role is not part of `AdminUserFilterInput` yet, so it only filters loaded users.
Moving role or another filter to the server requires an optional API input,
regenerated SDK types, and inclusion in both `UsersResourceFilterKey` and the
request mapping. Every server-side filter must participate in the key so its
pages cannot be reused for a different query.

Before removing the local name predicate, agree on the search semantics:
the current frontend uses a case-insensitive literal substring, whereas the
backend uses SQL `LIKE` and database collation.

Regression scenarios include switching A → B → A with pending requests,
0/1/99/100/101/200 results, refresh after several pages, and creating, deleting,
or changing a user's status while a filter is active.
