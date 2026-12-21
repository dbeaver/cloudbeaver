/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ErrorContext } from '@cloudbeaver/core-blocks';
import { useSessionExpiry } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { ProjectInfo } from '@cloudbeaver/core-sdk/effect/projects';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Cause, Effect } from 'effect';
import { AsyncResult, Atom, AtomRegistry } from 'effect/reactivity';
import { useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from 'react';

import { ProjectSnapshotUnavailable } from '../state/errors/ProjectSnapshotUnavailable.js';
import { activeProjectsSnapshot, projectDirectoryState } from '../state/projectDirectoryState.js';

const noProjects: readonly ProjectInfo[] = Object.freeze([]);
const displayProject = Atom.family((id: string) =>
  Atom.make(get => {
    const directory = get(projectDirectoryState);
    return directory && get(directory.snapshot).displayProjects.find(project => project.id === id);
  }),
);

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
  readonly captureProject: (id: string) => () => ProjectInfo | undefined;
  readonly isCurrent: () => boolean;
}

// Suspense can reconnect passive subscriptions from a render whose session
// has since retired. Check the owner at subscription time as well as on read.
function useDirectoryValue<T>(session: EffectSession | null, atom: Atom.Atom<T> | undefined): T | null {
  const subscribe = useCallback(
    (listener: () => void) => (session?.active && atom ? session.registry.subscribe(atom, listener) : () => {}),
    [session, atom],
  );

  const read = () => (session?.active && atom ? session.registry.get(atom) : null);

  return useSyncExternalStore(subscribe, read, read);
}

const noActiveProjects: Atom.Type<typeof activeProjectsSnapshot> = Object.freeze([]);

export function useActiveProjects(): Atom.Type<typeof activeProjectsSnapshot> {
  const session = useEffectSession();
  return useDirectoryValue(session, activeProjectsSnapshot) ?? noActiveProjects;
}

export function useDisplayProject(projectId: string | null | undefined): ProjectInfo | undefined {
  const session = useEffectSession();
  return useDirectoryValue(session, projectId == null ? undefined : displayProject(projectId)) ?? undefined;
}

export function useProjectDirectory({ active = true, silent = false }: { active?: boolean; silent?: boolean } = {}): IProjectDirectoryView {
  const session = useEffectSession();
  const directory = useDirectoryValue(session, projectDirectoryState);
  const snapshot = useDirectoryValue(session, directory?.snapshot);
  const binding = useDirectoryValue(session, directoryBinding);
  const retainEvents = binding?.inputs.retainEvents;
  const sessionExpireService = useSessionExpiry();
  const errors = useContext(ErrorContext);
  const target = active && session?.active && !sessionExpireService.expired ? session : null;

  useEffect(() => {
    if (!active || !session?.active || !retainEvents) {
      return;
    }

    const controller = new AbortController();
    const retained = Effect.scoped(retainEvents.pipe(Effect.andThen(Effect.never)));
    void Effect.runPromiseExit(session.run(retained), { signal: controller.signal });

    return () => controller.abort();
  }, [active, retainEvents, session]);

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
    isCurrent: () => !!session?.active && !!binding && session.registry.get(directoryBinding) === binding,
    captureProject(id) {
      if (!session?.active || !directory || !binding || session.registry.get(directoryBinding) !== binding) {
        return () => undefined;
      }

      const { registry } = session;
      const guard = Effect.runSync(Effect.provideService(directory.captureSelection([id], []), AtomRegistry.AtomRegistry, registry));
      const current = Effect.provideService(guard, AtomRegistry.AtomRegistry, registry);

      return () =>
        session.active && registry.get(directoryBinding) === binding && Effect.runSync(current) ? registry.get(directory.project(id)) : undefined;
    },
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
