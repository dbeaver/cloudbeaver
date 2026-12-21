/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { ProjectInfo } from '@cloudbeaver/core-sdk/effect/projects';
import { Effect } from 'effect';
import { type Atom, AtomRegistry } from 'effect/reactivity';

import type { ProjectDirectoryState } from '../state/createProjectDirectoryState.js';
import { isProjectAccessDenied, ProjectSnapshotUnavailable } from '../state/errors/ProjectSnapshotUnavailable.js';
import { projectDirectoryState } from '../state/projectDirectoryState.js';
import { ProjectProjectionSuperseded } from './errors/ProjectProjectionSuperseded.js';

@injectable(() => [EffectCompatibilityBootstrap])
export class ProjectDirectoryBootstrap extends Bootstrap {
  constructor(private readonly runtime: EffectCompatibilityBootstrap) {
    super();
  }

  get snapshot(): Atom.Type<ProjectDirectoryState['snapshot']> | null {
    const application = this.runtime.applicationIfInitialized;
    const target = application?.current;
    const state = target?.active && !application?.isDisposed ? target.registry.get(projectDirectoryState) : null;

    return target && state ? target.registry.get(state.snapshot) : null;
  }

  captureInventory(refresh = false): {
    readonly incarnation: string | null;
    readonly isCurrent: () => boolean;
    readonly run: (signal?: AbortSignal) => Promise<readonly ProjectInfo[] | undefined>;
  } {
    return this.captureOperation(state =>
      (refresh ? state.refreshSnapshot : state.readAdmittedSnapshot).pipe(Effect.catchIf(isProjectAccessDenied, () => Effect.succeed(undefined))),
    );
  }

  invalidate(): void {
    this.update(state => state.invalidate);
  }

  clearSnapshot(): void {
    this.update(state => state.clearSnapshot);
  }

  recordEvent(projectId: string, kind: 'Added' | 'Updated', event: object): void {
    this.update(state => state.recordEvent(projectId, kind, event));
  }

  captureRemoval(projectId: string, holdDisplay: boolean, event?: object): { readonly approve: () => boolean; readonly isCurrent: () => boolean } {
    const operation = this.captureOperation(state => state.readSnapshot);
    const token = this.update(state => state.recordRemoval(projectId, holdDisplay, event));
    const isCurrent = () => operation.isCurrent() && token !== undefined && this.update(state => state.isRemovalCurrent(token)) === true;

    return {
      approve: () => operation.isCurrent() && token !== undefined && this.update(state => state.approveRemoval(token)) === true,
      isCurrent,
    };
  }

  captureSelection(selected: readonly string[], removed: readonly string[]): () => boolean {
    const operation = this.captureOperation(state => state.readSnapshot);
    const guard = this.update(state => state.captureSelection(selected, removed));

    return () => operation.isCurrent() && guard !== undefined && this.update(() => guard) === true;
  }

  private update<A>(effect: (state: ProjectDirectoryState) => Effect.Effect<A, never, AtomRegistry.AtomRegistry>): A | undefined {
    const application = this.runtime.application;
    const target = application.current;
    const state = target?.active && !application.isDisposed ? target.registry.get(projectDirectoryState) : null;

    if (target && state) {
      return Effect.runSync(Effect.provideService(effect(state), AtomRegistry.AtomRegistry, target.registry));
    }

    if (target?.active && !state) {
      throw new ProjectSnapshotUnavailable({ sessionIncarnation: target.incarnation, reason: 'MissingBindings' });
    }

    return undefined;
  }

  private captureOperation<A, E>(execute: (state: ProjectDirectoryState) => Effect.Effect<A, E, AtomRegistry.AtomRegistry>) {
    const application = this.runtime.application;
    const target = application.current;
    const state = target?.active ? target.registry.get(projectDirectoryState) : null;

    if (target?.active && !state) {
      throw new ProjectSnapshotUnavailable({ sessionIncarnation: target.incarnation, reason: 'MissingBindings' });
    }

    const clearRevision = target && state ? target.registry.get(state.clearRevision) : null;
    const isCurrent = () =>
      target !== undefined &&
      state !== null &&
      target.active &&
      !application.isDisposed &&
      application.current === target &&
      target.registry.get(projectDirectoryState) === state &&
      target.registry.get(state.clearRevision) === clearRevision;

    return {
      incarnation: target?.incarnation ?? null,
      isCurrent,
      run: async (signal?: AbortSignal): Promise<A> => {
        if (!target || !state || !isCurrent()) {
          throw new ProjectProjectionSuperseded({ incarnation: target?.incarnation ?? null });
        }

        try {
          const result = await Effect.runPromise(target.run(execute(state)), { signal });

          if (!isCurrent()) {
            throw new ProjectProjectionSuperseded({ incarnation: target.incarnation });
          }

          return result;
        } catch (cause) {
          if (!isCurrent()) {
            throw new ProjectProjectionSuperseded({ incarnation: target.incarnation, cause });
          }

          throw cause;
        }
      },
    };
  }
}
