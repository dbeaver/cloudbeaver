/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ErrorContext } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { SessionExpireService } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { ProjectInfo } from '@cloudbeaver/core-sdk/effect/projects';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomValue } from '@effect/atom-react';
import { Cause, Effect } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';
import { useContext, useEffect, useMemo } from 'react';

import { ProjectInfoEventHandler } from '../../ProjectInfoEventHandler.js';
import type { ProjectDirectoryState } from '../state/createProjectDirectoryState.js';
import { ProjectSnapshotUnavailable } from '../state/errors/ProjectSnapshotUnavailable.js';
import { projectDirectoryState } from '../state/projectDirectoryState.js';

const noProjects: readonly ProjectInfo[] = Object.freeze([]);
const noSnapshot = Atom.make<Atom.Type<ProjectDirectoryState['snapshot']> | null>(null);
const directoryBinding = Atom.make(get => {
  const directory = get(projectDirectoryState);
  const inputs = directory ? get(directory.inputs) : null;

  return directory && inputs ? { directory, inputs, clear: get(directory.clearRevision) } : null;
}).pipe(Atom.keepAlive);
type Binding = Atom.Type<typeof directoryBinding>;

const directoryReady = Atom.make(get => {
  const binding = get(directoryBinding);
  return binding ? AsyncResult.success(binding) : AsyncResult.initial<NonNullable<Binding>>();
});
const readiness = new WeakMap<EffectSession, { readonly binding: Binding; readonly promise: Promise<void> }>();

export interface IProjectDirectoryView {
  readonly displayProjects: readonly ProjectInfo[];
  readonly loading: boolean;
  readonly readProjects: () => readonly ProjectInfo[];
  readonly readDisplayProjects: () => readonly ProjectInfo[];
}

export function useProjectDirectory({ active = true, silent = false }: { active?: boolean; silent?: boolean } = {}): IProjectDirectoryView {
  const session = useEffectSession();
  const directory = useAtomValue(projectDirectoryState);
  const snapshot = useAtomValue(directory?.snapshot ?? noSnapshot);
  const binding = useAtomValue(directoryBinding);
  const events = useService(ProjectInfoEventHandler);
  const sessionExpireService = useService(SessionExpireService);
  const errors = useContext(ErrorContext);
  const target = active && session?.active && !sessionExpireService.expired ? session : null;

  useEffect(() => {
    if (!active || !session?.active) {
      return;
    }

    const demand = Effect.acquireRelease(
      Effect.sync(() => events.acquireDemand()),
      release => Effect.sync(release),
    );
    const controller = new AbortController();
    const retained = Effect.scoped(demand.pipe(Effect.andThen(Effect.never)));
    void Effect.runPromiseExit(session.run(retained), { signal: controller.signal });

    return () => controller.abort();
  }, [active, events, session]);

  useEffect(() => {
    if (
      target?.active &&
      !sessionExpireService.expired &&
      directory &&
      binding &&
      target.registry.get(directoryBinding) === binding &&
      snapshot?.needsRefresh &&
      !snapshot.result.waiting
    ) {
      void Effect.runPromise(target.run(directory.readSnapshot)).catch(() => {});
    }
  }, [binding, directory, sessionExpireService, snapshot, target]);

  const failure = useMemo(() => {
    if (!target?.active || !directory || !snapshot || snapshot.needsRefresh || snapshot.result.waiting || snapshot.result._tag !== 'Failure') {
      return null;
    }

    const cause = Cause.squash(snapshot.result.cause);

    if (cause instanceof ProjectSnapshotUnavailable || Cause.hasInterruptsOnly(snapshot.result.cause)) {
      return null;
    }

    return new LoadingError(
      () => {
        if (
          target.active &&
          !sessionExpireService.expired &&
          target.registry.get(directoryBinding) === binding &&
          target.registry.get(directory.snapshot) === snapshot
        ) {
          void Effect.runPromise(target.run(directory.refreshSnapshot)).catch(() => {});
        }
      },
      undefined,
      { cause },
    );
  }, [binding, directory, sessionExpireService, snapshot, target]);

  useEffect(() => {
    if (!silent && failure && target?.active && directory && target.registry.get(directory.snapshot) === snapshot) {
      errors?.catch(failure);
    }
  }, [directory, errors, failure, silent, snapshot, target]);

  const displayProjects = session?.active ? (snapshot?.displayProjects ?? noProjects) : noProjects;
  const projects = session?.active ? (snapshot?.projects ?? noProjects) : noProjects;
  const read = () => {
    if (failure && !silent) {
      throw failure;
    }

    if (target?.active && (!binding || !snapshot || (snapshot.acceptedRevision < 0 && snapshot.needsRefresh))) {
      throw waitForDirectory(target, binding, () => !sessionExpireService.expired);
    }
  };

  return {
    displayProjects,
    loading: !!session?.active && snapshot?.result.waiting === true,
    readProjects() {
      read();
      return projects;
    },
    readDisplayProjects() {
      read();
      return displayProjects;
    },
  };
}

function waitForDirectory(session: EffectSession, binding: Binding, mayRead: () => boolean): Promise<void> {
  const previous = readiness.get(session);

  if (previous && previous.binding === binding) {
    return previous.promise;
  }

  const operation = Effect.gen(function* awaitProjectDirectory() {
    const current = yield* Atom.getResult(directoryReady);

    if (!mayRead() || (binding && binding !== current)) {
      return;
    }

    const replaced = Atom.make(get => (get(directoryBinding) === current ? AsyncResult.initial<void>() : AsyncResult.success(undefined)));
    yield* Effect.raceFirst(Effect.asVoid(current.directory.readSnapshot), Atom.getResult(replaced));
  });
  const promise = Promise.resolve()
    .then(() => Effect.runPromiseExit(session.run(operation)))
    .then(() => {
      if (readiness.get(session)?.promise === promise) {
        readiness.delete(session);
      }
    });
  readiness.set(session, { binding, promise });
  return promise;
}
