# Effect-native server configuration slice

## Release and generation

This slice pins `effect`, `@effect/atom-react`, and the official GraphQL
generator to **4.1.4**, verified against npm's published `latest` metadata and
the matching [`effect@4.1.4` source tag](https://github.com/Effect-TS/effect/tree/effect%404.1.4).
Relevant release-matched sources are `Context.ts`, `graphql/GraphQLClient.ts`,
`graphql/GraphQLProtocol.ts`, `reactivity/Atom.ts`, `reactivity/AtomRegistry.ts`,
and `packages/atom/react/src`. No v3 or unreleased-main APIs are used.

`core-sdk`'s `gql:gen` also runs `gql:effect`. The official generator reads the
existing server-configuration `.gql` documents and a temporary merged view of
the same backend SDL used by the existing generator. Generated operations,
input schemas, result schemas, and fragment schemas are ignored build outputs,
not additional handwritten contracts. Run `gql:effect` after changing its inputs;
`graphqlgen --check` checks the current outputs. Backend files are not changed.

The wire-level `configureServer` operation remains a **query**, as required by
the existing backend; product-configuration updates remain mutations.

## Responsibilities and public contracts

- `core-sdk/effect`: generated operations plus `graphQLProtocolLayer`.
  Effect's native GraphQL client handles encoding, response decoding, HTTP
  metadata, GraphQL errors (including HTTP 200), and explicit partial results.
  This domain uses strict results; an error-bearing partial result is not a
  configuration snapshot. Cancellation reaches native fetch's AbortSignal.
- `ServerConfigurationApi`: a native `Context.Service` with an inferred Effect
  factory for the three generated operations. Its construction requires the
  native GraphQL protocol. No service/implementation class pair.
- `ServerConfiguration`: native business capability with `readFresh`,
  `configure`, and `updateProduct`. It has no Atom, React, resource, or MobX
  imports. False write acknowledgements fail with `ConfigurationWriteRejected`;
  native typed GraphQL failures remain intact. Its factory infers dependencies.
  One semaphore serializes writes across both write operations.
- `state/createServerConfigurationState(layer, work)`: session Atom definitions for the
  native runtime, query, derived `distributed` state, mutation factory,
  latest-write projection, and invalidation revision. Integration Effects require
  the native `AtomRegistry` service; the feature creates no registry. Substantial
  work runs in the supplied native session operation scope.
- `composition/initializeServerConfiguration`: builds the domain Layer once in
  the session domain scope and lends those exact service values to Atom. A concrete
  binding atom publishes the feature state inside the session registry.
- `Effect/lifecycle/EffectRuntimeService`: native `Context.Service` for neutral
  application/session ownership. Its application registry publishes transition,
  ready, and failure states. Reset rejects old work, closes ingress, interrupts
  and awaits operations, disposes the registry, and closes the old domain scope
  before publishing a successor. React and imperative operations share the active
  session registry. These lifecycle guarantees still require behavioral validation.

The new files are grouped by responsibility:

```text
core-root/src/
  Effect/
    lifecycle/     application/session registry ownership and disposal
    react/         generic application/session providers
    compatibility/ legacy bootstrap adapter to native ownership
  ServerConfiguration/
    api/           generated-operation client service
    domain/        business capability
      errors/      domain failures
    state/         commands, atom definitions, and integration Effects
    composition/   native Layer construction and binding initialization
    compatibility/ legacy lifecycle/event/Promise and snapshot adapters
      errors/      legacy error adaptation
    react/         feature state hook
```

Business services needing freshness call the injected `ServerConfiguration.readFresh`,
not a cached UI read. Integration callers can use the state's `readFresh` Effect
or the bootstrap's `readFresh` boundary; both use the same runtime services as
the query and mutations, without populating a second cache. `readSnapshot` deliberately waits for the shared
UI query; its name does not imply a fresh business read.

## State policy

| Concern                    | Policy                                                                                                                                                                                                               |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Query identity             | One server-config query per authenticated session registry. Different registries never share snapshots or native service instances.                                                                                  |
| Request sharing            | Concurrent snapshot consumers observe one running query. There is no second Effect Cache.                                                                                                                            |
| Freshness                  | Explicit refresh, successful-write invalidation, and accepted existing server-event synchronization. No polling, automatic retry, or TTL masquerading as freshness.                                                  |
| Retention                  | The small singleton query stays alive until session disposal, including when its last React consumer unmounts. Feature unmount is not logout.                                                                        |
| Refresh                    | AsyncResult retains the previous success while waiting and on refresh failure. New session registries have no previous data.                                                                                         |
| Failure/retry              | Failure is retained until explicit refresh/invalidation. A query retry never replays a write.                                                                                                                        |
| In-flight invalidation     | Changing the revision interrupts the obsolete read and starts/requests its replacement. Obsolete completion cannot publish into the new query generation.                                                            |
| Mutations                  | Each integration invocation owns a separate native mutation atom. Editors must not submit overlapping commands to the same atom; independent callers get independent results. Writes share the domain semaphore.     |
| Success vs synchronization | Mutation failure is an AsyncResult failure. A committed write returns `Synchronized` or `RefreshFailed`; the latter is not a rejected write. Success invalidation runs in the protected post-acknowledgement region. |
| Cancellation               | Cancelling an integration write explicitly interrupts its atom even if a status view observes it. Aborted HTTP writes can have indeterminate server outcomes: never retry them automatically.                        |
| Disposal                   | Session disposal interrupts reads, mutations, pending integration waits, and native Layer scopes. Logout, reauthentication, user changes, and expiry replace the registry.                                           |

`Atom.fn({ concurrent: true })` is deliberately **not** used: in this release it
forks detached fibers that `Atom.Interrupt` alone does not stop while observed.
Independent invocation atoms already provide the concurrency required here.

Configuration is server-wide: project/connection selection does not change its
query identity. Future project/connection data must include those identities
and generations in its keys/lifetimes rather than borrowing this singleton.

## Presentation and compatibility boundaries

`EffectRuntimeProvider` integrates at the application render root and
supplies the active session registry. It has no server-configuration dependency.
The root supplies its application explicitly; React constructs no runtime. The
feature hook reads its concrete binding atom through native Atom React APIs,
without legacy DI, a feature-specific provider, or a generic service lookup.
`WelcomeDocs` uses Atom React bindings, not
an observer. The administration status view reads query and mutation AsyncResults
and offers **query-only** retry, with native button semantics and live status/
alert roles. It renders initial loading, background refresh, and write/refresh
failures without discarding previously successful query data.

This slice does not require Suspense: consumers read AsyncResult explicitly.
A future consumer can opt into the official Suspense binding under the existing
loading/error boundaries; background refresh must not hide successful data.

The existing multi-plugin configuration editor still owns its **local editable
FormPart drafts**, validation, tab contributions, and wizard workflow. The save
boundary now invokes the native mutation directly, and its distributed-server
snapshot comes from Atom. Its remaining observer tracks drafts, not server state.
Replacing that whole cross-plugin draft system is not claimed as completed here.

`ServerConfigResource` is an explicitly temporary one-way compatibility
projection for unmigrated CE/EE consumers. It contains no GraphQL SDK query.
Native invalidation outdates legacy dependents, native success supplies a cloned
snapshot, and session replacement clears the projection. Legacy refresh goes
back to the same native query without publishing another invalidation revision
(which would otherwise create an auto-load feedback loop). Mutable/null-erased
legacy generated types are confined to this clone/cast boundary.

`CustomGraphQLClient.fetchNative` is the external Promise/interceptor boundary.
Existing session/network/license interceptors see their expected legacy error
objects, while the native client still receives the original response envelope.
Existing upload/binary extension paths remain intact and are not claimed as
migrated. `/ws` remains the existing session-event protocol, not graphql-ws or
GraphQL SSE. Unsupported GraphQL subscriptions fail explicitly.

`EffectCompatibilityBootstrap` adapts the existing register/disposal slots to the
native owner, borrowing the product root's native transport through the temporary
SDK facade. Configuration domain construction is native and scoped.
`compatibility/ServerConfigurationBootstrap` adapts existing event/consent sources
and Promise callers. Subscriptions begin in `load`, after all plugins register
interceptors, and attach to the active generation's native ingress scope.
The expiry adapter and authentication request neutral session rotation; neither
owns configuration state or closes a session from its own business fiber.
Delayed synchronization confirmations are guarded against session replacement
and application disposal.

## Navigation proving case: native reads implemented, state migration in progress

Native generated operations and `NavigationApi`/`NavigationRead` now exist. The
production navigation resource path has not yet been replaced. See the
[migration ledger](../../../../../docs/effect-migration/implementation-status.md)
for current implementation and verification status.

Do not promote this singleton into a repository-wide query abstraction yet.
The existing `NavTreeResource`, `NavNodeInfoResource`, `navNodeChildren.gql`,
`NavNodeInfo.gql`, connection-folder event contributions, and resource-manager
tree synchronization establish the following next acceptance criteria:

1. A structurally equal Atom-family key must include session/project/connection
   generation, parent URI, offset, limit, and details/filter selection. Use
   Effect equality-capable keys, not arbitrary object identity. Equal keys share
   requests; different selections must not be mistaken for complete data.
2. Pagination is **offset/limit**, not cursor/pageInfo. Preserve ordered children,
   deduplication, and short-page truncation. A full page means “possibly more”,
   not a proven total. Refresh invalidates affected pages coherently.
3. Included details/filters have explicit completeness. Omitted fields do not
   erase previously loaded fields. An explicitly returned null is different
   from an omitted field. Completeness changes must trigger the needed read.
4. Parent/child URI relationships, root-parent completion, moves, rename, and
   descendant invalidation must remain coherent. Shared connection/navigation
   identity is a concrete reason for a narrowly scoped entity store, not a
   universal normalized-entity framework.
5. Reuse current session-event contributions for create/update/delete and
   connection/resource changes. Never reinterpret them as GraphQL subscriptions.
   Invalidation arriving during a page request must prevent obsolete page and
   entity merges, not merely refresh one displayed component.
6. No RequestResolver batching until the backend's actual operation semantics
   demonstrate that combining these lookups is safe. Start with shared keyed
   reads and bounded independent requests.

These are next-slice requirements, not passing navigation tests. Only singleton
query sharing/lifecycle semantics have been exercised so far. Navigation's
pagination, completeness, and relationship tests must precede broader adoption.

## Existing symbols changed

Extends via existing module/bootstrap registration, session-event multiplexing,
application body composition, and configuration form contributions. No new
plugin loader or host extension registry was introduced.

- **Registration:** `core-root` module registration, `Body`,
  `getServerConfigurationFormPart`, `ServerConfigurationPage`, and SDK generation/
  exports/scripts wire the new units into existing composition points.
- **Approved migration correction:** `GraphQLService`, `CustomGraphQLClient`,
  `ServerConfigResource`, `UserInfoResource`, `ServerConfigurationFormPart`,
  `ServerConfigurationInfoForm`, and `WelcomeDocs` integrate native transport,
  ownership, session disposal, save execution, and server-state subscriptions.
- **Transport correction:** `GQLError` tolerates a standard GraphQL error without
  `extensions`.

## Verification handoff

Before testing was paused at the user's request, the CE production bundle, EE
product build, CE workspace suite (777 passing tests), and EE suite (77 passing
tests) completed successfully. Existing skipped suites were not changed. Scoped
ESLint reported no errors; repository-wide ESLint still reports errors in
untouched files. Changed-file Prettier checks completed successfully.

The new slice tests and their test-only wiring were subsequently removed at the
user's request. After the neutral session/provider and folder refactor,
TypeScript project builds passed for `core-root`, `core-authentication`,
`core-app`, `plugin-administration`, and `plugin-help`. Focused ESLint reported
no errors, and the affected files passed Prettier checks. Tests were not added
or run. The earlier product-build and suite results above are historical, not
verification of the current working tree.

The existing dependency validator crashes without a TTY, rewrites manifests,
misclassifies production dependencies imported by tests, and does not recognize
the new React binding's required peer providers. Its generated manifest edits
were removed. Yarn installs resolve the new dependencies, but a clean dependency
validator result is still outstanding; its rules were not weakened.

Live backend, keyboard/screen-reader flow verification, and navigation's keyed
pagination/completeness/relationship proving case are outstanding. The form-draft,
legacy-resource projection, upload, and session-event boundaries above remain
intentional migration boundaries, not claims of a completed frontend conversion.
