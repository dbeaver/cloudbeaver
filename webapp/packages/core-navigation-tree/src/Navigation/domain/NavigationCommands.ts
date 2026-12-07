/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import type { navSetFolderFilter } from '@cloudbeaver/core-sdk/effect/navigation';
import { Cause, Context, Effect, Exit, Layer, Option } from 'effect';
import type { GraphQLClientError } from 'effect/graphql';

import { NavigationApi } from '../api/NavigationApi.js';
import { NavigationChanges } from './NavigationChanges.js';
import { NavigationCommandScope } from './NavigationCommandScope.js';
import { NavigationWriteLanes } from './NavigationWriteLanes.js';
import type { NavigationCommandImpact, NavigationCommandOperation, NavigationCommandSubject } from './NavigationCommandImpact.js';
import type { NavigationNodeRef } from './NavigationIdentity.js';
import { NavigationCommandIndeterminate } from './errors/NavigationCommandIndeterminate.js';
import { NavigationCommandRejected } from './errors/NavigationCommandRejected.js';
import { NavigationDeleteFailed } from './errors/NavigationDeleteFailed.js';
import { NavigationInvalidCommand } from './errors/NavigationInvalidCommand.js';
import { NavigationSynchronizationFailed } from './errors/NavigationSynchronizationFailed.js';

export type NavigationRefreshOutcome =
  | { readonly _tag: 'Acknowledged'; readonly acknowledgement: true; readonly synchronization: 'Pending' }
  | { readonly _tag: 'Uncertain'; readonly acknowledgement: null; readonly synchronization: 'Pending' };

export type NavigationDeleteOutcome = {
  readonly subject: NavigationCommandSubject;
  readonly synchronization: 'Pending';
} & ({ readonly _tag: 'Acknowledged'; readonly acknowledgement: 1 } | { readonly _tag: 'Uncertain'; readonly acknowledgement: number | null });

export type NavigationRenameRequest = {
  readonly subject: NavigationCommandSubject;
  readonly newName: string;
};

export type NavigationMoveRequest = {
  readonly subjects: readonly NavigationCommandSubject[];
  readonly target: NavigationNodeRef;
};

export type NavigationFolderFilterRequest = {
  readonly node: NavigationNodeRef;
} & Readonly<Pick<navSetFolderFilter.Variables, 'include' | 'exclude'>>;

function captureNode(operation: NavigationCommandOperation, ref: NavigationNodeRef) {
  return Effect.gen(function* captureNode() {
    const { sessionIncarnation, projectId, projectIncarnation, connectionId, connectionIncarnation } = ref.partition;

    if (
      !ref.uri ||
      !sessionIncarnation ||
      (projectId === null) !== (projectIncarnation === null) ||
      (connectionId === null) !== (connectionIncarnation === null) ||
      (connectionId !== null && projectId === null) ||
      [projectId, projectIncarnation, connectionId, connectionIncarnation].some(value => value !== null && !value)
    ) {
      return yield* new NavigationInvalidCommand({ operation, reason: 'InvalidIdentity' });
    }

    return Object.freeze({
      uri: ref.uri,
      partition: Object.freeze({ sessionIncarnation, projectId, projectIncarnation, connectionId, connectionIncarnation }),
    });
  });
}

function captureSubject(operation: NavigationCommandOperation, subject: NavigationCommandSubject) {
  return Effect.gen(function* captureSubject() {
    const node = yield* captureNode(operation, subject.node);
    const parent = subject.parent === null ? null : yield* captureNode(operation, subject.parent);
    yield* requireSameSession(operation, parent === null ? [node] : [node, parent]);

    return Object.freeze({ node, parent });
  });
}

function requireSameSession(operation: NavigationCommandOperation, nodes: readonly NavigationNodeRef[]) {
  return nodes.some(node => node.partition.sessionIncarnation !== nodes[0]?.partition.sessionIncarnation)
    ? Effect.fail(new NavigationInvalidCommand({ operation, reason: 'DifferentSessions' }))
    : Effect.void;
}

function definitelyNotExecuted(cause: Cause.Cause<GraphQLClientError.GraphQLClientError>): boolean {
  return cause.reasons.length > 0 && cause.reasons.every(reason => reason._tag === 'Fail' && reason.error.reason._tag === 'EncodeError');
}

export class NavigationCommands extends Context.Service<NavigationCommands>()('cloudbeaver/NavigationCommands', {
  make: Effect.gen(function* makeNavigationCommands() {
    const api = yield* NavigationApi;
    const changes = yield* NavigationChanges;
    const scope = yield* NavigationCommandScope;
    const { withWrites } = yield* NavigationWriteLanes;

    function publish(impact: NavigationCommandImpact) {
      return changes.publish(Object.freeze(impact));
    }

    function reconcile(
      operation: NavigationCommandOperation,
      nodes: readonly NavigationNodeRef[],
      parents: readonly NavigationNodeRef[],
      target: NavigationNodeRef | null,
      evidence: Extract<NavigationCommandImpact, { readonly _tag: 'Reconcile' }>['evidence'],
    ) {
      return publish({
        _tag: 'Reconcile',
        operation,
        nodes: Object.freeze([...nodes]),
        parents: Object.freeze([...parents]),
        target,
        evidence: Object.freeze(evidence),
      });
    }

    function submit<A, B, E>(
      operation: NavigationCommandOperation,
      nodes: readonly NavigationNodeRef[],
      parents: readonly NavigationNodeRef[],
      target: NavigationNodeRef | null,
      request: Effect.Effect<A, GraphQLClientError.GraphQLClientError>,
      acknowledge: (value: A) => Effect.Effect<B, E>,
    ) {
      return Effect.uninterruptibleMask(restore =>
        Effect.gen(function* submit() {
          const refs = [...nodes, ...parents, ...(target ? [target] : [])];
          yield* scope.requireCurrent(operation, refs);
          const outer = Option.getOrUndefined(yield* Effect.serviceOption(GraphQLRequestAdmission));
          const admitted = request.pipe(
            Effect.provideService(GraphQLRequestAdmission, {
              enter: () => {
                outer?.enter();
                scope.assertCurrent(operation, refs);
              },
            }),
          );

          const result = yield* Effect.exit(restore(admitted));

          if (Exit.isFailure(result)) {
            if (definitelyNotExecuted(result.cause)) {
              return yield* Effect.failCause(result.cause);
            }

            yield* reconcile(operation, nodes, parents, target, { _tag: 'Failure', cause: result.cause });

            if (Cause.hasInterrupts(result.cause) || Cause.hasDies(result.cause)) {
              return yield* Effect.failCause(result.cause);
            }

            return yield* new NavigationCommandIndeterminate({ operation, nodes, cause: result.cause });
          }

          return yield* acknowledge(result.value);
        }),
      );
    }

    function refresh(node: NavigationNodeRef, breadth: 'Node' | 'Subtree') {
      const operation = breadth === 'Node' ? 'RefreshNode' : 'RefreshSubtree';

      return submit(operation, [node], [], null, api.navRefreshNode({ nodePath: node.uri }), result =>
        Effect.gen(function* refresh() {
          const acknowledgement = result.navRefreshNode;

          if (acknowledgement === false) {
            return yield* new NavigationCommandRejected({ operation, nodes: [node], acknowledgement });
          }

          if (acknowledgement === null) {
            yield* reconcile(operation, [node], [], null, { _tag: 'Acknowledgement', value: acknowledgement });

            return Object.freeze({ _tag: 'Uncertain', acknowledgement, synchronization: 'Pending' } as const);
          }

          yield* publish({ _tag: 'Refreshed', node, breadth, acknowledgement });

          return Object.freeze({ _tag: 'Acknowledged', acknowledgement, synchronization: 'Pending' } as const);
        }),
      );
    }

    function synchronizeFilter(node: NavigationNodeRef) {
      return Effect.catchCause(refresh(node, 'Subtree'), cause =>
        Effect.gen(function* synchronizationFailed() {
          if (Cause.hasInterrupts(cause) || Cause.hasDies(cause)) {
            return yield* Effect.failCause(cause);
          }

          return yield* new NavigationSynchronizationFailed({ operation: 'SetFolderFilter', node, acknowledgement: true, cause });
        }),
      ).pipe(
        Effect.flatMap(outcome =>
          outcome._tag === 'Acknowledged'
            ? Effect.succeed(outcome)
            : Effect.fail(new NavigationSynchronizationFailed({ operation: 'SetFolderFilter', node, acknowledgement: true, cause: null })),
        ),
      );
    }

    function writeFilter(
      node: NavigationNodeRef,
      include: NavigationFolderFilterRequest['include'],
      exclude: NavigationFolderFilterRequest['exclude'],
    ) {
      return submit('SetFolderFilter', [node], [], null, api.navSetFolderFilter({ nodePath: node.uri, include, exclude }), result =>
        Effect.gen(function* acknowledgeFilter() {
          const acknowledgement = result.navSetFolderFilter;

          if (!acknowledgement) {
            return yield* new NavigationCommandRejected({ operation: 'SetFolderFilter', nodes: [node], acknowledgement });
          }

          yield* publish({ _tag: 'FolderFilterSet', node, acknowledgement });

          return acknowledgement;
        }),
      );
    }

    return {
      refreshNode: (ref: NavigationNodeRef) =>
        Effect.gen(function* refreshNode() {
          const node = yield* captureNode('RefreshNode', ref);

          return yield* withWrites([node], refresh(node, 'Node'));
        }),
      refreshSubtree: (ref: NavigationNodeRef) =>
        Effect.gen(function* refreshSubtree() {
          const node = yield* captureNode('RefreshSubtree', ref);

          return yield* withWrites([node], refresh(node, 'Subtree'));
        }),
      rename: (request: NavigationRenameRequest) =>
        Effect.gen(function* rename() {
          const subject = yield* captureSubject('Rename', request.subject);
          const newName = request.newName;

          if (subject.parent === null || subject.node.uri === 'node://') {
            return yield* new NavigationInvalidCommand({ operation: 'Rename', reason: 'RootRename' });
          }

          const parents = [subject.parent];

          return yield* withWrites(
            [subject.node, ...parents],
            submit('Rename', [subject.node], parents, null, api.navRenameNode({ nodePath: subject.node.uri, newName }), result =>
              Effect.gen(function* acknowledgeRename() {
                const newUri = result.nodePath;

                if (!newUri) {
                  yield* reconcile('Rename', [subject.node], parents, null, { _tag: 'Acknowledgement', value: newUri });

                  return Object.freeze({ _tag: 'Uncertain', subject, acknowledgement: newUri, synchronization: 'Pending' } as const);
                }

                yield* publish({ _tag: 'Renamed', subject, newUri });

                return Object.freeze({ _tag: 'Acknowledged', subject, acknowledgement: newUri, synchronization: 'Pending' } as const);
              }),
            ),
          );
        }),
      move: (request: NavigationMoveRequest) =>
        Effect.gen(function* move() {
          const subjects = Object.freeze(yield* Effect.forEach(request.subjects, subject => captureSubject('Move', subject)));
          const target = yield* captureNode('Move', request.target);
          const nodes = Object.freeze(subjects.map(subject => subject.node));
          const parents = Object.freeze(subjects.flatMap(subject => (subject.parent === null ? [] : [subject.parent])));
          const participants = [...nodes, ...parents, target];
          yield* requireSameSession('Move', participants);

          if (nodes.some(node => node.uri === target.uri)) {
            return yield* new NavigationInvalidCommand({ operation: 'Move', reason: 'MoveIntoSelf' });
          }

          return yield* withWrites(
            participants,
            submit('Move', nodes, parents, target, api.navMoveTo({ nodePaths: nodes.map(node => node.uri), folderPath: target.uri }), result =>
              Effect.gen(function* acknowledgeMove() {
                const acknowledgement = result.navMoveNodesToFolder;

                if (!acknowledgement) {
                  return yield* new NavigationCommandRejected({ operation: 'Move', nodes, acknowledgement });
                }

                yield* publish({ _tag: 'Moved', subjects, target, acknowledgement });

                return Object.freeze({ _tag: 'Acknowledged', subjects, target, acknowledgement, synchronization: 'Pending' } as const);
              }),
            ),
          );
        }),
      deleteSequentially: (input: readonly NavigationCommandSubject[], onOutcome?: (outcome: NavigationDeleteOutcome) => void) =>
        Effect.gen(function* deleteSequentially() {
          const subjects = Object.freeze(yield* Effect.forEach(input, subject => captureSubject('Delete', subject)));
          const participants = subjects.flatMap(subject => (subject.parent === null ? [subject.node] : [subject.node, subject.parent]));
          yield* requireSameSession('Delete', participants);

          return yield* withWrites(
            participants,
            Effect.gen(function* deleteInOrder() {
              const completed: NavigationDeleteOutcome[] = [];

              for (const [index, subject] of subjects.entries()) {
                const parents = subject.parent === null ? [] : [subject.parent];
                const result = yield* Effect.exit(
                  submit('Delete', [subject.node], parents, null, api.navDeleteNodes({ nodePaths: [subject.node.uri] }), result =>
                    Effect.gen(function* acknowledgeDelete() {
                      const acknowledgement = result.navDeleteNodes;

                      if (acknowledgement === 1) {
                        const outcome = Object.freeze({ subject, _tag: 'Acknowledged', acknowledgement, synchronization: 'Pending' } as const);
                        onOutcome?.(outcome);
                        yield* publish({ _tag: 'Deleted', subject, acknowledgement });

                        return outcome;
                      }

                      const outcome = Object.freeze({ subject, _tag: 'Uncertain', acknowledgement, synchronization: 'Pending' } as const);
                      onOutcome?.(outcome);
                      yield* reconcile('Delete', [subject.node], parents, null, { _tag: 'Acknowledgement', value: acknowledgement });

                      return outcome;
                    }),
                  ),
                );

                if (Exit.isFailure(result)) {
                  if (Cause.hasInterrupts(result.cause) || Cause.hasDies(result.cause)) {
                    return yield* Effect.failCause(result.cause);
                  }

                  const error = Cause.findErrorOption(result.cause);

                  return yield* new NavigationDeleteFailed({
                    completed: Object.freeze([...completed]),
                    failed: subject,
                    remaining: Object.freeze(subjects.slice(index + 1)),
                    outcome: Option.isSome(error) && error.value._tag === 'NavigationCommandIndeterminate' ? 'Indeterminate' : 'Rejected',
                    cause: result.cause,
                  });
                }

                completed.push(result.value);
              }

              return Object.freeze({
                _tag: completed.some(outcome => outcome._tag === 'Uncertain') ? 'Uncertain' : 'Completed',
                outcomes: Object.freeze(completed),
                synchronization: 'Pending',
              } as const);
            }),
          );
        }),
      setFolderFilter: (request: NavigationFolderFilterRequest) =>
        Effect.gen(function* setFolderFilter() {
          const node = yield* captureNode('SetFolderFilter', request.node);
          const include = request.include == null ? request.include : Object.freeze([...request.include]);
          const exclude = request.exclude == null ? request.exclude : Object.freeze([...request.exclude]);

          return yield* withWrites(
            [node],
            Effect.gen(function* setAndRefreshFilter() {
              const acknowledgement = yield* writeFilter(node, include, exclude);
              const refresh = yield* synchronizeFilter(node);

              return Object.freeze({ _tag: 'Acknowledged', node, acknowledgement, refresh, synchronization: 'Pending' } as const);
            }),
          );
        }),
      writeFolderFilter: (request: NavigationFolderFilterRequest) =>
        Effect.gen(function* writeFolderFilter() {
          const node = yield* captureNode('SetFolderFilter', request.node);
          const include = request.include == null ? request.include : Object.freeze([...request.include]);
          const exclude = request.exclude == null ? request.exclude : Object.freeze([...request.exclude]);

          return yield* withWrites([node], writeFilter(node, include, exclude));
        }),
      synchronizeFolderFilter: (ref: NavigationNodeRef) =>
        Effect.gen(function* synchronizeFolderFilter() {
          const node = yield* captureNode('SetFolderFilter', ref);

          return yield* withWrites([node], synchronizeFilter(node));
        }),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
