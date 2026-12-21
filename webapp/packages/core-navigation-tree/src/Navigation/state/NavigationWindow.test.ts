/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { NavNodeInfo } from '@cloudbeaver/core-sdk/effect/navigation';
import { Effect, Exit, Layer, Scope } from 'effect';
import { AsyncResult, Atom, AtomRegistry } from 'effect/reactivity';
import { describe, expect, it } from 'vitest';

import { NavigationListingDirectory } from '../compatibility/NavigationListingDirectory.js';
import { navigationParentPaths } from '../compatibility/navigationParentPaths.js';
import { ScopedNavigationBranch } from '../compatibility/ScopedNavigationBranch.js';
import { ScopedNavigationNode } from '../compatibility/ScopedNavigationNode.js';

import { navigationNode, queryId, type NavigationQueryKey } from './NavigationKey.js';
import { emptyNavigationSnapshot, type NavigationPage } from './NavigationSnapshot.js';
import { acquireNavigationWindow, findNavigationWindowChild } from './NavigationWindow.js';
import { NavigationRead } from '../domain/NavigationRead.js';
import { createNavigationState, type NavigationQueryLease, type NavigationState } from './createNavigationState.js';
import { NavigationReadDenied } from './errors/NavigationReadDenied.js';

describe('NavigationWindow', () => {
  it('keeps a shared scoped node query alive until its last consumer closes', async () => {
    const scope = Scope.makeUnsafe();

    try {
      const info: NavNodeInfo = {
        uri: 'node://',
        name: 'root',
        plainName: null,
        description: null,
        hasChildren: true,
        nodeType: 'root',
        icon: null,
        folder: true,
        inline: false,
        navigable: true,
        filtered: false,
        features: null,
        projectId: null,
        objectId: null,
        object: null,
      };
      let reads = 0;
      const layer = Layer.succeed(NavigationRead, {
        readChildrenFresh: () => Effect.die('Unexpected children read'),
        readNodeFresh: () => Effect.die('Unexpected node read'),
        readFullNameFresh: () => Effect.die('Unexpected full-name read'),
        readAncestorsFresh: request =>
          Effect.sync(() => {
            reads++;

            return { ...request, node: info, ancestors: [] };
          }),
      });
      const ready = Promise.withResolvers<{ state: NavigationState; root: ReturnType<typeof navigationNode> }>();
      const session = await Effect.runPromise(
        EffectSession.make(
          (work, domain, sessionIncarnation) =>
            Effect.gen(function* initialize() {
              const root = navigationNode(
                { sessionIncarnation, projectId: null, projectIncarnation: null, connectionId: null, connectionIncarnation: null },
                info.uri,
              );
              const state = yield* createNavigationState(layer, work, {
                root,
                sessionIncarnation,
                identityRevision: () => '1',
                isCurrentPartition: () => true,
                resolveRead: () => ({ node: root, children: [], ancestors: [] }),
                admitChildren: () => Effect.succeed(() => {}),
              }).pipe(Scope.provide(domain));
              ready.resolve({ state, root });
            }),
          () => true,
        ).pipe(Scope.provide(scope)),
      );
      const { state, root } = await ready.promise;
      const navigation = { state, root, providerRootFor: () => null };
      const signal = new AbortController().signal;
      const first = await ScopedNavigationNode.open(session, navigation, root.uri, 'Ancestry', signal);
      const second = await ScopedNavigationNode.open(session, navigation, root.uri, 'Ancestry', signal);
      const loaded = Promise.withResolvers<void>();
      const observe = () => {
        const snapshot = second.getSnapshot();

        if (snapshot?._tag === 'Success') {
          loaded.resolve();
        } else if (snapshot?._tag === 'Failure') {
          loaded.reject(ScopedNavigationNode.present(snapshot).exception);
        }
      };
      const stop = second.subscribe(observe);
      observe();
      try {
        await loaded.promise;
        expect(ScopedNavigationNode.present(second.getSnapshot()).node?.uri).toBe(root.uri);
        expect(reads).toBe(1);
        await first.close();
        expect(session.registry.get(state.entityByUri(root.uri))).not.toBeNull();
        await second.close();
        expect(session.registry.get(state.entityByUri(root.uri))).toBeNull();
        await second.retry();
        expect(reads).toBe(1);
      } finally {
        stop();
      }

      await Effect.runPromise(session.close);
      expect(second.getSnapshot()).toBeUndefined();
      await expect(ScopedNavigationNode.open(session, navigation, root.uri, 'Ancestry', signal)).rejects.toMatchObject({ reason: 'Superseded' });
    } finally {
      await Effect.runPromise(Scope.close(scope, Exit.void));
    }
  });

  it('returns verified ancestry from a temporary query without retaining deleted nodes', async () => {
    const scope = Scope.makeUnsafe();
    const registry = AtomRegistry.make();
    const partition = { sessionIncarnation: 'session', projectId: null, projectIncarnation: null, connectionId: null, connectionIncarnation: null };
    const root = navigationNode(partition, 'node://');
    const parent = navigationNode({ ...partition, projectId: 'project', projectIncarnation: 'p1' }, 'node://project');
    const node = navigationNode(parent.partition, 'node://project/datasources/folder');

    const info = (ref: typeof node): NavNodeInfo => ({
      uri: ref.uri,
      name: ref.uri,
      plainName: null,
      description: null,
      hasChildren: true,
      nodeType: 'folder',
      icon: null,
      folder: true,
      inline: false,
      navigable: true,
      filtered: false,
      features: null,
      projectId: ref.partition.projectId,
      objectId: null,
      object: null,
    });
    const started = Promise.withResolvers<void>();
    const pending = Promise.withResolvers<void>();
    let block = false;
    const layer = Layer.succeed(NavigationRead, {
      readChildrenFresh: () => Effect.die('Unexpected children read'),
      readNodeFresh: () => Effect.die('Unexpected node read'),
      readFullNameFresh: () => Effect.die('Unexpected full-name read'),
      readAncestorsFresh: request =>
        Effect.gen(function* readAncestors() {
          if (block) {
            started.resolve();
            yield* Effect.promise(() => pending.promise);
          }

          return { ...request, node: info(node), ancestors: [info(parent)] };
        }),
    });

    try {
      const state = await Effect.runPromise(
        createNavigationState(layer, effect => effect, {
          root,
          sessionIncarnation: partition.sessionIncarnation,
          identityRevision: () => '1',
          isCurrentPartition: () => true,
          resolveRead: () => ({ node, children: [], ancestors: [parent] }),
          admitChildren: () => Effect.succeed(() => {}),
        }).pipe(Scope.provide(scope), Effect.provideService(AtomRegistry.AtomRegistry, registry)),
      );
      const view = await Effect.runPromise(state.readAncestry(node.uri));
      expect(view.entities.map(entity => [entity.ref.uri, entity.parent?.value?.uri])).toEqual([
        [node.uri, parent.uri],
        [parent.uri, root.uri],
        [root.uri, undefined],
      ]);
      const lookup = new Map(view.entities.map(entity => [entity.ref.uri, entity]));
      expect(navigationParentPaths(node.uri, uri => lookup.get(uri))).toEqual([root.uri, parent.uri]);
      expect(registry.get(state.entityByUri(node.uri))).toBeNull();

      block = true;
      const result = Effect.runPromise(Effect.exit(state.readAncestry(node)));
      await started.promise;
      await Effect.runPromise(state.invalidate({ _tag: 'Remove', node }));
      pending.resolve();
      expect(Exit.isFailure(await result)).toBe(true);
      expect(registry.get(state.entityByUri(node.uri))).toBeNull();
      expect(state.canOperate(node)).toBe(false);
    } finally {
      pending.resolve();
      await Effect.runPromise(Scope.close(scope, Exit.void));
      registry.dispose();
    }
  });

  it('observes node metadata without demand and prunes it after the active query closes', async () => {
    const scope = Scope.makeUnsafe();
    const consumer = await Effect.runPromise(Scope.fork(scope, 'sequential'));
    const registry = AtomRegistry.make();
    const target = navigationNode(
      { sessionIncarnation: 'session', projectId: null, projectIncarnation: null, connectionId: null, connectionIncarnation: null },
      'node://',
    );
    const info: NavNodeInfo = {
      uri: target.uri,
      name: 'original',
      plainName: null,
      description: null,
      hasChildren: true,
      nodeType: 'root',
      icon: null,
      folder: true,
      inline: false,
      navigable: true,
      filtered: false,
      features: null,
      projectId: null,
      objectId: null,
      object: null,
    };
    let name = 'original';
    let reads = 0;
    let gate = Effect.void;
    const layer = Layer.succeed(NavigationRead, {
      readChildrenFresh: () => Effect.die('Unexpected children read'),
      readNodeFresh: () => Effect.die('Unexpected node read'),
      readFullNameFresh: nodePath => Effect.succeed({ nodePath, fullName: 'qualified.name' }),
      readAncestorsFresh: request =>
        Effect.gen(function* readAncestors() {
          reads++;
          yield* gate;

          return { ...request, node: { ...info, name }, ancestors: [] };
        }),
    });

    try {
      const state = await Effect.runPromise(
        createNavigationState(layer, effect => effect, {
          root: target,
          sessionIncarnation: target.partition.sessionIncarnation,
          identityRevision: () => '1',
          isCurrentPartition: () => true,
          resolveRead: () => ({ node: target, children: [], ancestors: [] }),
          admitChildren: () => Effect.succeed(() => {}),
        }).pipe(Scope.provide(scope), Effect.provideService(AtomRegistry.AtomRegistry, registry)),
      );
      const entity = state.entityByUri(target.uri);
      const waiting = state.nodeWaiting(target.uri);
      const stopEntity = registry.subscribe(entity, () => {});
      const stopWaiting = registry.subscribe(waiting, () => {});
      const stopSnapshot = registry.subscribe(state.entitiesByUri, () => {});

      try {
        expect(registry.get(entity)).toBeNull();
        expect(registry.get(state.entitiesByUri).size).toBe(0);
        expect(registry.get(waiting)).toBe(false);
        expect(reads).toBe(0);

        const lease = await Effect.runPromise(
          state.acquire({ _tag: 'Ancestors', node: target, selection: { withDetails: false, withFilters: false } }).pipe(Scope.provide(consumer)),
        );
        await Effect.runPromise(lease.readSnapshot);
        expect(registry.get(entity)?.base?.value.name).toBe('original');
        const originalSnapshot = registry.get(state.entitiesByUri);
        expect(originalSnapshot.get(target.uri)).toBe(registry.get(entity));

        const fullName = await Effect.runPromise(state.readSnapshot({ _tag: 'FullName', node: target }));
        expect(fullName.entities[0]?.fullName?.value).toBe('qualified.name');
        expect(registry.get(entity)?.fullName?.value).toBe('qualified.name');

        const refresh = Promise.withResolvers<void>();
        gate = Effect.promise(() => refresh.promise);
        name = 'refreshed';
        await Effect.runPromise(state.invalidateNodeReads(uri => uri === target.uri));
        expect(registry.get(entity)?.base).toMatchObject({ stale: true, value: { name: 'original' } });
        expect(registry.get(entity)?.fullName?.stale).toBe(true);
        expect(registry.get(waiting)).toBe(true);
        refresh.resolve();
        await Effect.runPromise(lease.readSnapshot);
        expect(registry.get(entity)?.base).toMatchObject({ stale: false, value: { name: 'refreshed' } });
        expect(registry.get(state.entitiesByUri).get(target.uri)?.base?.value.name).toBe('refreshed');
        expect(originalSnapshot.get(target.uri)?.base?.value.name).toBe('original');
        expect(registry.get(waiting)).toBe(false);

        await Effect.runPromise(Scope.close(consumer, Exit.void));
        expect(registry.get(entity)).toBeNull();
        expect(registry.get(state.entitiesByUri).has(target.uri)).toBe(false);
        await Effect.runPromise(state.invalidateNodeReads(() => true));
        expect(reads).toBe(2);
      } finally {
        stopSnapshot();
        stopWaiting();
        stopEntity();
      }
    } finally {
      await Effect.runPromise(Scope.close(scope, Exit.void));
      registry.dispose();
    }
  });

  it('refreshes object properties and loads more from the refreshed raw offset without sharing plain listing pages', async () => {
    const scope = Scope.makeUnsafe();
    const session = await Effect.runPromise(
      EffectSession.make(
        () => Effect.void,
        () => true,
      ).pipe(Scope.provide(scope)),
    );
    const partition = {
      sessionIncarnation: session.incarnation,
      projectId: 'project',
      projectIncarnation: 'project-1',
      connectionId: 'connection',
      connectionIncarnation: 'connection-1',
    };
    const parent = navigationNode(partition, 'node://project/datasources/connection');
    const info = (uri: string): NavNodeInfo => ({
      uri,
      name: null,
      plainName: null,
      description: null,
      hasChildren: uri === parent.uri,
      nodeType: 'table',
      icon: null,
      folder: false,
      inline: false,
      navigable: true,
      filtered: false,
      features: null,
      projectId: 'project',
      objectId: null,
      object: null,
    });
    let names = ['a', 'b'];
    let type = 'original';
    const reads: Array<[boolean, number]> = [];
    const detailReads: boolean[] = [];
    const layer = Layer.succeed(NavigationRead, {
      readChildrenFresh: request =>
        Effect.sync(() => {
          reads.push([request.withObjectProperties === true, request.offset]);
          const children = names.slice(request.offset, request.offset + request.limit).map(name => info(`${parent.uri}/${name}`));
          return {
            ...request,
            parent: info(parent.uri),
            children,
            returnedCount: children.length,
            endOffset: children.length < request.limit ? request.offset + children.length : null,
            ...(request.withObjectProperties && {
              objectRows: children.map(({ uri, nodeType }) => ({ uri, nodeType, databaseObject: { type, features: [], properties: [] } })),
            }),
          };
        }),
      readNodeFresh: request =>
        Effect.sync(() => {
          const withProperties = request.withObjectProperties === true;
          detailReads.push(withProperties);

          return {
            nodePath: request.nodePath,
            selection: request.selection,
            node: info(request.nodePath),
            objectRow: withProperties
              ? { uri: request.nodePath, nodeType: 'table', databaseObject: { type, features: [], properties: [] } }
              : undefined,
          };
        }),
      readAncestorsFresh: () => Effect.die('Unexpected ancestors read'),
      readFullNameFresh: () => Effect.die('Unexpected full-name read'),
    });

    try {
      const state = await Effect.runPromise(
        createNavigationState(layer, effect => effect, {
          root: null,
          sessionIncarnation: session.incarnation,
          identityRevision: () => '1',
          isCurrentPartition: () => true,
          resolveRead: ({ node, children }) => ({
            node: navigationNode(partition, node.uri),
            children: children.map(child => navigationNode(partition, child.uri)),
            ancestors: [],
          }),
          admitChildren: () => Effect.succeed(() => {}),
        }).pipe(Scope.provide(scope), Effect.provideService(AtomRegistry.AtomRegistry, session.registry)),
      );
      const open = (details: boolean) =>
        ScopedNavigationBranch.open(session, state, parent, 2, false, () => true, new AbortController().signal, details);
      const tree = await open(false);
      const objects = await open(true);
      const detailScope = await Effect.runPromise(Scope.fork(scope, 'sequential'));
      const detailKey = {
        _tag: 'Node',
        node: navigationNode(partition, `${parent.uri}/a`),
        selection: { withDetails: false, withFilters: false },
      } as const;
      const selected = await Effect.runPromise(state.acquire({ ...detailKey, withObjectProperties: true }).pipe(Scope.provide(detailScope)));
      const readDetail = async () => (await Effect.runPromise(selected.readSnapshot)).record;

      expect((await tree.ready()).objectRows).toEqual([]);
      expect((await objects.ready()).objectRows.map(row => row.databaseObject?.type)).toEqual(['original', 'original']);
      expect(await readDetail()).toMatchObject({ objectRow: { databaseObject: { type: 'original' } } });
      expect((await Effect.runPromise(state.readSnapshot(detailKey))).record).not.toHaveProperty('objectRow');

      names = ['a', 'c', 'd'];
      type = 'refreshed';
      // A collapsed row is refreshed by the listing that owns it, not by opening a node query for it.
      await Effect.runPromise(state.invalidatePaths(path => path === `${parent.uri}/b`));
      expect((await objects.ready()).objectRows.map(row => row.uri)).toEqual([`${parent.uri}/a`, `${parent.uri}/c`]);
      const more = await objects.loadMore();
      expect(more.objectRows.map(row => row.databaseObject?.type)).toEqual(['refreshed', 'refreshed', 'refreshed']);
      expect(more.endOffset).toBe(3);
      expect(reads.filter(([details]) => details).map(([, offset]) => offset)).toEqual([0, 0, 2]);
      expect(detailReads.filter(withProperties => !withProperties)).toHaveLength(1);
      expect((await tree.ready()).objectRows).toEqual([]);

      names = ['a'];
      await objects.refresh();
      expect(objects.view?.objectRows.map(row => row.uri)).toEqual([`${parent.uri}/a`]);
      expect(objects.view?.complete).toBe(true);
      expect(reads).not.toContainEqual([false, 2]);
      await objects.close();
      expect(tree.active).toBe(true);

      await readDetail();
      const previousDetailReads = detailReads.filter(Boolean).length;
      type = 'details refreshed';
      await Effect.runPromise(state.invalidateNodeReads(path => path === detailKey.node.uri));
      expect(await readDetail()).toMatchObject({ objectRow: { databaseObject: { type: 'details refreshed' } } });
      expect(detailReads.filter(Boolean)).toHaveLength(previousDetailReads + 1);
      await Effect.runPromise(Scope.close(detailScope, Exit.void));
      await Effect.runPromise(state.invalidateNodeReads(() => true));
      expect(detailReads.filter(Boolean)).toHaveLength(previousDetailReads + 1);
    } finally {
      await Effect.runPromise(Scope.close(scope, Exit.void));
    }
  });

  it.each(['resource manager', 'filesystem'] as const)('reloads %s pages for structural event impacts shared by two consumers', async provider => {
    const scope = Scope.makeUnsafe();
    const session = await Effect.runPromise(
      EffectSession.make(
        () => Effect.void,
        () => true,
      ).pipe(Scope.provide(scope)),
    );
    const first = Symbol();
    const second = Symbol();
    const sessionPartition = {
      sessionIncarnation: session.incarnation,
      projectId: null,
      projectIncarnation: null,
      connectionId: null,
      connectionIncarnation: null,
    };
    const projectPartition = { ...sessionPartition, projectId: 'project', projectIncarnation: 'project-1' };
    const root = navigationNode(sessionPartition, 'node://');
    const filesystem = provider === 'filesystem';
    const parent = navigationNode(projectPartition, filesystem ? 'node://dbvfsproject/storage/folder' : 'node://rm/project/scripts');
    const a = navigationNode(projectPartition, `${parent.uri}/a.sql`);
    const b = navigationNode(projectPartition, `${parent.uri}/b.sql`);
    const c = navigationNode(projectPartition, `${parent.uri}/100%25.sql`);
    const info = (uri: string): NavNodeInfo => ({
      uri,
      name: null,
      plainName: null,
      description: null,
      hasChildren: uri === parent.uri,
      nodeType: filesystem ? 'dbvfs.path' : 'rm.resource',
      icon: null,
      folder: uri === parent.uri,
      inline: false,
      navigable: true,
      filtered: false,
      features: null,
      projectId: 'project',
      objectId: null,
      object: null,
    });
    let listing = [a, b];
    let admitted = true;
    const offsets: number[] = [];
    const layer = Layer.succeed(NavigationRead, {
      readChildrenFresh: request =>
        Effect.sync(() => {
          const children = listing.slice(request.offset, request.offset + request.limit).map(ref => info(ref.uri));
          offsets.push(request.offset);

          return {
            ...request,
            parent: info(request.parentPath),
            children,
            returnedCount: children.length,
            endOffset: children.length < request.limit ? request.offset + children.length : null,
          };
        }),
      readNodeFresh: () => Effect.die('Unexpected node read'),
      readAncestorsFresh: () => Effect.die('Unexpected ancestors read'),
      readFullNameFresh: () => Effect.die('Unexpected full-name read'),
    });

    try {
      const state = await Effect.runPromise(
        createNavigationState(layer, effect => effect, {
          root,
          sessionIncarnation: session.incarnation,
          identityRevision: () => '1',
          isCurrentPartition: () => true,
          resolveRead: ({ node, children }) => ({
            node: navigationNode(projectPartition, node.uri),
            children: children.map(child => navigationNode(projectPartition, child.uri)),
            ancestors: [],
          }),
          admitChildren: ref =>
            admitted ? Effect.succeed(() => {}) : Effect.fail(new NavigationReadDenied({ nodePath: ref.uri, reason: 'AuthenticationRequired' })),
        }).pipe(Scope.provide(scope), Effect.provideService(AtomRegistry.AtomRegistry, session.registry)),
      );
      const listings = new NavigationListingDirectory(state);
      await Effect.runPromise(
        Scope.addFinalizer(
          scope,
          Effect.sync(() => listings.close()),
        ),
      );
      const adopted: string[] = [];
      const observed: Array<'opening' | 'present' | 'absent'> = [];
      const revisions: number[] = [];
      const stopRevisions = listings.subscribe(() => revisions.push(listings.getRevision()));
      const stop = listings.subscribePath(parent.uri, () => {
        if (listings.get(parent.uri)) {
          observed.push('present');
        } else {
          observed.push(listings.isOpening(parent.uri) ? 'opening' : 'absent');
        }
      });
      const open = (owner: symbol, beforeAdopt = async () => {}) =>
        listings.open({
          session,
          target: parent,
          owner,
          limit: 2,
          withDetails: false,
          retry: false,
          isCurrent: () => session.active,
          beforeAdopt,
          publish: (branch, firstPage) => {
            if (branch && firstPage) {
              adopted.push(branch.ref.uri);
            }
          },
        });
      expect(observed).toEqual([]);
      expect(listings.getRevision()).toBe(0);
      expect(offsets).toEqual([]);

      const firstOpen = open(first);
      const secondOpen = open(second);
      expect(observed).toEqual(['opening']);
      expect(await Promise.all([firstOpen, secondOpen])).toEqual([true, true]);
      const branch = listings.get(parent.uri)!;
      const find = (uri: string) => branch.findChild(uri, () => true);

      expect((await branch.ready()).display.map(item => item.node)).toEqual([a, b]);
      expect(adopted).toEqual([parent.uri]);
      expect(offsets).toEqual([0]);
      const adoptedRevision = listings.getRevision();
      listings.release(parent.uri, false, undefined, first);
      expect(listings.get(parent.uri)).toBe(branch);
      expect(listings.getRevision()).toBe(adoptedRevision);

      if (filesystem) {
        admitted = false;
        await Effect.runPromise(state.invalidate({ _tag: 'Parent', parent }));
        await expect(find(c.uri)).rejects.toBeInstanceOf(NavigationReadDenied);
        expect(offsets).toEqual([0]);
        admitted = true;
      }

      listing = [a, b, c];
      await Effect.runPromise(
        state.invalidateMany([
          { _tag: 'Created', node: c, parent },
          { _tag: 'Parent', parent },
        ]),
      );
      expect(await find(c.uri)).toBe(true);
      expect(offsets).toEqual([0, 0, 2]);

      listing = [a];
      await Effect.runPromise(
        state.invalidateMany([
          { _tag: 'Remove', node: c },
          { _tag: 'Parent', parent },
        ]),
      );
      expect(await find(c.uri)).toBe(false);
      expect((await branch.ready()).endOffset).toBe(1);
      expect(offsets).toEqual([0, 0, 2, 0]);
      listings.release(parent.uri, false, undefined, second);
      expect(listings.get(parent.uri)).toBeUndefined();
      expect(listings.getRevision()).toBeGreaterThan(adoptedRevision);
      expect(observed.at(-1)).toBe('absent');

      const gate = Promise.withResolvers<void>();
      const opening = open(Symbol(), () => gate.promise);
      expect(listings.isOpening(parent.uri)).toBe(true);
      listings.close();
      gate.resolve();
      await expect(opening).rejects.toMatchObject({ reason: 'Superseded' });
      expect(listings.get(parent.uri)).toBeUndefined();
      expect(observed.at(-1)).toBe('absent');
      expect(adopted).toEqual([parent.uri]);
      expect(revisions).toEqual(Array.from({ length: listings.getRevision() }, (_, index) => index + 1));
      stop();
      stopRevisions();
    } finally {
      await Effect.runPromise(Scope.close(scope, Exit.void));
    }
  });

  it('requests the next raw offset and releases both pages with the consumer', async () => {
    const registry = AtomRegistry.make();
    const session = Scope.makeUnsafe();
    const consumer = Scope.makeUnsafe();
    const snapshot = Atom.make(emptyNavigationSnapshot()).pipe(Atom.keepAlive);
    const requested: number[] = [];
    const released: number[] = [];
    const partition = { sessionIncarnation: 'session', projectId: null, projectIncarnation: null, connectionId: null, connectionIncarnation: null };
    const parent = navigationNode(partition, 'node://');
    const child = navigationNode(partition, 'node://child');
    const tail = navigationNode(partition, 'node://tail');

    const acquire = (key: NavigationQueryKey) =>
      Effect.acquireRelease(
        Effect.sync((): NavigationQueryLease => {
          if (key._tag !== 'Children') {
            throw new Error('Expected a page');
          }

          requested.push(key.offset);
          const record: NavigationPage = {
            key,
            ticket: key.offset,
            generation: 1,
            stale: false,
            slots: key.offset === 0 ? [child, child] : [tail],
            returnedCount: key.offset === 0 ? 2 : 1,
            endOffset: key.offset === 0 ? null : 3,
          };
          registry.update(snapshot, current => ({ ...current, reads: { ...current.reads, [queryId(key)]: record } }));
          const view = { record, entities: [] };

          return { key, atom: Atom.make(AsyncResult.success(view)), readSnapshot: Effect.succeed(view), retry: Effect.void };
        }),
        lease =>
          Effect.sync(() => {
            if (lease.key._tag === 'Children') {
              released.push(lease.key.offset);
            }
          }),
      );

    try {
      const window = await Effect.runPromise(
        acquireNavigationWindow(
          { _tag: 'Children', node: parent, offset: 0, limit: 2, selection: { withDetails: false, withFilters: false } },
          { acquire, snapshot },
          registry,
          session,
        ).pipe(Scope.provide(consumer)),
      );

      expect((await Effect.runPromise(window.awaitReady)).display.map(item => item.node)).toEqual([child]);
      await Effect.runPromise(window.loadMore);
      const after = await Effect.runPromise(window.awaitReady);

      expect(requested).toEqual([0, 2]);
      expect(after.display.map(item => item.node)).toEqual([child, tail]);
      expect(after.complete).toBe(true);
      expect(released).toEqual([]);

      await Effect.runPromise(Scope.close(consumer, Exit.void));
      expect(released.toSorted()).toEqual([0, 2]);
    } finally {
      await Effect.runPromise(Scope.close(consumer, Exit.void));
      await Effect.runPromise(Scope.close(session, Exit.void));
      registry.dispose();
    }
  });

  it.each(['root', 'project'])('reveals through refreshed %s pages and stops at the new end', async listing => {
    const registry = AtomRegistry.make();
    const session = Scope.makeUnsafe();
    const consumer = Scope.makeUnsafe();
    const snapshot = Atom.make(emptyNavigationSnapshot()).pipe(Atom.keepAlive);

    const project = {
      sessionIncarnation: 'session',
      projectId: 'project',
      projectIncarnation: 'project-1',
      connectionId: null,
      connectionIncarnation: null,
    };
    const root = { ...project, projectId: null, projectIncarnation: null };
    const parent = listing === 'root' ? navigationNode(root, 'node://') : navigationNode(project, 'node://project');
    const child = (name: string) => navigationNode(project, listing === 'root' ? `node://${name}` : `node://project/datasources/${name}`);
    const saved = child('saved');
    const found = child('found');
    const requested: number[] = [];
    let generation = 1;
    let nodes = [saved, child('second')];

    function read(key: Extract<NavigationQueryKey, { _tag: 'Children' }>): NavigationPage {
      const slots = nodes.slice(key.offset, key.offset + key.limit);

      return {
        key,
        ticket: key.offset,
        generation,
        stale: false,
        slots,
        returnedCount: slots.length,
        endOffset: slots.length < key.limit ? key.offset + slots.length : null,
      };
    }

    function put(record: NavigationPage) {
      registry.update(snapshot, current => ({ ...current, reads: { ...current.reads, [queryId(record.key)]: record } }));
    }

    const acquire = (key: NavigationQueryKey) =>
      Effect.sync((): NavigationQueryLease => {
        if (key._tag !== 'Children') {
          throw new Error('Expected a page');
        }

        requested.push(key.offset);
        const record = read(key);
        put(record);
        const view = { record, entities: [] };

        return { key, atom: Atom.make(AsyncResult.success(view)), readSnapshot: Effect.succeed(view), retry: Effect.void };
      });

    const key = { _tag: 'Children', node: parent, offset: 0, limit: 2, selection: { withDetails: false, withFilters: false } } as const;

    try {
      const window = await Effect.runPromise(acquireNavigationWindow(key, { acquire, snapshot }, registry, session).pipe(Scope.provide(consumer)));
      const find = (uri: string) => Effect.runPromise(findNavigationWindowChild(window, uri, () => true));

      expect(await find(saved.uri)).toBe(true);
      put({ ...read(key), stale: true });
      expect(registry.get(window.view).stale).toBe(true);
      await Effect.runPromise(window.loadMore);
      expect(requested).toEqual([0]);

      generation++;
      nodes = [child('first'), child('second'), found];
      put(read(key));

      expect(await find(found.uri)).toBe(true);
      expect(requested).toEqual([0, 2]);

      generation++;
      nodes = [saved];
      put(read(key));

      expect(await find(found.uri)).toBe(false);
      expect(await find(saved.uri)).toBe(true);
      expect((await Effect.runPromise(window.awaitReady)).endOffset).toBe(1);
      expect(requested).toEqual([0, 2]);
    } finally {
      await Effect.runPromise(Scope.close(consumer, Exit.void));
      await Effect.runPromise(Scope.close(session, Exit.void));
      registry.dispose();
    }
  });
});
