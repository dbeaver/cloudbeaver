/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { Executor, ExecutorInterrupter, type IExecutorHandler, SyncExecutor } from '@cloudbeaver/core-executor';
import { isArraysEqual } from '@cloudbeaver/core-utils';

import { activeProjectsContext, type ProjectChoice } from '../../activeProjectsContext.js';

export interface IActiveProjectData {
  projects: string[];
  type: 'before' | 'after';
}

interface IActiveProjectInputs {
  readonly readSavedIds: () => string[];
  readonly writeSavedIds: (ids: string[]) => void;
  readonly availableIds: () => readonly string[];
  readonly captureSelection: (selected: readonly string[], removed: readonly string[]) => () => boolean;
  readonly markOutdated: (ids: readonly string[]) => void;
}

export class ActiveProjectInputs extends Context.Service<ActiveProjectInputs, IActiveProjectInputs>()('cloudbeaver/ActiveProjectInputs') {}

function createActiveProjectSelection(inputs: IActiveProjectInputs, scope?: Scope.Scope) {
  const onActiveProjectChange = new Executor<IActiveProjectData>();
  const getActiveProjectTask = new SyncExecutor<readonly ProjectChoice[]>();
  const onSelectionCommitted = new SyncExecutor();
  let active = true;
  let selectionRevision = 0;

  function resolve<P extends ProjectChoice>(projects: readonly P[], ids: readonly string[]): readonly P[] {
    const byId = new Map(projects.map(project => [project.id, project]));
    const selected = ids.map(id => byId.get(id)).filter(project => project !== undefined);

    if (selected.length > 0) {
      return selected;
    }

    const defaults = getActiveProjectTask.execute(projects).getContext(activeProjectsContext).activeProjects;
    const contributed = defaults.map(project => byId.get(project.id)).filter(project => project !== undefined);

    return contributed.length > 0 ? contributed : projects;
  }

  function registerDefaultProjects(readDefaults: (projects: readonly ProjectChoice[]) => readonly ProjectChoice[]) {
    const handler: IExecutorHandler<readonly ProjectChoice[]> = (projects, context) =>
      context.getContext(activeProjectsContext).setActiveProjects(readDefaults(projects));

    if (!scope) {
      return Effect.sync(() => {
        getActiveProjectTask.addHandler(handler);
      });
    }

    const contribution = Effect.acquireRelease(
      Effect.sync(() => {
        let attached = true;
        const scopedHandler: IExecutorHandler<readonly ProjectChoice[]> = (data, context) => {
          if (attached && active) {
            handler(data, context);
          }
        };

        if (active) {
          getActiveProjectTask.addHandler(scopedHandler);
        }

        return () => {
          attached = false;
          getActiveProjectTask.removeHandler(scopedHandler);
        };
      }),
      release => Effect.sync(release),
    );

    return Effect.asVoid(Scope.provide(contribution, scope));
  }

  function setActiveProjects(ids: string[], removed: readonly string[] = [], isAttached: () => boolean = () => true) {
    return Effect.gen(function* setActiveProjects() {
      if (!active || !isAttached()) {
        return false;
      }

      const admitted = inputs.captureSelection(ids, removed);

      if (!admitted()) {
        return false;
      }

      const previous = [...inputs.readSavedIds()];
      const revision = ++selectionRevision;
      const current = () => active && revision === selectionRevision && isAttached() && admitted();

      if (isArraysEqual(ids, previous)) {
        return true;
      }

      const context = yield* Effect.tryPromise({
        try: () => onActiveProjectChange.execute({ type: 'before', projects: [...ids] }),
        catch: error => error,
      });

      if (ExecutorInterrupter.isInterrupted(context) || !current() || !isArraysEqual(previous, inputs.readSavedIds(), undefined, true)) {
        return false;
      }

      inputs.writeSavedIds([...ids]);
      onSelectionCommitted.execute();
      inputs.markOutdated(ids);

      yield* Effect.tryPromise({
        try: () => onActiveProjectChange.execute({ type: 'after', projects: [...ids] }),
        catch: error => error,
      });

      return current() && isArraysEqual(ids, inputs.readSavedIds(), undefined, true);
    });
  }

  return {
    selection: {
      onActiveProjectChange,
      getActiveProjectTask,
      onSelectionCommitted,
      readSavedIds: inputs.readSavedIds,
      resolve,
      registerDefaultProjects,
      setActiveProjects,
      removeSelectedProjects(ids: readonly string[], isAttached: () => boolean) {
        return Effect.gen(function* removeSelectedProjects() {
          if (!active || !isAttached()) {
            return;
          }

          const selected = [...inputs.readSavedIds()];

          if (!ids.some(id => selected.includes(id))) {
            return;
          }

          const available = inputs.availableIds();
          const remaining = selected.filter(id => !ids.includes(id) && available.includes(id));

          yield* setActiveProjects(remaining, ids, isAttached);
        });
      },
    },
    retire() {
      active = false;
    },
  };
}

export class ActiveProjectSelection extends Context.Service<ActiveProjectSelection>()('cloudbeaver/ActiveProjectSelection', {
  make: Effect.gen(function* makeActiveProjectSelection() {
    const inputs = yield* ActiveProjectInputs;
    const scope = yield* Effect.scope;
    const owner = yield* Effect.acquireRelease(
      Effect.sync(() => createActiveProjectSelection(inputs, scope)),
      owner => Effect.sync(owner.retire),
    );

    return owner.selection;
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
  static readonly unscoped = (inputs: IActiveProjectInputs): Context.Service.Shape<typeof ActiveProjectSelection> =>
    createActiveProjectSelection(inputs).selection;
}
