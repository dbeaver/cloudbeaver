/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect, Layer, type Scope } from 'effect';
import type { GraphQLProtocol } from 'effect/graphql';
import { Atom } from 'effect/reactivity';

import { NavigationApi } from '../api/NavigationApi.js';
import { NavigationListingDirectory } from '../compatibility/NavigationListingDirectory.js';
import { NavigationCommandScope } from '../domain/NavigationCommandScope.js';
import type { NavigationCommandSubject } from '../domain/NavigationCommandImpact.js';
import {
  NavigationCommands,
  type NavigationDeleteOutcome,
  type NavigationFolderFilterRequest,
  type NavigationMoveRequest,
  type NavigationRenameRequest,
} from '../domain/NavigationCommands.js';
import type { NavigationNodeRef } from '../domain/NavigationIdentity.js';
import { type NavigationChildrenRequest, type NavigationNodeRequest, NavigationRead } from '../domain/NavigationRead.js';
import { NavigationWriteLanes } from '../domain/NavigationWriteLanes.js';
import { createNavigationState, type NavigationOwnedWork, type NavigationStateOptions } from '../state/createNavigationState.js';
import { navigationBindings, type NavigationBindings } from '../state/navigationBindings.js';
import { navigationChangesLayer } from './navigationChangesLayer.js';

export function initializeNavigation(
  protocol: Layer.Layer<GraphQLProtocol.GraphQLProtocol>,
  work: NavigationOwnedWork,
  domain: Scope.Scope,
  options: NavigationStateOptions & Pick<NavigationBindings, 'projectPartition' | 'providerRootFor'>,
) {
  return Effect.gen(function* initializeNavigationBindings() {
    const readServices = yield* Layer.buildWithScope(
      NavigationRead.layer.pipe(Layer.provideMerge(NavigationApi.layer), Layer.provide(protocol)),
      domain,
    );

    const read = yield* Effect.provideContext(NavigationRead, readServices);
    const api = yield* Effect.provideContext(NavigationApi, readServices);
    const state = yield* createNavigationState(Layer.succeed(NavigationRead, read), work, options);
    const listings = new NavigationListingDirectory(state);
    yield* Effect.addFinalizer(() => Effect.sync(() => listings.close()));
    const writeServices = yield* Layer.buildWithScope(NavigationWriteLanes.layer, domain);
    const writeLanes = yield* Effect.provideContext(NavigationWriteLanes, writeServices);
    const commandServices = yield* Layer.buildWithScope(
      NavigationCommands.layer.pipe(
        Layer.provide(
          Layer.mergeAll(
            Layer.succeed(NavigationApi, api),
            navigationChangesLayer(state),
            NavigationCommandScope.layer(state.canOperate),
            Layer.succeed(NavigationWriteLanes, writeLanes),
          ),
        ),
      ),
      domain,
    );

    const commands = yield* Effect.provideContext(NavigationCommands, commandServices);

    const bindings: NavigationBindings = {
      state,
      listings,
      root: options.root,
      providerRootFor: options.providerRootFor,
      writeLanes,
      projectPartition: options.projectPartition,
      read: {
        readChildrenFresh: (request: NavigationChildrenRequest) => work(read.readChildrenFresh(request)),
        readNodeFresh: (request: NavigationNodeRequest) => work(read.readNodeFresh(request)),
        readAncestorsFresh: (request: NavigationNodeRequest) => work(read.readAncestorsFresh(request)),
        readFullNameFresh: (nodePath: string) => work(read.readFullNameFresh(nodePath)),
      },
      readFilterFresh: (nodePath: string) =>
        work(read.readNodeFresh({ nodePath, selection: { withDetails: false, withFilters: true } }).pipe(Effect.map(result => result.node.filter))),
      commands: {
        refreshNode: (ref: NavigationNodeRef) => work(commands.refreshNode(ref)),
        refreshSubtree: (ref: NavigationNodeRef) => work(commands.refreshSubtree(ref)),
        rename: (request: NavigationRenameRequest) => work(commands.rename(request)),
        move: (request: NavigationMoveRequest) => work(commands.move(request)),
        deleteSequentially: (subjects: readonly NavigationCommandSubject[], onOutcome?: (outcome: NavigationDeleteOutcome) => void) =>
          work(commands.deleteSequentially(subjects, onOutcome)),
        setFolderFilter: (request: NavigationFolderFilterRequest) => work(commands.setFolderFilter(request)),
        writeFolderFilter: (request: NavigationFolderFilterRequest) => work(commands.writeFolderFilter(request)),
        synchronizeFolderFilter: (ref: NavigationNodeRef) => work(commands.synchronizeFolderFilter(ref)),
      },
    };

    yield* Atom.set(navigationBindings, bindings);
    yield* Effect.addFinalizer(() => Atom.set(navigationBindings, null));

    return bindings;
  });
}
