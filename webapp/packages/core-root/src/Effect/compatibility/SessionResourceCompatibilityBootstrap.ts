/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ClientActivityService } from '@cloudbeaver/core-client-activity';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { Effect, Exit, Scope } from 'effect';

import { SessionResource } from '../../SessionResource.js';
import { SessionDataResource } from '../../SessionDataResource.js';
import { SessionInfoEventHandler } from '../../SessionInfoEventHandler.js';
import { SessionPermissionEventHandler } from '../../SessionPermissionEventHandler.js';
import { SessionPermissionsResource } from '../../SessionPermissionsResource.js';
import { serverSessionState } from '../state/serverSessionState.js';
import { EffectCompatibilityBootstrap } from './EffectCompatibilityBootstrap.js';
import { retainSessionActivity } from './retainSessionActivity.js';
import { SessionPermissionAccess } from './SessionPermissionAccess.js';

@injectable(() => [
  EffectCompatibilityBootstrap,
  SessionResource,
  SessionPermissionsResource,
  SessionInfoEventHandler,
  SessionPermissionEventHandler,
  SessionPermissionAccess,
  SessionDataResource,
  ClientActivityService,
])
export class SessionResourceCompatibilityBootstrap extends Bootstrap {
  private unsubscribe?: () => void;
  private unsubscribeQuery?: () => void;
  private unsubscribeRevision?: () => void;
  private unsubscribePermissions?: () => void;
  private unsubscribePermissionRevision?: () => void;
  private unsubscribeSessionData?: () => void;
  private activityScope?: Scope.Closeable;

  constructor(
    private readonly runtime: EffectCompatibilityBootstrap,
    private readonly sessionResource: SessionResource,
    private readonly sessionPermissionsResource: SessionPermissionsResource,
    private readonly sessionEvents: SessionInfoEventHandler,
    private readonly permissionEvents: SessionPermissionEventHandler,
    private readonly permissionAccess: SessionPermissionAccess,
    private readonly sessionDataResource: SessionDataResource,
    private readonly clientActivityService: ClientActivityService,
  ) {
    super();
  }

  override load(): Promise<void> {
    const application = this.runtime.application;
    let previous: typeof application.current;
    let starting = true;
    let initialActivation = Promise.resolve();

    if (!this.activityScope) {
      const scope = (this.activityScope = Effect.runSync(Scope.make('sequential')));
      Effect.runSync(
        Scope.provide(
          retainSessionActivity(this.clientActivityService, isRetained => this.sessionResource.pingSession(isRetained)),
          scope,
        ),
      );
    }

    this.unsubscribeSessionData = this.sessionDataResource.attachInvalidation();
    this.unsubscribe = application.registry.subscribe(
      application.session,
      result => {
        this.unsubscribeQuery?.();
        this.unsubscribeRevision?.();
        this.unsubscribePermissions?.();
        this.unsubscribePermissionRevision?.();
        const target = result._tag === 'Success' && result.value.active ? result.value : undefined;
        const retired = previous !== undefined && previous !== target;
        previous = target;
        this.permissionAccess.notify();

        if (retired) {
          this.sessionPermissionsResource.acceptSessionChange();
          this.sessionResource.acceptInvalidation();
        }

        if (!target || application.current !== target) {
          return;
        }

        const state = target.registry.get(serverSessionState);

        if (!state) {
          return;
        }

        const isCurrent = () => target.active && !application.isDisposed && application.current === target;
        const topics = [this.sessionEvents, this.permissionEvents];
        const retain = Effect.gen({ self: this }, function* retainSessionCompatibility() {
          const parent = yield* Effect.scope;
          const scope = yield* Scope.fork(parent, 'sequential');

          yield* Effect.gen({ self: this }, function* acquireSessionEvents() {
            yield* Effect.acquireRelease(
              Effect.sync(() => this.sessionPermissionsResource.attachRefreshInvalidation(isCurrent)),
              release => Effect.sync(release),
            );

            yield* Effect.acquireRelease(
              Effect.sync(() => this.sessionPermissionsResource.attachConsent(isCurrent)),
              release => Effect.sync(release),
            );

            yield* Effect.forEach(topics, topic =>
              Effect.acquireRelease(
                Effect.sync(() => topic.acquireDemand()),
                release => Effect.sync(release),
              ),
            );
          }).pipe(
            Scope.provide(scope),
            Effect.onError(cause => Scope.close(scope, Exit.failCause(cause))),
          );
        });

        this.unsubscribePermissionRevision = target.registry.subscribe(state.permissions.revision, () => {
          if (isCurrent()) {
            this.sessionPermissionsResource.acceptInvalidation();
          }
        });

        let publishedPermissions: NonNullable<SessionPermissionAccess['snapshot']>['result'] | undefined;
        this.unsubscribePermissions = target.registry.subscribe(
          state.permissions.snapshot,
          snapshot => {
            if (!isCurrent()) {
              return;
            }

            this.permissionAccess.notify();

            if (
              snapshot.result._tag === 'Success' &&
              !snapshot.result.waiting &&
              !snapshot.needsRefresh &&
              snapshot.result !== publishedPermissions
            ) {
              publishedPermissions = snapshot.result;
              this.sessionPermissionsResource.acceptSnapshot();
            }
          },
          { immediate: true },
        );

        const activation = Effect.runPromise(target.activate(retain)).catch(error => {
          if (isCurrent()) {
            throw error;
          }
        });

        if (starting) {
          initialActivation = activation;
        } else {
          void activation.catch(error => console.error(error));
        }

        this.unsubscribeRevision = target.registry.subscribe(state.revision, () => {
          if (isCurrent()) {
            this.sessionResource.acceptInvalidation();
          }
        });

        let published: NonNullable<SessionResource['data']> | undefined;
        this.unsubscribeQuery = target.registry.subscribe(
          state.query,
          result => {
            if (!isCurrent() || result._tag !== 'Success') {
              return;
            }

            const snapshot = this.sessionResource.data;

            if (snapshot && published !== snapshot) {
              published = snapshot;
              this.sessionResource.acceptSnapshot();
            }
          },
          { immediate: true },
        );
      },
      { immediate: true },
    );

    starting = false;

    return initialActivation;
  }

  protected override dispose(): void {
    if (this.activityScope) {
      Effect.runSync(Scope.close(this.activityScope, Exit.void));
      this.activityScope = undefined;
    }

    this.unsubscribe?.();
    this.unsubscribeQuery?.();
    this.unsubscribeRevision?.();
    this.unsubscribePermissions?.();
    this.unsubscribePermissionRevision?.();
    this.unsubscribeSessionData?.();
    this.sessionPermissionsResource.acceptSessionChange();
    this.permissionAccess.notify();
  }
}
