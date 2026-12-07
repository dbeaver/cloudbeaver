/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import type { NavNodeInfo } from '@cloudbeaver/core-sdk/effect/navigation';
import { Context, Deferred, Effect, Layer, Option, type Scope } from 'effect';
import { Atom, AtomRegistry, AsyncResult } from 'effect/reactivity';

import type { NavigationIdentityProof, NavigationIdentityRead, NavigationIdentityResolution } from '../domain/NavigationIdentity.js';
import { NavigationRead, type NavigationSelection } from '../domain/NavigationRead.js';
import {
  navigationNode,
  navigationPartition,
  navigationQuery,
  nodeId,
  partitionId,
  queryId,
  type NavigationNodeRef,
  type NavigationPartitionKey,
  type NavigationQueryKey,
} from './NavigationKey.js';
import {
  emptyNavigationSnapshot,
  freezeNavigationValue,
  pruneNavigationSnapshot,
  recordRefs,
  type NavigationEntity,
  type NavigationField,
  type NavigationReadRecord,
  type NavigationReceipt,
  type NavigationSnapshot,
} from './NavigationSnapshot.js';
import { NavigationStateError } from './errors/NavigationStateError.js';
import type { NavigationReadDenied } from './errors/NavigationReadDenied.js';
import { hasNavigationCycle, mergeNavigationRead, type NavigationReadPatch } from './mergeNavigationRead.js';
import { navigationChildrenWindow, type NavigationChildrenWindow } from './navigationChildrenWindow.js';
import { navigationPagePredecessor } from './navigationPagePredecessor.js';
import { acquireNavigationWindow, type NavigationWindow } from './NavigationWindow.js';

export type NavigationOwnedWork = <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;

export type NavigationStateOptions = {
  readonly sessionIncarnation: string;
  readonly resolveRead: (read: NavigationIdentityRead, proof: NavigationIdentityProof) => NavigationIdentityResolution | null;
  readonly identityRevision: () => string;
  readonly isCurrentPartition: (partition: NavigationPartitionKey) => boolean;
  readonly root: NavigationNodeRef | null;
  readonly admitChildren: (node: NavigationNodeRef) => Effect.Effect<() => void, NavigationReadDenied>;
};

export type NavigationInvalidation =
  | { readonly _tag: 'ActivePartitions'; readonly partitions: readonly NavigationPartitionKey[] }
  | { readonly _tag: 'Partition' | 'ClosePartition'; readonly partition: NavigationPartitionKey }
  | { readonly _tag: 'Parent'; readonly parent: NavigationNodeRef }
  | { readonly _tag: 'Paths'; readonly refs: readonly NavigationNodeRef[] }
  | { readonly _tag: 'Created'; readonly node: NavigationNodeRef; readonly parent: NavigationNodeRef }
  | { readonly _tag: 'Subtree' | 'Remove'; readonly node: NavigationNodeRef };

export type NavigationReadView = {
  readonly record: NavigationReadRecord;
  readonly entities: readonly NavigationEntity[];
};

type NavigationReadService = Context.Service.Shape<typeof NavigationRead>;

export type NavigationQueryError =
  Effect.Error<ReturnType<NavigationReadService[keyof NavigationReadService]>> | NavigationStateError | NavigationReadDenied;

export type NavigationQueryLease = {
  readonly key: NavigationQueryKey;
  readonly atom: Atom.Atom<AsyncResult.AsyncResult<NavigationReadView, NavigationQueryError>>;
  readonly readSnapshot: Effect.Effect<NavigationReadView, NavigationQueryError>;
  readonly retry: Effect.Effect<void>;
};

type NavigationQueryEntry = {
  readonly key: NavigationQueryKey;
  readonly demand: Atom.Writable<boolean>;
  readonly query: Atom.Atom<AsyncResult.AsyncResult<NavigationReceipt | null, NavigationQueryError>>;
  readonly atom: Atom.Atom<AsyncResult.AsyncResult<NavigationReadView, NavigationQueryError>>;
};

export type NavigationState = {
  readonly acquire: (key: NavigationQueryKey) => Effect.Effect<NavigationQueryLease, never, Scope.Scope>;
  readonly acquireEntity: (ref: NavigationNodeRef) => Effect.Effect<Atom.Atom<NavigationEntity | null>, never, Scope.Scope>;
  readonly entity: (ref: NavigationNodeRef) => Atom.Atom<NavigationEntity | null>;
  readonly entityByUri: (uri: string) => Atom.Atom<NavigationEntity | null>;
  readonly entitiesByUri: Atom.Atom<ReadonlyMap<string, NavigationEntity | null>>;
  readonly nodeWaiting: (uri: string) => Atom.Atom<boolean>;
  readonly findCurrentEntity: (uri: string) => NavigationEntity | null;
  readonly childrenWindow: (key: Extract<NavigationQueryKey, { readonly _tag: 'Children' }>) => Atom.Atom<NavigationChildrenWindow>;
  readonly openWindow: (
    key: Omit<Extract<NavigationQueryKey, { readonly _tag: 'Children' }>, 'offset'>,
  ) => Effect.Effect<NavigationWindow, never, Scope.Scope>;
  readonly snapshot: Atom.Atom<NavigationSnapshot>;
  readonly invalidate: (impact: NavigationInvalidation) => Effect.Effect<void>;
  readonly invalidateMany: (impacts: readonly NavigationInvalidation[]) => Effect.Effect<void>;
  readonly invalidateListings: (matches: (path: string) => boolean) => Effect.Effect<void>;
  readonly invalidatePaths: (matches: (path: string) => boolean) => Effect.Effect<void>;
  readonly invalidateNodeReads: (matches: (path: string) => boolean) => Effect.Effect<void>;
  readonly canOperate: (ref: NavigationNodeRef) => boolean;
  readonly capturePublication: (refs: readonly NavigationNodeRef[]) => () => boolean;
  readonly resolveUri: (uri: string, selection: NavigationSelection) => Effect.Effect<NavigationNodeRef, NavigationQueryError>;
  readonly resolveSubject: (
    uri: string,
  ) => Effect.Effect<{ readonly node: NavigationNodeRef; readonly parent: NavigationNodeRef | null }, NavigationQueryError>;
  readonly readRevealPath: (uri: string) => Effect.Effect<readonly string[], NavigationQueryError>;
  readonly readAncestry: (target: NavigationNodeRef | string) => Effect.Effect<NavigationReadView, NavigationQueryError>;
  readonly readSnapshot: (key: NavigationQueryKey) => Effect.Effect<NavigationReadView, NavigationQueryError>;
  readonly refreshSnapshot: (key: NavigationQueryKey) => Effect.Effect<NavigationReadView, NavigationQueryError>;
};

function containsPartition(owner: NavigationPartitionKey, candidate: NavigationPartitionKey): boolean {
  return (
    owner.sessionIncarnation === candidate.sessionIncarnation &&
    (owner.projectId === null || (owner.projectId === candidate.projectId && owner.projectIncarnation === candidate.projectIncarnation)) &&
    (owner.connectionId === null ||
      (owner.connectionId === candidate.connectionId && owner.connectionIncarnation === candidate.connectionIncarnation))
  );
}

function staleField<A>(field: NavigationField<A> | null): NavigationField<A> | null {
  return field === null || field.stale ? field : Object.freeze({ ...field, stale: true });
}

export function createNavigationState(
  layer: Layer.Layer<NavigationRead>,
  work: NavigationOwnedWork,
  options: NavigationStateOptions,
): Effect.Effect<NavigationState, never, AtomRegistry.AtomRegistry | Scope.Scope> {
  const sessionIncarnation = options.sessionIncarnation;
  const capturePartition = (partition: NavigationPartitionKey) => {
    const captured = navigationPartition(partition);

    if (captured.sessionIncarnation !== sessionIncarnation) {
      throw new TypeError('Navigation state cannot borrow another session incarnation');
    }

    return captured;
  };

  const captureRef = (ref: NavigationNodeRef) => navigationNode(capturePartition(ref.partition), ref.uri);
  const root = options.root === null ? null : captureRef(options.root);
  const sessionPartition = navigationPartition({
    sessionIncarnation,
    projectId: null,
    projectIncarnation: null,
    connectionId: null,
    connectionIncarnation: null,
  });

  return Effect.gen(function* acquireNavigationState() {
    const scope = yield* Effect.scope;
    const registry = yield* AtomRegistry.AtomRegistry;
    const runtime = Atom.runtime(layer);
    const snapshot = Atom.make<NavigationSnapshot>(emptyNavigationSnapshot());
    const revision = Atom.make(0);
    const leasedKeys = Atom.make<Readonly<Record<string, NavigationQueryKey>>>(Object.freeze({}));
    yield* Atom.mount(runtime);
    yield* Atom.mount(snapshot);
    yield* Atom.mount(revision);
    yield* Atom.mount(leasedKeys);

    let live = true;
    let epoch = 0;
    let ticket = 0;
    const stopped = Deferred.makeUnsafe<void>();
    const listingRevisions = new Map<string, number>();
    const partitionRevisions = new Map<string, { readonly partition: NavigationPartitionKey; readonly revision: number }>();
    const closed = new Map<string, NavigationPartitionKey>();
    const removed = new Map<string, ReadonlySet<string>>();
    const queries = new Set<string>();
    const queryLeases = new Map<string, number>();
    const entityLeases = new Map<string, number>();
    const activeDemands = new Map<string, Atom.Writable<boolean>>();

    const captureKey = (key: NavigationQueryKey) => navigationQuery({ ...key, node: captureRef(key.node) });
    const unavailable = (ref: NavigationNodeRef): NavigationStateError | null => {
      if (!options.isCurrentPartition(ref.partition) || [...closed.values()].some(partition => containsPartition(partition, ref.partition))) {
        return new NavigationStateError({ reason: 'ClosedPartition', nodePath: ref.uri });
      }

      return removed.has(nodeId(ref)) ? new NavigationStateError({ reason: 'Removed', nodePath: ref.uri }) : null;
    };

    const generation = (ref: NavigationNodeRef) => {
      let value = listingRevisions.get(nodeId(ref)) ?? 0;

      for (const entry of partitionRevisions.values()) {
        if (containsPartition(entry.partition, ref.partition)) {
          value = Math.max(value, entry.revision);
        }
      }

      return value;
    };

    const capturePublication = (input: NavigationNodeRef) => {
      const ref = captureRef(input);
      const captured = generation(ref);

      return () =>
        live &&
        options.isCurrentPartition(ref.partition) &&
        ![...closed.values()].some(partition => containsPartition(partition, ref.partition)) &&
        generation(ref) === captured;
    };

    const prune = () => {
      registry.set(snapshot, pruneNavigationSnapshot(registry.get(snapshot), queries, new Set(entityLeases.keys())));
    };

    const checkedRegistry = (get: Atom.AtomContext) => {
      if (get.registry !== registry) {
        throw new TypeError('Navigation atoms belong to their acquiring registry');
      }
    };

    const prepare = <A>(key: NavigationQueryKey, f: () => A) =>
      Effect.try({
        try: f,
        catch: error =>
          error instanceof NavigationStateError ? error : new NavigationStateError({ reason: 'InvalidResponse', nodePath: key.node.uri }),
      });

    const rootEdges = (ref: NavigationNodeRef): NavigationReadPatch['edges'] =>
      root !== null && nodeId(ref) === nodeId(root) ? [{ child: root, parent: null }] : [];

    const acceptedProof: NavigationIdentityProof = uri => {
      const current = registry.get(snapshot);
      const matches = Object.values(current.entities).filter(entity => entity.ref.uri === uri);

      if (matches.length !== 1) {
        return null;
      }

      const chain: { readonly ref: NavigationNodeRef; readonly node: NavNodeInfo }[] = [];
      const visited = new Set<string>();
      let ref = matches[0]!.ref;

      while (root === null || nodeId(ref) !== nodeId(root)) {
        const id = nodeId(ref);
        const entity = current.entities[id];

        if (visited.has(id) || unavailable(ref) !== null || !entity?.base || entity.base.stale || !entity.parent || entity.parent.stale) {
          return null;
        }

        visited.add(id);
        chain.push({ ref, node: entity.base.value });

        if (entity.parent.value === null) {
          return null;
        }

        ref = entity.parent.value;
      }

      return unavailable(ref) === null ? chain : null;
    };

    const resolve = (read: NavigationIdentityRead, key: NavigationQueryKey, current: () => boolean) =>
      prepare(key, () => {
        if (!current()) {
          throw new NavigationStateError({ reason: 'Superseded', nodePath: key.node.uri });
        }

        const resolution = options.resolveRead(read, acceptedProof);

        if (resolution === null) {
          return null;
        }

        const nodes = [read.node, ...read.children, ...(read.ancestors ?? [])];
        const refs = [resolution.node, ...resolution.children, ...resolution.ancestors].map(captureRef);

        if (
          nodes.length !== refs.length ||
          resolution.children.length !== read.children.length ||
          resolution.ancestors.length !== (read.ancestors?.length ?? 0) ||
          nodeId(refs[0]!) !== nodeId(key.node) ||
          nodes.some(
            (node, index) =>
              node.uri !== refs[index]!.uri ||
              node.projectId !== refs[index]!.partition.projectId ||
              unavailable(refs[index]!) !== null ||
              (key._tag !== 'FullName' &&
                ((key.selection.withDetails && node.nodeDetails === undefined) || (key.selection.withFilters && node.filter === undefined))),
          )
        ) {
          throw new NavigationStateError({ reason: 'InvalidResponse', nodePath: key.node.uri });
        }

        return {
          nodes: nodes.map((node, index) => ({ node, ref: refs[index]! })),
          resolution: Object.freeze({
            node: refs[0]!,
            children: Object.freeze(refs.slice(1, read.children.length + 1)),
            ancestors: Object.freeze(refs.slice(read.children.length + 1)),
          }),
        };
      });

    const fetchPatch = (key: NavigationQueryKey, requestTicket: number, listingGeneration: number, current: () => boolean) =>
      Effect.gen(function* fetchNavigationPatch() {
        const check = Effect.suspend(() => (current() ? Effect.void : Effect.interrupt));
        yield* check;
        const service = yield* NavigationRead;
        const evidence = { ticket: requestTicket, stale: false } as const;

        const resolveWithAncestors = (read: NavigationIdentityRead) =>
          Effect.gen(function* resolveNavigationRead() {
            const resolved = yield* resolve(read, key, current);

            if (resolved !== null) {
              return { ...resolved, read };
            }

            let complete = read;

            if (key._tag !== 'FullName' && read.ancestors === null) {
              const result = yield* service.readAncestorsFresh({ nodePath: key.node.uri, selection: key.selection });
              yield* check;
              yield* prepare(key, () => {
                if (
                  result.nodePath !== key.node.uri ||
                  result.node.uri !== read.node.uri ||
                  result.node.projectId !== read.node.projectId ||
                  result.node.nodeType !== read.node.nodeType
                ) {
                  throw new NavigationStateError({ reason: 'InvalidResponse', nodePath: key.node.uri });
                }
              });

              complete = { ...read, ancestors: result.ancestors };
            }

            const fallback = yield* resolve(complete, key, current);

            return fallback === null
              ? yield* Effect.fail(new NavigationStateError({ reason: 'UnresolvedIdentity', nodePath: key.node.uri }))
              : { ...fallback, read: complete };
          });

        const ancestryEdges = (node: NavigationNodeRef, ancestors: readonly NavigationNodeRef[]): NavigationReadPatch['edges'] => {
          const chain = [node, ...ancestors];

          if (root !== null && nodeId(chain[chain.length - 1]!) !== nodeId(root)) {
            chain.push(root);
          }

          if (new Set(chain.map(nodeId)).size !== chain.length) {
            throw new NavigationStateError({ reason: 'InvalidResponse', nodePath: key.node.uri });
          }

          return [...chain.slice(0, -1).map((child, index) => ({ child, parent: chain[index + 1]! })), ...rootEdges(chain[chain.length - 1]!)];
        };

        switch (key._tag) {
          case 'Children': {
            const result = yield* service.readChildrenFresh({
              parentPath: key.node.uri,
              offset: key.offset,
              limit: key.limit,
              selection: key.selection,
              withObjectProperties: key.withObjectProperties,
            });

            yield* check;

            yield* prepare(key, () => {
              if (
                result.parent.uri !== key.node.uri ||
                result.parentPath !== key.node.uri ||
                result.offset !== key.offset ||
                result.limit !== key.limit ||
                result.returnedCount !== result.children.length ||
                result.returnedCount > key.limit ||
                result.endOffset !== (result.returnedCount < key.limit ? key.offset + result.returnedCount : null) ||
                (key.withObjectProperties &&
                  (result.objectRows?.length !== result.returnedCount ||
                    result.objectRows.some((row, index) => row.uri !== result.children[index]?.uri)))
              ) {
                throw new NavigationStateError({ reason: 'InvalidResponse', nodePath: key.node.uri });
              }
            });

            const { nodes, resolution, read } = yield* resolveWithAncestors({ node: result.parent, children: result.children, ancestors: null });

            return yield* prepare(key, (): NavigationReadPatch => ({
              identity: read,
              nodes,
              edges: [
                ...resolution.children.map(child => ({ child, parent: resolution.node })),
                ...(read.ancestors === null ? rootEdges(resolution.node) : ancestryEdges(resolution.node, resolution.ancestors)),
              ],
              record: Object.freeze({
                ...evidence,
                key,
                generation: listingGeneration,
                slots: Object.freeze(resolution.children),
                returnedCount: result.returnedCount,
                endOffset: result.endOffset,
                ...(key.withObjectProperties && result.objectRows && { objectRows: freezeNavigationValue(result.objectRows) }),
              }),
            }));
          }
          case 'Node': {
            const result = yield* service.readNodeFresh({
              nodePath: key.node.uri,
              selection: key.selection,
              withObjectProperties: key.withObjectProperties,
            });
            yield* check;
            yield* prepare(key, () => {
              if (result.nodePath !== key.node.uri || (key.withObjectProperties && result.objectRow?.uri !== key.node.uri)) {
                throw new NavigationStateError({ reason: 'InvalidResponse', nodePath: key.node.uri });
              }
            });

            const { nodes, resolution, read } = yield* resolveWithAncestors({ node: result.node, children: [], ancestors: null });

            return yield* prepare(key, (): NavigationReadPatch => ({
              identity: read,
              nodes,
              edges: read.ancestors === null ? rootEdges(resolution.node) : ancestryEdges(resolution.node, resolution.ancestors),
              record: Object.freeze({
                ...evidence,
                key,
                ancestors: Object.freeze(resolution.ancestors),
                ...(key.withObjectProperties && result.objectRow && { objectRow: freezeNavigationValue(result.objectRow) }),
              }),
            }));
          }
          case 'Ancestors': {
            const result = yield* service.readAncestorsFresh({ nodePath: key.node.uri, selection: key.selection });
            yield* check;
            yield* prepare(key, () => {
              if (result.nodePath !== key.node.uri) {
                throw new NavigationStateError({ reason: 'InvalidResponse', nodePath: key.node.uri });
              }
            });

            const { nodes, resolution } = yield* resolveWithAncestors({ node: result.node, children: [], ancestors: result.ancestors });

            return yield* prepare(key, (): NavigationReadPatch => {
              const edges = ancestryEdges(resolution.node, resolution.ancestors);
              return {
                identity: { node: result.node, children: [], ancestors: result.ancestors },
                nodes,
                edges,
                record: Object.freeze({
                  ...evidence,
                  key,
                  ancestors: Object.freeze(edges.flatMap(edge => (edge.parent === null ? [] : [edge.parent]))),
                }),
              };
            });
          }
          case 'FullName': {
            const result = yield* service.readFullNameFresh(key.node.uri);
            yield* check;

            return yield* prepare(key, (): NavigationReadPatch => {
              if (result.nodePath !== key.node.uri) {
                throw new NavigationStateError({ reason: 'InvalidResponse', nodePath: key.node.uri });
              }

              return {
                nodes: [],
                edges: rootEdges(key.node),
                fullName: { ref: key.node, value: result.fullName },
                record: Object.freeze({ ...evidence, key, ancestors: Object.freeze([]) }),
              };
            });
          }
        }
      });

    const previousPage = Atom.family((key: NavigationQueryKey) =>
      Atom.make(get => {
        checkedRegistry(get);
        return navigationPagePredecessor(Object.values(get(leasedKeys)), key);
      }),
    );

    const readUriAncestry = <A, E>(
      uri: string,
      input: NavigationSelection,
      project: (result: Effect.Success<ReturnType<NavigationReadService['readAncestorsFresh']>>) => Effect.Effect<A, E>,
    ) => {
      const selection = Object.freeze({ withDetails: input.withDetails === true, withFilters: input.withFilters === true });

      return work(
        Effect.gen(function* resolveNavigationUri() {
          if (!uri) {
            return yield* Effect.fail(new NavigationStateError({ reason: 'InvalidUri', nodePath: uri }));
          }

          const dispatchedEpoch = epoch;
          const identityRevision = options.identityRevision();
          const current = () => live && epoch === dispatchedEpoch && options.identityRevision() === identityRevision;
          const check = Effect.suspend(() =>
            current() ? Effect.void : Effect.fail(new NavigationStateError({ reason: 'Superseded', nodePath: uri })),
          );

          yield* check;
          const services = yield* AtomRegistry.getResult(registry, runtime, { suspendOnWaiting: true });
          yield* check;
          const service = yield* Effect.provideContext(NavigationRead, services);
          const exit = yield* Effect.exit(service.readAncestorsFresh({ nodePath: uri, selection }));
          yield* check;
          const result = yield* exit;
          const value = yield* project(result);
          yield* check;

          return value;
        }),
      );
    };

    const readRevealPath = (uri: string) =>
      readUriAncestry(uri, { withDetails: false, withFilters: false }, result =>
        Effect.suspend(() => {
          const path = result.ancestors.map(node => node.uri).reverse();
          const rootUri = root?.uri;

          if (
            result.node.uri !== uri ||
            path.some((ancestor, index) => !ancestor || ancestor === uri || (ancestor === rootUri && index !== 0)) ||
            new Set(path).size !== path.length
          ) {
            return Effect.fail(new NavigationStateError({ reason: 'InvalidResponse', nodePath: uri }));
          }

          if (rootUri !== undefined && path[0] !== rootUri) {
            path.unshift(rootUri);
          }

          return Effect.succeed(Object.freeze(path));
        }),
      );

    const resolveAncestry = (uri: string, selection: NavigationSelection) =>
      readUriAncestry(uri, selection, result =>
        Effect.try({
          try: () => {
            if (result.nodePath !== uri || result.node.uri !== uri) {
              throw new NavigationStateError({ reason: 'InvalidResponse', nodePath: uri });
            }

            const read: NavigationIdentityRead = { node: result.node, children: [], ancestors: result.ancestors };
            const resolution = options.resolveRead(read, acceptedProof);

            if (resolution === null) {
              throw new NavigationStateError({ reason: 'UnresolvedIdentity', nodePath: uri });
            }

            const nodes = [result.node, ...result.ancestors];
            const refs = [resolution.node, ...resolution.ancestors].map(captureRef);

            if (
              resolution.children.length !== 0 ||
              nodes.length !== refs.length ||
              new Set(refs.map(nodeId)).size !== refs.length ||
              nodes.some(
                (node, index) =>
                  node.uri !== refs[index]!.uri ||
                  node.projectId !== refs[index]!.partition.projectId ||
                  unavailable(refs[index]!) !== null ||
                  (result.selection.withDetails && node.nodeDetails === undefined) ||
                  (result.selection.withFilters && node.filter === undefined),
              )
            ) {
              throw new NavigationStateError({ reason: 'InvalidResponse', nodePath: uri });
            }

            return { node: refs[0]!, parent: refs[1] ?? (root?.uri === uri ? null : root) };
          },
          catch: error => (error instanceof NavigationStateError ? error : new NavigationStateError({ reason: 'InvalidResponse', nodePath: uri })),
        }),
      );

    const resolveUri = (uri: string, selection: NavigationSelection) => Effect.map(resolveAncestry(uri, selection), subject => subject.node);

    const family = Atom.family((key: NavigationQueryKey): NavigationQueryEntry => {
      const id = queryId(key);
      const demand = Atom.make(false);
      const query = runtime.atom(get => {
        checkedRegistry(get);
        const count = get(demand);
        get(revision);

        if (!live || !count) {
          return Effect.succeed<NavigationReceipt | null>(null);
        }

        const error = unavailable(key.node);

        if (error !== null) {
          return Effect.fail(error);
        }

        const dispatchedEpoch = epoch;
        const dispatchedIdentityRevision = options.identityRevision();
        const listingGeneration = generation(key.node);
        const preceding = get(previousPage(key));
        let active = true;
        get.addFinalizer(() => {
          active = false;
        });

        const current = () =>
          live &&
          active &&
          epoch === dispatchedEpoch &&
          options.identityRevision() === dispatchedIdentityRevision &&
          registry.get(demand) &&
          generation(key.node) === listingGeneration &&
          unavailable(key.node) === null;

        const ordered =
          preceding === null
            ? Effect.succeed(true)
            : Effect.flatMap(get.result(family(preceding).query, { suspendOnWaiting: true }), receipt =>
                Effect.suspend(() => {
                  if (receipt === null) {
                    return Effect.succeed(false);
                  }

                  const previous = registry.get(snapshot).reads[queryId(preceding)];

                  if (
                    !previous ||
                    !('slots' in previous) ||
                    previous.ticket !== receipt.ticket ||
                    previous.stale ||
                    previous.generation !== listingGeneration
                  ) {
                    return Effect.fail(new NavigationStateError({ reason: 'Superseded', nodePath: key.node.uri }));
                  }

                  return Effect.succeed(previous.endOffset === null || key._tag !== 'Children' || key.offset < previous.endOffset);
                }),
              );

        return work(
          Effect.flatMap(ordered, shouldRead =>
            Effect.suspend(() => {
              if (!current()) {
                return Effect.interrupt;
              }

              if (!shouldRead) {
                return Effect.succeed(null);
              }

              const read = Effect.suspend(() => {
                if (!current()) {
                  return Effect.interrupt;
                }

                return fetchPatch(key, ++ticket, listingGeneration, current);
              });

              const admittedRead =
                key._tag === 'Children' || key._tag === 'Ancestors' || key._tag === 'FullName' || (key._tag === 'Node' && key.withObjectProperties)
                  ? Effect.flatMap(options.admitChildren(key.node), confirm =>
                      Effect.provideService(read, GraphQLRequestAdmission, {
                        enter: () => {
                          if (!current()) {
                            throw new NavigationStateError({ reason: 'Superseded', nodePath: key.node.uri });
                          }

                          confirm();
                        },
                      }),
                    )
                  : read;

              return Effect.flatMap(admittedRead, patch =>
                Effect.suspend(() => {
                  if (!current()) {
                    return Effect.interrupt;
                  }

                  const refs = [
                    ...recordRefs(patch.record),
                    ...patch.nodes.map(node => node.ref),
                    ...patch.edges.flatMap(edge => (edge.parent === null ? [edge.child] : [edge.child, edge.parent])),
                  ];

                  const error = refs.map(unavailable).find(error => error !== null);

                  if (error) {
                    return Effect.fail(error);
                  }

                  const previous = registry.get(snapshot);

                  if (patch.identity) {
                    const resolved = options.resolveRead(patch.identity, acceptedProof);
                    const refs = resolved === null ? [] : [resolved.node, ...resolved.children, ...resolved.ancestors];

                    if (refs.length !== patch.nodes.length || refs.some((ref, index) => nodeId(ref) !== nodeId(patch.nodes[index]!.ref))) {
                      return Effect.fail(new NavigationStateError({ reason: 'Superseded', nodePath: key.node.uri }));
                    }
                  }

                  const requestTicket = patch.record.ticket;

                  if ((previous.reads[id]?.ticket ?? 0) > requestTicket) {
                    return Effect.interrupt;
                  }

                  if (
                    patch.edges.some(edge => {
                      const accepted = previous.entities[nodeId(edge.child)]?.parent;
                      return (
                        accepted !== null &&
                        accepted !== undefined &&
                        accepted.ticket > requestTicket &&
                        (accepted.value === null ? null : nodeId(accepted.value)) !== (edge.parent === null ? null : nodeId(edge.parent))
                      );
                    })
                  ) {
                    return Effect.fail(new NavigationStateError({ reason: 'Superseded', nodePath: key.node.uri }));
                  }

                  const next = pruneNavigationSnapshot(mergeNavigationRead(previous, key, patch), queries, new Set(entityLeases.keys()));

                  if (hasNavigationCycle(next)) {
                    return Effect.fail(new NavigationStateError({ reason: 'InvalidResponse', nodePath: key.node.uri }));
                  }

                  const receipt = Object.freeze({ queryId: id, ticket: requestTicket });

                  if (!current()) {
                    return Effect.interrupt;
                  }

                  Atom.batch(() => {
                    registry.set(snapshot, next);
                    get.setSelf(AsyncResult.success<NavigationReceipt | null>(receipt));
                  });

                  return Effect.succeed(receipt);
                }),
              );
            }),
          ),
        );
      });

      const atom = Atom.make(get => {
        checkedRegistry(get);
        const count = get(demand);

        if (!live || !count) {
          return AsyncResult.initial<NavigationReadView, NavigationQueryError>();
        }

        const status = get(query);
        const current = get(snapshot);

        const error = unavailable(key.node);

        if (error !== null) {
          return AsyncResult.fail(error);
        }

        const record = current.reads[id];

        if (status._tag === 'Success' && !status.waiting && status.value === null) {
          return AsyncResult.fail(new NavigationStateError({ reason: 'BeyondListingEnd', nodePath: key.node.uri }));
        }

        if (!record) {
          return status._tag === 'Failure'
            ? AsyncResult.failure<NavigationReadView, NavigationQueryError>(status.cause, { waiting: status.waiting })
            : AsyncResult.initial<NavigationReadView, NavigationQueryError>(status.waiting);
        }

        const entities = recordRefs(record).map(ref => current.entities[nodeId(ref)]);

        if (entities.some(entity => entity === undefined)) {
          return AsyncResult.fail(new NavigationStateError({ reason: 'InvalidResponse', nodePath: key.node.uri }));
        }

        const view: NavigationReadView = Object.freeze({
          record,
          entities: Object.freeze(entities.filter((entity): entity is NavigationEntity => entity !== undefined)),
        });

        const success = AsyncResult.success(view, { waiting: status.waiting || status._tag === 'Initial' });

        return status._tag === 'Failure'
          ? AsyncResult.failure(status.cause, { previousSuccess: Option.some(success), waiting: status.waiting })
          : success;
      });

      return { key, demand, query, atom };
    });

    const entity = Atom.family((ref: NavigationNodeRef) =>
      Atom.make(get => {
        checkedRegistry(get);
        return get(snapshot).entities[nodeId(ref)] ?? null;
      }),
    );

    const entitiesByUri = Atom.make((get): ReadonlyMap<string, NavigationEntity | null> => {
      checkedRegistry(get);
      const byUri = new Map<string, NavigationEntity | null>();

      for (const entity of Object.values(get(snapshot).entities)) {
        const { uri } = entity.ref;

        if (unavailable(entity.ref) === null) {
          byUri.set(uri, byUri.has(uri) ? null : entity);
        }
      }

      return byUri;
    });

    const entityByUri = Atom.family((uri: string) =>
      Atom.make(get => {
        checkedRegistry(get);

        return get(entitiesByUri).get(uri) ?? null;
      }),
    );

    const nodeQueriesByUri = Atom.make(get => {
      const byUri = new Map<string, NavigationQueryKey[]>();

      for (const key of Object.values(get(leasedKeys))) {
        if (key._tag === 'Node' || key._tag === 'Ancestors') {
          const keys = byUri.get(key.node.uri) ?? [];
          keys.push(key);
          byUri.set(key.node.uri, keys);
        }
      }

      return byUri;
    });

    const nodeWaiting = Atom.family((uri: string) =>
      Atom.make(get => {
        checkedRegistry(get);

        return (
          get(nodeQueriesByUri)
            .get(uri)
            ?.some(key => get(family(key).atom).waiting) ?? false
        );
      }),
    );

    const childrenWindow = Atom.family((key: Extract<NavigationQueryKey, { readonly _tag: 'Children' }>) =>
      Atom.make(get => {
        checkedRegistry(get);
        return navigationChildrenWindow(get(snapshot), key);
      }),
    );

    const acquire = (input: NavigationQueryKey): Effect.Effect<NavigationQueryLease, never, Scope.Scope> => {
      const key = captureKey(input);
      return Effect.acquireRelease(
        Effect.sync(() => {
          if (!live) {
            throw new Error('Navigation state scope is closed');
          }

          const entry = family(key);
          const id = queryId(key);
          queries.add(id);
          activeDemands.set(id, entry.demand);
          const count = queryLeases.get(id) ?? 0;
          queryLeases.set(id, count + 1);

          if (count === 0) {
            Atom.batch(() => {
              registry.set(leasedKeys, Object.freeze({ ...registry.get(leasedKeys), [id]: key }));
              registry.set(entry.demand, true);
            });
          }

          const unmountDemand = registry.mount(entry.demand);
          const unmount = registry.mount(entry.atom);
          const released = Deferred.makeUnsafe<void>();
          let leased = true;

          return {
            key,
            atom: entry.atom,
            readSnapshot: work(
              Effect.suspend(() =>
                live && leased
                  ? Effect.raceFirst(
                      Atom.getResult(entry.atom, { suspendOnWaiting: true }).pipe(Effect.provideService(AtomRegistry.AtomRegistry, registry)),
                      Effect.andThen(Effect.raceFirst(Deferred.await(stopped), Deferred.await(released)), Effect.interrupt),
                    )
                  : Effect.interrupt,
              ),
            ),
            retry: Effect.sync(() => {
              if (live && leased && registry.get(entry.demand) && !registry.get(entry.query).waiting) {
                registry.refresh(entry.query);
              }
            }),
            release: () => {
              leased = false;
              Deferred.doneUnsafe(released, Effect.void);
              Atom.batch(() => {
                if (live) {
                  const remaining = (queryLeases.get(id) ?? 1) - 1;

                  if (remaining > 0) {
                    queryLeases.set(id, remaining);
                  } else {
                    queryLeases.delete(id);
                    registry.set(entry.demand, false);
                    queries.delete(id);
                    activeDemands.delete(id);
                    const keys = { ...registry.get(leasedKeys) };
                    delete keys[id];
                    registry.set(leasedKeys, Object.freeze(keys));
                    prune();
                  }
                }

                unmount();
                unmountDemand();
              });
            },
          };
        }),
        lease => Effect.sync(lease.release),
      ).pipe(Effect.map(lease => ({ key: lease.key, atom: lease.atom, readSnapshot: lease.readSnapshot, retry: lease.retry })));
    };

    const acquireEntity = (input: NavigationNodeRef) => {
      const ref = captureRef(input);
      return Effect.acquireRelease(
        Effect.sync(() => {
          if (!live) {
            throw new Error('Navigation state scope is closed');
          }

          const id = nodeId(ref);
          entityLeases.set(id, (entityLeases.get(id) ?? 0) + 1);
          const atom = entity(ref);

          return { atom, id, unmount: registry.mount(atom) };
        }),
        lease =>
          Effect.sync(() => {
            const count = (entityLeases.get(lease.id) ?? 1) - 1;

            if (count > 0) {
              entityLeases.set(lease.id, count);
            } else {
              entityLeases.delete(lease.id);
            }

            lease.unmount();

            if (live) {
              prune();
            }
          }),
      ).pipe(Effect.map(lease => lease.atom));
    };

    const prepareInvalidation = (input: NavigationInvalidation) => {
      let impact: NavigationInvalidation;

      switch (input._tag) {
        case 'ActivePartitions':
          impact = Object.freeze({ _tag: input._tag, partitions: Object.freeze(input.partitions.map(capturePartition)) });
          break;
        case 'Partition':
        case 'ClosePartition':
          impact = Object.freeze({ _tag: input._tag, partition: capturePartition(input.partition) });
          break;
        case 'Parent':
          impact = Object.freeze({ _tag: input._tag, parent: captureRef(input.parent) });
          break;
        case 'Paths':
          impact = Object.freeze({ _tag: input._tag, refs: Object.freeze(input.refs.map(captureRef)) });
          break;
        case 'Created':
          impact = Object.freeze({ _tag: input._tag, node: captureRef(input.node), parent: captureRef(input.parent) });
          break;
        case 'Subtree':
        case 'Remove':
          impact = Object.freeze({ _tag: input._tag, node: captureRef(input.node) });
          break;
      }

      return () => {
        if (!live) {
          return;
        }

        const current = registry.get(snapshot);
        const partitions: NavigationPartitionKey[] = [];
        const nodes = new Set<string>();
        const listings = new Set<string>();
        const removals = new Set<string>();

        switch (impact._tag) {
          case 'ActivePartitions':
            partitions.push(sessionPartition, ...impact.partitions);
            break;
          case 'Partition':
          case 'ClosePartition': {
            const partition = capturePartition(impact.partition);
            partitions.push(partition);

            if (impact._tag === 'ClosePartition') {
              closed.set(partitionId(partition), partition);
            }

            break;
          }
          case 'Created': {
            const created = nodeId(impact.node);

            for (const [id, ancestors] of removed) {
              if (ancestors.has(created)) {
                removed.delete(id);
              }
            }

            nodes.add(nodeId(impact.node));
            nodes.add(nodeId(impact.parent));
            listings.add(nodeId(impact.parent));
            partitions.push(impact.node.partition);
            break;
          }
          case 'Parent': {
            const parent = captureRef(impact.parent);
            nodes.add(nodeId(parent));
            listings.add(nodeId(parent));
            break;
          }
          case 'Paths': {
            for (const ref of impact.refs) {
              const id = nodeId(ref);
              nodes.add(id);
              listings.add(id);
            }

            break;
          }
          case 'Subtree':
          case 'Remove': {
            const node = captureRef(impact.node);
            nodes.add(nodeId(node));
            let changed = true;

            while (changed) {
              changed = false;

              for (const [id, value] of Object.entries(current.entities)) {
                if (!nodes.has(id) && value.parent?.value && nodes.has(nodeId(value.parent.value))) {
                  nodes.add(id);
                  changed = true;
                }
              }

              for (const record of Object.values(current.reads)) {
                if ('slots' in record && nodes.has(nodeId(record.key.node))) {
                  for (const ref of record.slots) {
                    if (ref && !nodes.has(nodeId(ref))) {
                      nodes.add(nodeId(ref));
                      changed = true;
                    }
                  }
                }
              }
            }

            partitions.push(node.partition);

            for (const id of nodes) {
              const ref = current.entities[id]?.ref;

              if (ref) {
                partitions.push(ref.partition);
              }

              if (impact._tag === 'Remove') {
                removals.add(id);
              }
            }

            break;
          }
        }

        const affected = (ref: NavigationNodeRef) =>
          nodes.has(nodeId(ref)) || partitions.some(partition => containsPartition(partition, ref.partition));

        const nextEpoch = ++epoch;

        for (const partition of partitions) {
          partitionRevisions.set(partitionId(partition), { partition, revision: nextEpoch });
        }

        for (const id of removals) {
          const ancestors = new Set<string>();
          let ancestor: string | undefined = id;

          while (ancestor !== undefined && !ancestors.has(ancestor)) {
            ancestors.add(ancestor);
            const parent: NavigationNodeRef | null | undefined = current.entities[ancestor]?.parent?.value;
            ancestor = parent ? nodeId(parent) : undefined;
          }

          removed.set(id, ancestors);
        }

        const reads: Record<string, NavigationReadRecord> = {};

        for (const record of Object.values(current.reads)) {
          if ('slots' in record && recordRefs(record).some(affected)) {
            listings.add(nodeId(record.key.node));
            nodes.add(nodeId(record.key.node));
          }
        }

        for (const [id, record] of Object.entries(current.reads)) {
          const touched = recordRefs(record).some(affected) || ('slots' in record && listings.has(nodeId(record.key.node)));

          if ('slots' in record && touched) {
            listings.add(nodeId(record.key.node));
          }

          if (unavailable(record.key.node) !== null || (!('slots' in record) && recordRefs(record).some(ref => unavailable(ref) !== null))) {
            continue;
          }

          if (!touched) {
            reads[id] = record;
          } else if ('slots' in record) {
            reads[id] = Object.freeze({
              ...record,
              stale: true,
              slots: Object.freeze(record.slots.map(ref => (ref && unavailable(ref) !== null ? null : ref))),
            });
          } else {
            reads[id] = Object.freeze({ ...record, stale: true });
          }
        }

        for (const id of listings) {
          listingRevisions.set(id, nextEpoch);
        }

        const entities: Record<string, NavigationEntity> = {};

        for (const [id, value] of Object.entries(current.entities)) {
          if (unavailable(value.ref) !== null) {
            continue;
          }

          const parentAffected = value.parent?.value && (affected(value.parent.value) || removals.has(nodeId(value.parent.value)));
          const parent = parentAffected && value.parent?.value && unavailable(value.parent.value) !== null ? null : staleField(value.parent);

          if (affected(value.ref)) {
            entities[id] = Object.freeze({
              ...value,
              base: staleField(value.base),
              details: staleField(value.details),
              filter: staleField(value.filter),
              fullName: staleField(value.fullName),
              parent,
            });
          } else if (parentAffected) {
            entities[id] = Object.freeze({ ...value, parent });
          } else {
            entities[id] = value;
          }
        }

        Atom.batch(() => {
          registry.set(
            snapshot,
            pruneNavigationSnapshot(
              Object.freeze({ entities: Object.freeze(entities), reads: Object.freeze(reads) }),
              queries,
              new Set(entityLeases.keys()),
            ),
          );

          registry.set(revision, nextEpoch);
        });
      };
    };

    const invalidate = (input: NavigationInvalidation) => Effect.sync(prepareInvalidation(input));
    const invalidateMany = (input: readonly NavigationInvalidation[]) => {
      const updates = input.map(prepareInvalidation);

      return Effect.sync(() =>
        Atom.batch(() => {
          for (const update of updates) {
            update();
          }
        }),
      );
    };

    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        live = false;
        epoch++;
        Deferred.doneUnsafe(stopped, Effect.void);
        Atom.batch(() => {
          for (const demand of activeDemands.values()) {
            registry.set(demand, false);
          }

          registry.set(snapshot, emptyNavigationSnapshot());
          registry.set(leasedKeys, Object.freeze({}));
          registry.set(revision, epoch);
        });

        activeDemands.clear();
        queries.clear();
        queryLeases.clear();
        entityLeases.clear();
        removed.clear();
        closed.clear();
        listingRevisions.clear();
        partitionRevisions.clear();
      }),
    );

    const snapshotView = Atom.make(get => {
      checkedRegistry(get);
      return get(snapshot);
    });

    const findCurrentEntity = (uri: string) => {
      const entity = registry.get(entityByUri(uri));

      return entity?.base && !entity.base.stale && unavailable(entity.ref) === null ? entity : null;
    };
    const readSnapshot = (key: NavigationQueryKey) => Effect.scoped(Effect.flatMap(acquire(key), lease => lease.readSnapshot));

    return {
      acquire,
      acquireEntity,
      entity: (ref: NavigationNodeRef) => entity(captureRef(ref)),
      entityByUri,
      entitiesByUri,
      nodeWaiting,
      findCurrentEntity,
      childrenWindow: (input: Extract<NavigationQueryKey, { readonly _tag: 'Children' }>) => {
        const key = captureKey({ ...input, offset: 0 });

        if (key._tag !== 'Children') {
          throw new TypeError('Expected a navigation children key');
        }

        return childrenWindow(key);
      },
      openWindow: input => {
        const key = captureKey({ ...input, offset: 0 });

        if (key._tag !== 'Children') {
          throw new TypeError('Expected a navigation children key');
        }

        return work(
          Effect.map(acquireNavigationWindow(key, { acquire, snapshot: snapshotView }, registry, scope), window => ({
            view: window.view,
            awaitReady: work(window.awaitReady),
            loadMore: work(window.loadMore),
            retry: offset => work(window.retry(offset)),
          })),
        );
      },
      snapshot: snapshotView,
      invalidate,
      invalidateMany,
      invalidatePaths: matches =>
        Effect.suspend(() => {
          const refs = new Map<string, NavigationNodeRef>();

          for (const { ref } of Object.values(registry.get(snapshot).entities)) {
            if (matches(ref.uri)) {
              refs.set(nodeId(ref), ref);
            }
          }

          // An opening query may not have published an entity yet.
          for (const { node } of Object.values(registry.get(leasedKeys))) {
            if (matches(node.uri)) {
              refs.set(nodeId(node), node);
            }
          }

          return refs.size ? invalidate({ _tag: 'Paths', refs: [...refs.values()] }) : Effect.void;
        }),
      invalidateListings: matches =>
        Effect.suspend(() => {
          const refs = new Map<string, NavigationNodeRef>();

          for (const key of Object.values(registry.get(leasedKeys))) {
            if (key._tag === 'Children' && matches(key.node.uri)) {
              refs.set(nodeId(key.node), key.node);
            }
          }

          return invalidateMany([...refs.values()].map(parent => ({ _tag: 'Parent', parent })));
        }),
      invalidateNodeReads: matches =>
        Effect.suspend(() => {
          const refs = new Map<string, NavigationNodeRef>();

          for (const key of Object.values(registry.get(leasedKeys))) {
            if ((key._tag === 'Node' || key._tag === 'Ancestors') && matches(key.node.uri)) {
              refs.set(nodeId(key.node), key.node);
            }
          }

          return invalidateMany([...refs.values()].map(parent => ({ _tag: 'Parent', parent })));
        }),
      canOperate: (ref: NavigationNodeRef) => live && ref.partition.sessionIncarnation === sessionIncarnation && unavailable(ref) === null,
      capturePublication: refs => {
        const guards = refs.map(capturePublication);

        return () => guards.every(isCurrent => isCurrent());
      },
      resolveUri,
      resolveSubject: uri => resolveAncestry(uri, { withDetails: false, withFilters: false }),
      readRevealPath,
      readAncestry: target =>
        Effect.suspend(() => {
          const selection = { withDetails: false, withFilters: false };
          const uri = typeof target === 'string' ? target : target.uri;
          const ref = typeof target === 'string' ? findCurrentEntity(uri)?.ref : target;

          return Effect.flatMap(ref ? Effect.succeed(ref) : resolveUri(uri, selection), node => readSnapshot({ _tag: 'Ancestors', node, selection }));
        }),
      readSnapshot,
      refreshSnapshot: (input: NavigationQueryKey) => {
        const key = captureKey(input);
        const impact: NavigationInvalidation =
          key._tag === 'Ancestors' ? { _tag: 'Partition', partition: key.node.partition } : { _tag: 'Parent', parent: key.node };

        return Effect.scoped(
          Effect.andThen(
            invalidate(impact),
            Effect.flatMap(acquire(key), lease => lease.readSnapshot),
          ),
        );
      },
    };
  });
}
