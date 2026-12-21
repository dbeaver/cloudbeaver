/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AppAuthService, UserInfoResource } from '@cloudbeaver/core-authentication';
import { readActiveUser } from '@cloudbeaver/core-authentication/Effect/state/ActiveUserQuery.js';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { DataSynchronizationService, PermissionsService, ServerEventId, ServerLicenseStatusResource } from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { NavigationService } from '@cloudbeaver/core-ui';
import { isArraysEqual } from '@cloudbeaver/core-utils';
import { Effect, Exit, Scope } from 'effect';
import { Atom } from 'effect/reactivity';
import { reaction } from 'mobx';

import { type IProjectInfoEvent, ProjectInfoEventHandler } from '../../ProjectInfoEventHandler.js';
import { ProjectInfoResource } from '../../ProjectInfoResource.js';
import { ProjectsService } from '../../ProjectsService.js';
import type { ProjectDirectoryInputs } from '../state/ProjectDirectoryInputs.js';
import { ProjectSnapshotUnavailable } from '../state/errors/ProjectSnapshotUnavailable.js';
import { activeProjectMembership, projectDirectoryState, selectedProjectIds } from '../state/projectDirectoryState.js';

@injectable(() => [
  EffectCompatibilityBootstrap,
  ProjectInfoResource,
  UserInfoResource,
  AppAuthService,
  ServerLicenseStatusResource,
  PermissionsService,
  ProjectsService,
  NavigationService,
  ProjectInfoEventHandler,
  DataSynchronizationService,
])
export class ProjectResourceCompatibilityBootstrap extends Bootstrap {
  private registrations?: Scope.Closeable;
  private unsubscribe?: () => void;
  private unsubscribeSnapshot?: () => void;
  private readonly clearForUserChange = () => this.projectInfoResource.clear();
  private readonly removalConsents = new Map<string, { readonly id: string; readonly isCurrent: () => boolean }>();

  constructor(
    private readonly runtime: EffectCompatibilityBootstrap,
    private readonly projectInfoResource: ProjectInfoResource,
    private readonly userInfoResource: UserInfoResource,
    private readonly appAuthService: AppAuthService,
    private readonly serverLicenseStatusResource: ServerLicenseStatusResource,
    private readonly permissionsService: PermissionsService,
    private readonly projectsService: ProjectsService,
    private readonly navigationService: NavigationService,
    private readonly projectEvents: ProjectInfoEventHandler,
    private readonly dataSynchronizationService: DataSynchronizationService,
  ) {
    super();
  }

  override register(): void {
    if (this.registrations) {
      return;
    }

    this.userInfoResource.onUserChange.addPostHandler(this.clearForUserChange);

    const scope = (this.registrations = Effect.runSync(Scope.make('sequential')));
    const active = () => this.registrations === scope;
    const attach = (register: () => () => void) => Effect.acquireRelease(Effect.sync(register), release => Effect.sync(release));
    const projects = this.projectsService;
    const application = this.runtime.application;
    const resource = this.projectInfoResource;
    const events = this.projectEvents;
    const navigation = this.navigationService.navigationTask;
    const selection = projects.onActiveProjectChange;
    const publishActiveProjects = () => {
      const session = application.current;

      if (active() && session?.active) {
        events.setActiveProjects(session.registry.get(activeProjectMembership).map(project => project.id));
      }
    };

    const publishAfterChange: (typeof selection.handlers)[number] = data => {
      if (data.type === 'after') {
        publishActiveProjects();
      }
    };

    const notifyActiveProjectChange = () => {
      if (active()) {
        void selection.execute({ type: 'after', projects: projects.activeProjectIds });
      }
    };

    Effect.runSync(
      Effect.gen({ self: this }, function* registerProjectLifecycle() {
        yield* attach(() => {
          const barrier: (typeof selection.chain)[number] = {
            executor: navigation,
            type: 'before',
            filter: data => active() && !isArraysEqual(data.projects, projects.activeProjectIds),
          };

          selection.chain.unshift(barrier);

          return () => {
            const index = selection.chain.indexOf(barrier);

            if (index !== -1) {
              selection.chain.splice(index, 1);
            }
          };
        });

        yield* attach(() => {
          this.userInfoResource.onUserChange.addHandler(notifyActiveProjectChange);
          return () => this.userInfoResource.onUserChange.removeHandler(notifyActiveProjectChange);
        });

        yield* attach(() => {
          resource.onDataUpdate.addHandler(notifyActiveProjectChange);
          return () => resource.onDataUpdate.removeHandler(notifyActiveProjectChange);
        });

        yield* attach(() => {
          selection.handlers.unshift(publishAfterChange);
          return () => selection.removeHandler(publishAfterChange);
        });

        yield* attach(() => {
          events.onInit.addHandler(publishActiveProjects);
          return () => events.onInit.removeHandler(publishActiveProjects);
        });

        yield* attach(() =>
          events.onEvent<IProjectInfoEvent>(ServerEventId.CbRmProjectAdded, event => {
            resource.recordProjectEvent(event.projectId, 'Added', event);
            this.pruneRemovalConsents();
          }),
        );

        yield* attach(() =>
          events.onEvent<IProjectInfoEvent>(ServerEventId.CbRmProjectUpdated, event => {
            resource.recordProjectEvent(event.projectId, 'Updated', event);
          }),
        );

        yield* attach(() =>
          events.onEvent<IProjectInfoEvent>(ServerEventId.CbRmProjectRemoved, event => {
            const wasActive = application.current?.registry.get(selectedProjectIds).includes(event.projectId) === true;
            const project = resource.get(event.projectId);
            const removal = resource.captureRemoval(event.projectId, wasActive, event);
            this.pruneRemovalConsents();

            if (wasActive) {
              const projectId = event.projectId;

              if (!active() || !removal.isCurrent() || this.removalConsents.has(projectId)) {
                return;
              }

              const message = this.dataSynchronizationService.requestSynchronization('project', project?.name ?? '');
              const consent = { id: message.id, isCurrent: removal.isCurrent };
              this.removalConsents.set(projectId, consent);

              void message.then(accepted => {
                if (this.removalConsents.get(projectId) !== consent) {
                  return;
                }

                this.removalConsents.delete(projectId);

                if (active() && accepted) {
                  removal.approve();
                }
              });

              this.pruneRemovalConsents();
            } else {
              removal.approve();
            }
          }),
        );
      }).pipe(Scope.provide(scope)),
    );
  }

  private pruneRemovalConsents(retired = false): void {
    for (const [projectId, consent] of this.removalConsents) {
      if (retired || !consent.isCurrent()) {
        this.removalConsents.delete(projectId);
        this.dataSynchronizationService.resolve(consent.id, false);
      }
    }
  }

  override load(): Promise<void> {
    const application = this.runtime.application;
    let activation = Promise.resolve();
    this.unsubscribe = application.registry.subscribe(
      application.session,
      result => {
        this.unsubscribeSnapshot?.();
        this.unsubscribeSnapshot = undefined;
        this.pruneRemovalConsents();
        this.projectInfoResource.acceptSessionChange();

        if (result._tag !== 'Success') {
          return;
        }

        const target = result.value;
        const state = target.registry.get(projectDirectoryState);

        if (!state) {
          return;
        }

        const isCurrent = () => target.active && !application.isDisposed && application.current === target;
        const unavailable = (reason: ProjectSnapshotUnavailable['reason']) =>
          new ProjectSnapshotUnavailable({ sessionIncarnation: target.incarnation, reason });

        const preload = (load: () => Promise<unknown>) =>
          Effect.tryPromise({ try: load, catch: error => (error instanceof Error ? error : new Error(String(error))) });

        const user = this.userInfoResource;
        const authentication = this.appAuthService;
        const license = this.serverLicenseStatusResource;
        const permissions = this.permissionsService;
        const projects = this.projectInfoResource;
        const inputs: ProjectDirectoryInputs = {
          retainEvents: Effect.acquireRelease(
            Effect.sync(() => (isCurrent() ? this.projectEvents.acquireDemand() : undefined)),
            release => Effect.sync(() => release?.()),
          ).pipe(Effect.asVoid),
          admit: Effect.gen(function* admitProjectRequest() {
            if (!isCurrent()) {
              return yield* unavailable('Retired');
            }

            yield* readActiveUser(target).pipe(Effect.mapError(error => (error instanceof Error ? error : new Error(String(error)))));

            if (!isCurrent()) {
              return yield* unavailable('Retired');
            }

            if (!authentication.authenticated) {
              return yield* unavailable('AuthenticationRequired');
            }

            yield* preload(() => license.load());

            if (!isCurrent()) {
              return yield* unavailable('Retired');
            }

            if (permissions.publicDisabled) {
              return yield* unavailable('PublicAccessDisabled');
            }
          }),
        };

        this.unsubscribeSnapshot = target.registry.subscribe(
          state.snapshot,
          () => {
            if (isCurrent()) {
              this.pruneRemovalConsents();
              this.projectInfoResource.acceptSnapshot();
            }
          },
          { immediate: true },
        );

        activation = Effect.runPromise(
          target.activate(
            Effect.gen(function* activateProjectInputs() {
              yield* Effect.acquireRelease(Effect.andThen(Atom.set(state.inputs, inputs), state.invalidate), () =>
                Atom.update(state.inputs, current => (current === inputs ? null : current)),
              );

              yield* Effect.acquireRelease(
                Effect.sync(() => {
                  const invalidate = () => {
                    if (isCurrent()) {
                      projects.markOutdated();
                    }
                  };

                  const stop = reaction(() => authentication.authenticated && !permissions.publicDisabled, invalidate);
                  user.onDataOutdated.addHandler(invalidate);
                  license.onDataOutdated.addHandler(invalidate);

                  return () => {
                    stop();
                    user.onDataOutdated.removeHandler(invalidate);
                    license.onDataOutdated.removeHandler(invalidate);
                  };
                }),
                stop => Effect.sync(stop),
              );
            }),
          ),
        );

        void activation.catch(error => {
          if (isCurrent()) {
            console.error(error);
          }
        });
      },
      { immediate: true },
    );

    return activation;
  }

  protected override dispose(): void {
    const scope = this.registrations;
    this.registrations = undefined;

    if (scope) {
      Effect.runSync(Scope.close(scope, Exit.void));
    }

    this.userInfoResource.onUserChange.removePostHandler(this.clearForUserChange);
    this.unsubscribe?.();
    this.unsubscribeSnapshot?.();
    this.pruneRemovalConsents(true);
    this.projectInfoResource.acceptSessionChange();
  }
}
