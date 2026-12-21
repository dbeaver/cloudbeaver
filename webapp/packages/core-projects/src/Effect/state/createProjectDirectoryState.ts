/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSessionWork } from '@cloudbeaver/core-root/Effect/lifecycle/createScopedWork.js';
import type { ProjectInfo } from '@cloudbeaver/core-sdk/effect/projects';
import { Cause, type Context, Effect, Exit, Option, Semaphore } from 'effect';
import { Atom, AsyncResult, type AtomRegistry } from 'effect/reactivity';

import type { ProjectDirectory } from '../domain/ProjectDirectory.js';
import type { ProjectDirectoryInputs } from './ProjectDirectoryInputs.js';
import { isProjectAccessDenied, ProjectSnapshotUnavailable } from './errors/ProjectSnapshotUnavailable.js';

type ProjectFailure = Effect.Error<ReturnType<Context.Service.Shape<typeof ProjectDirectory>['readAllFresh']>> | ProjectSnapshotUnavailable | Error;

export type ProjectRemovalToken = {
  readonly sessionIncarnation: string;
  readonly projectId: string;
  readonly epoch: number;
  readonly creationEpoch: number;
};

interface ProjectRemoval {
  readonly token: ProjectRemovalToken;
  readonly display: ProjectInfo | undefined;
  readonly retired: boolean;
}

interface ProjectCache {
  readonly result: AsyncResult.AsyncResult<readonly ProjectInfo[], ProjectFailure>;
  readonly revision: number;
  readonly settledRevision: number;
  readonly acceptedRevision: number;
  readonly clearEpoch: number;
  readonly removals: ReadonlyMap<string, ProjectRemoval>;
}

const empty: readonly ProjectInfo[] = Object.freeze([]);

function immutableProjects(projects: readonly ProjectInfo[]): readonly ProjectInfo[] {
  return Object.freeze(
    projects.map(project =>
      Object.freeze({
        ...project,
        resourceTypes: Object.freeze(
          project.resourceTypes.map(type => Object.freeze({ ...type, fileExtensions: Object.freeze([...type.fileExtensions]) })),
        ),
      }),
    ),
  );
}

type ProjectRead = Effect.Effect<readonly ProjectInfo[], ProjectFailure, AtomRegistry.AtomRegistry>;
type DirectoryChange<A = void> = Effect.Effect<A, never, AtomRegistry.AtomRegistry>;

export type ProjectDirectoryState = {
  readonly sessionIncarnation: string;
  readonly inputs: Atom.Writable<ProjectDirectoryInputs | null>;
  readonly query: Atom.Atom<ProjectCache['result']>;
  readonly projects: Atom.Atom<readonly ProjectInfo[]>;
  readonly project: (id: string) => Atom.Atom<ProjectInfo | undefined>;
  readonly revision: Atom.Atom<number>;
  readonly clearRevision: Atom.Atom<number>;
  readonly snapshot: Atom.Atom<
    Readonly<{
      result: ProjectCache['result'];
      revision: number;
      acceptedRevision: number;
      needsRefresh: boolean;
      current: boolean;
      projects: readonly ProjectInfo[];
      displayProjects: readonly ProjectInfo[];
    }>
  >;
  readonly invalidate: DirectoryChange;
  readonly clearSnapshot: DirectoryChange;
  readonly readSnapshot: ProjectRead;
  readonly readAdmittedSnapshot: ProjectRead;
  readonly refreshSnapshot: ProjectRead;
  readonly recordRemoval: (projectId: string, holdDisplay: boolean, event?: object) => DirectoryChange<ProjectRemovalToken>;
  readonly isRemovalCurrent: (token: ProjectRemovalToken) => DirectoryChange<boolean>;
  readonly approveRemoval: (token: ProjectRemovalToken) => DirectoryChange<boolean>;
  readonly recordEvent: (projectId: string, kind: 'Added' | 'Updated', event: object) => DirectoryChange;
  readonly captureSelection: (selected: readonly string[], removed: readonly string[]) => DirectoryChange<DirectoryChange<boolean>>;
  readonly dispose: DirectoryChange;
};

export function createProjectDirectoryState(
  service: Context.Service.Shape<typeof ProjectDirectory>,
  work: EffectSessionWork,
  sessionIncarnation: string,
): ProjectDirectoryState {
  const cache = Atom.make<ProjectCache>({
    result: AsyncResult.initial(),
    revision: 0,
    settledRevision: -1,
    acceptedRevision: -1,
    clearEpoch: 0,
    removals: new Map(),
  }).pipe(Atom.keepAlive);

  const inputs = Atom.make<ProjectDirectoryInputs | null>(null).pipe(Atom.keepAlive);
  let active = true;
  let epoch = 0;
  let completed = 0;
  const events = new WeakMap<object, ProjectRemovalToken | 'Added' | 'Updated'>();
  const creationEpochs = new Map<string, number>();
  const lane = Semaphore.makeUnsafe(1);
  const unavailable = (reason: ProjectSnapshotUnavailable['reason']) => new ProjectSnapshotUnavailable({ sessionIncarnation, reason });
  const query = Atom.make(get => get(cache).result);
  const revision = Atom.make(get => get(cache).revision);
  const clearRevision = Atom.make(get => get(cache).clearEpoch);
  const snapshot = Atom.make(get => {
    const current = get(cache);
    const projects = Option.getOrElse(AsyncResult.value(current.result), () => empty);
    const held = [...current.removals.values()].flatMap(removal =>
      removal.display && !projects.some(project => project.id === removal.display?.id) ? [removal.display] : [],
    );

    return Object.freeze({
      result: current.result,
      revision: current.revision,
      acceptedRevision: current.acceptedRevision,
      needsRefresh: current.settledRevision !== current.revision,
      current: active && current.result._tag === 'Success' && !current.result.waiting && current.acceptedRevision === current.revision,
      projects,
      displayProjects: held.length ? Object.freeze([...projects, ...held]) : projects,
    });
  });

  const projects = Atom.make(get => get(snapshot).projects);
  const project = Atom.family((projectId: string) => Atom.make(get => get(projects).find(project => project.id === projectId)));
  const invalidate = Atom.update(cache, current => ({ ...current, revision: current.revision + 1 }));
  const clearSnapshot = Atom.update(cache, current => ({
    ...current,
    result: AsyncResult.initial(),
    revision: current.revision + 1,
    clearEpoch: current.clearEpoch + 1,
    settledRevision: -1,
    acceptedRevision: -1,
    removals: new Map([...current.removals].map(([id, removal]) => [id, { ...removal, display: undefined }])),
  }));

  const recordRemoval = (projectId: string, holdDisplay: boolean, event?: object) =>
    Effect.gen(function* recordProjectRemoval() {
      const previous = event && events.get(event);

      if (previous && typeof previous !== 'string') {
        return previous;
      }

      const token = Object.freeze({ sessionIncarnation, projectId, epoch: ++epoch, creationEpoch: creationEpochs.get(projectId) ?? 0 });
      yield* Atom.update(cache, current => {
        const removals = new Map(current.removals);
        const display = holdDisplay
          ? (Option.getOrElse(AsyncResult.value(current.result), () => empty).find(project => project.id === projectId) ??
            removals.get(projectId)?.display)
          : undefined;

        removals.set(projectId, { token, display, retired: true });

        return {
          ...current,
          revision: current.revision + 1,
          result: AsyncResult.map(current.result, projects => Object.freeze(projects.filter(project => project.id !== projectId))),
          removals,
        };
      });

      if (event) {
        events.set(event, token);
      }

      return token;
    });

  const matchesRemoval = (current: ProjectCache, token: ProjectRemovalToken) =>
    active &&
    current.removals.get(token.projectId)?.token === token &&
    token.sessionIncarnation === sessionIncarnation &&
    token.creationEpoch === (creationEpochs.get(token.projectId) ?? 0);

  const isRemovalCurrent = (token: ProjectRemovalToken) => Effect.map(Atom.get(cache), current => matchesRemoval(current, token));

  const approveRemoval = (token: ProjectRemovalToken) =>
    Atom.modify(cache, current => {
      const removal = current.removals.get(token.projectId);

      if (!removal || !matchesRemoval(current, token)) {
        return [false, current];
      }

      const removals = new Map(current.removals);
      removals.set(token.projectId, { ...removal, display: undefined });

      return [true, { ...current, removals }];
    });

  const recordEvent = (projectId: string, kind: 'Added' | 'Updated', event: object) =>
    Effect.gen(function* recordProjectEvent() {
      if (events.has(event)) {
        return;
      }

      events.set(event, kind);
      yield* Atom.update(cache, current => {
        const removals = new Map(current.removals);

        if (kind === 'Added') {
          creationEpochs.set(projectId, ++epoch);
          const removal = removals.get(projectId);

          if (removal) {
            removals.set(projectId, {
              ...removal,
              token: Object.freeze({ sessionIncarnation, projectId, epoch, creationEpoch: epoch }),
              retired: false,
            });
          }
        }

        return { ...current, revision: current.revision + 1, removals };
      });
    });

  const captureSelection = (selected: readonly string[], removed: readonly string[]) =>
    Effect.gen(function* captureProjectSelection() {
      const captured = yield* Atom.get(cache);
      const evidence = [...selected, ...removed].map((projectId, index) => ({
        projectId,
        present: index < selected.length,
        token: captured.removals.get(projectId)?.token,
        creationEpoch: creationEpochs.get(projectId),
      }));

      return Effect.gen(function* checkProjectSelection() {
        const current = yield* Atom.get(cache);
        const ids = new Set(Option.getOrElse(AsyncResult.value(current.result), () => empty).map(project => project.id));

        return (
          active &&
          current.clearEpoch === captured.clearEpoch &&
          evidence.every(
            item =>
              current.removals.get(item.projectId)?.token === item.token &&
              creationEpochs.get(item.projectId) === item.creationEpoch &&
              ids.has(item.projectId) === item.present,
          )
        );
      });
    });

  const checkReadAdmission = Effect.gen(function* admitProjectDirectoryRead() {
    if (!active) {
      return yield* unavailable('Retired');
    }

    const input = yield* Atom.get(inputs);

    if (!input) {
      return yield* unavailable('MissingInputs');
    }

    yield* input.admit;

    if (!active || (yield* Atom.get(inputs)) !== input) {
      return yield* unavailable('Retired');
    }
  });

  const refreshSnapshot = work(
    Effect.gen(function* captureProjectRequest() {
      const requested = completed;
      const clearEpoch = (yield* Atom.get(cache)).clearEpoch;

      return yield* lane.withPermit(
        Effect.gen(function* refreshProjects() {
          const start = yield* Atom.get(cache);

          if (start.clearEpoch !== clearEpoch) {
            return yield* unavailable('Cleared');
          }

          if (requested !== completed && start.settledRevision === start.revision) {
            if (start.result._tag === 'Success' && !start.result.waiting) {
              return start.result.value;
            }

            if (start.result._tag === 'Failure' && !start.result.waiting) {
              return yield* Effect.failCause(start.result.cause);
            }
          }

          while (true) {
            if (!active) {
              return yield* unavailable('Retired');
            }

            const current = yield* Atom.get(cache);

            if (current.clearEpoch !== clearEpoch) {
              return yield* unavailable('Cleared');
            }

            yield* Atom.update(cache, latest => ({ ...latest, result: AsyncResult.waiting(latest.result) }));

            const result = yield* Effect.exit(
              Effect.gen(function* readAdmittedProjects() {
                yield* checkReadAdmission;

                const admitted = yield* Atom.get(cache);

                if (admitted.clearEpoch !== clearEpoch) {
                  return yield* unavailable('Cleared');
                }

                if (admitted.revision !== current.revision) {
                  return yield* unavailable('Invalidated');
                }

                return immutableProjects(yield* service.readAllFresh());
              }),
            );

            if (Exit.isFailure(result) && Cause.hasInterruptsOnly(result.cause)) {
              return yield* Effect.failCause(result.cause);
            }

            const published = yield* Atom.modify(cache, latest => {
              if (!active || latest.revision !== current.revision || latest.clearEpoch !== clearEpoch) {
                return [false, latest];
              }

              const accepted = Exit.map(result, projects =>
                Object.freeze(projects.filter(project => latest.removals.get(project.id)?.retired !== true)),
              );

              if (Exit.isSuccess(accepted)) {
                const previous = new Set(Option.getOrElse(AsyncResult.value(latest.result), () => empty).map(project => project.id));

                for (const project of accepted.value) {
                  if (!previous.has(project.id)) {
                    creationEpochs.set(project.id, ++epoch);
                  }
                }
              }

              return [
                true,
                {
                  ...latest,
                  result: AsyncResult.fromExitWithPrevious(accepted, Option.some(latest.result)),
                  settledRevision: current.revision,
                  acceptedRevision: Exit.isSuccess(accepted) ? current.revision : latest.acceptedRevision,
                  removals: Exit.isSuccess(accepted) ? new Map([...latest.removals].filter(([, removal]) => removal.retired)) : latest.removals,
                },
              ];
            });

            if (!published) {
              continue;
            }

            completed++;
            const accepted = yield* Atom.get(cache);

            if (accepted.result._tag === 'Failure') {
              return yield* Effect.failCause(accepted.result.cause);
            }

            return Option.getOrElse(AsyncResult.value(accepted.result), () => empty);
          }
        }).pipe(
          Effect.onInterrupt(() =>
            Atom.update(cache, current => ({
              ...current,
              result:
                active && current.clearEpoch === clearEpoch && current.result.waiting
                  ? AsyncResult.failureWithPrevious(Cause.interrupt(), { previous: Option.some(current.result) })
                  : current.result,
            })),
          ),
        ),
      );
    }),
  );

  const readProjects = (admitSettled: boolean) =>
    work(
      Effect.gen(function* readProjects() {
        if (!active) {
          return yield* unavailable('Retired');
        }

        if ((yield* Atom.get(inputs)) === null) {
          return yield* unavailable('MissingInputs');
        }

        let current = yield* Atom.get(cache);

        if (admitSettled && !current.result.waiting && current.settledRevision === current.revision) {
          const before = current;
          const admission = yield* Effect.exit(checkReadAdmission);
          current = yield* Atom.get(cache);

          if (current.clearEpoch !== before.clearEpoch) {
            return yield* unavailable('Cleared');
          }

          if (Exit.isFailure(admission)) {
            if (active && current === before && isProjectAccessDenied(Cause.squash(admission.cause))) {
              yield* Atom.update(cache, latest =>
                latest === before
                  ? {
                      ...latest,
                      result: AsyncResult.failureWithPrevious(admission.cause, { previous: Option.some(latest.result) }),
                    }
                  : latest,
              );
            }

            return yield* Effect.failCause(admission.cause);
          }
        }

        if (!current.result.waiting && current.settledRevision === current.revision) {
          if (current.result._tag === 'Success') {
            return current.result.value;
          }

          if (current.result._tag === 'Failure') {
            const error = Cause.squash(current.result.cause);

            if (admitSettled && isProjectAccessDenied(error)) {
              return yield* refreshSnapshot;
            }

            return yield* Effect.failCause(current.result.cause);
          }
        }

        return yield* refreshSnapshot;
      }),
    );

  return {
    sessionIncarnation,
    inputs,
    query,
    projects,
    project,
    revision,
    clearRevision,
    snapshot,
    invalidate,
    clearSnapshot,
    readSnapshot: readProjects(false),
    readAdmittedSnapshot: readProjects(true),
    refreshSnapshot,
    recordRemoval,
    isRemovalCurrent,
    approveRemoval,
    recordEvent,
    captureSelection,
    dispose: Effect.gen(function* retireProjectState() {
      active = false;
      yield* clearSnapshot;
      yield* Atom.set(inputs, null);
    }),
  };
}
