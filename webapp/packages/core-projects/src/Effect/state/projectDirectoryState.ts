/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { activeIdentityRevision } from '@cloudbeaver/core-authentication/Effect/state/activeUserState.js';
import type { EffectRuntimeService } from '@cloudbeaver/core-root/Effect/lifecycle/EffectRuntimeService.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { serverConfigurationState } from '@cloudbeaver/core-root/ServerConfiguration/state/serverConfigurationState.js';
import type { ProjectInfo } from '@cloudbeaver/core-sdk/effect/projects';
import { type Context, Effect, Option, type Scope } from 'effect';
import { Atom } from 'effect/reactivity';

import type { ActiveProjectSelection } from '../domain/ActiveProjectSelection.js';
import type { ProjectDirectoryState } from './createProjectDirectoryState.js';

export const projectDirectoryState = Atom.make<ProjectDirectoryState | null>(null).pipe(Atom.keepAlive);

const emptySelection: readonly ProjectInfo[] = Object.freeze([]);
type Selection = Context.Service.Shape<typeof ActiveProjectSelection>;
const selection = Atom.make<Selection | null>(null).pipe(Atom.keepAlive);
const selectionRevision = Atom.make(0).pipe(Atom.keepAlive);
const distributed = Atom.make(get => {
  const config = get(serverConfigurationState);
  return !!config && get(config.display)?.distributed === true;
});

export const selectedProjectIds = Atom.make(get => {
  const owner = get(selection);
  get(selectionRevision);
  get(activeIdentityRevision);

  return owner && get(distributed) ? Object.freeze([...owner.readSavedIds()]) : Object.freeze([] as string[]);
});

export const activeProjectsSnapshot = Atom.make(get => {
  const owner = get(selection);
  const directory = get(projectDirectoryState);

  if (!owner || !directory) {
    return emptySelection;
  }

  get(selectionRevision);
  const rows = owner.resolve(get(directory.snapshot).displayProjects, get(selectedProjectIds));
  const previous = Option.getOrUndefined(get.self<readonly ProjectInfo[]>());

  return previous && previous.length === rows.length && previous.every((row, index) => row === rows[index]) ? previous : Object.freeze(rows);
}).pipe(Atom.keepAlive);

export const activeProjectMembership = Atom.make(get => {
  const directory = get(projectDirectoryState);
  const selected = get(activeProjectsSnapshot);

  if (!directory || !selected.length) {
    return emptySelection;
  }

  const { projects, displayProjects } = get(directory.snapshot);

  return projects === displayProjects ? selected : Object.freeze(selected.filter(project => projects.includes(project)));
});

export function bindActiveProjects(application: EffectRuntimeService['Service'], owner: Selection): Effect.Effect<void, never, Scope.Scope> {
  return Effect.acquireRelease(
    Effect.sync(() =>
      application.registry.subscribe(
        application.session,
        result => {
          if (result._tag === 'Success' && result.value.active && application.current === result.value) {
            result.value.registerIngress(activateSelection(result.value, owner));
          }
        },
        { immediate: true },
      ),
    ),
    release => Effect.sync(release),
  ).pipe(Effect.asVoid);
}

function activateSelection(session: EffectSession, owner: Selection): Effect.Effect<void, never, Scope.Scope> {
  const { registry } = session;
  const directory = registry.get(projectDirectoryState);

  if (!directory) {
    return Effect.void;
  }

  const current = () => session.active && registry.get(selection) === owner && registry.get(projectDirectoryState) === directory;
  const changed = () => {
    if (current()) {
      registry.update(selectionRevision, revision => revision + 1);
    }
  };

  return Effect.acquireRelease(
    Effect.sync(() => {
      owner.onSelectionCommitted.addHandler(changed);
      registry.set(selection, owner);
      let previous = registry.get(directory.snapshot);

      return registry.subscribe(directory.snapshot, snapshot => {
        const before = previous;
        previous = snapshot;

        if (!current() || before.displayProjects === snapshot.displayProjects || snapshot.result._tag === 'Initial') {
          return;
        }

        const available = new Set(snapshot.displayProjects.map(project => project.id));
        const removed = before.displayProjects.filter(project => !available.has(project.id)).map(project => project.id);
        const selected = registry.get(selectedProjectIds);

        if (removed.some(id => selected.includes(id))) {
          const attached = () => current() && registry.get(distributed);
          void Effect.runPromise(session.run(owner.removeSelectedProjects(removed, attached))).catch(error => {
            if (current()) {
              console.error(error);
            }
          });
        }
      });
    }),
    unsubscribe =>
      Effect.sync(() => {
        unsubscribe();
        owner.onSelectionCommitted.removeHandler(changed);
        registry.update(selection, current => (current === owner ? null : current));
      }),
  ).pipe(Effect.asVoid);
}
