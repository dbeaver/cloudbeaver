/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { isResourceAlias, type ResourceKey, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { DEFAULT_NAVIGATOR_VIEW_SETTINGS, type NavigatorViewSettings } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { DatabaseConnectionNavigatorViewSettingsFragment as ConnectionView } from '@cloudbeaver/core-sdk';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Cause, Effect, Semaphore } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { type ConnectionInfoResource, isConnectionInfoParamEqual } from '../../ConnectionInfoResource.js';
import { readConnectionNavigatorSettings, writeConnectionNavigatorSettings } from '../compatibility/connectionNavigatorSettingsTransport.js';
import {
  ConnectionReadAwaitingConsent,
  connectionReadContinuity,
  type IConnectionReadFence,
  isConnectionReadBlocked,
} from './ConnectionReadContinuity.js';
import { connectionReadConsentPending } from './ConnectionReadStatuses.js';
import { connectionRowIdentity } from './ConnectionRows.js';

type SettingsUpdate = NavigatorViewSettings | ((current: ConnectionView) => NavigatorViewSettings);

export class ConnectionNavigatorSettingsEntry {
  readonly result = Atom.make<AsyncResult.AsyncResult<ConnectionView, unknown>>(AsyncResult.initial()).pipe(Atom.keepAlive);
  private readonly lane = Semaphore.makeUnsafe(1);
  private revision = 0;
  private incarnation = 0;
  private deleted = false;
  private rereadBeforeWrite = false;
  private loading?: Promise<ConnectionView>;

  private readonly watch = Atom.make(get => {
    const affects = (event: ResourceKey<IConnectionInfoParams>) =>
      isResourceAlias(event) || ResourceKeyUtils.some(event, target => isConnectionInfoParamEqual(target, this.key));

    const invalidate = () => {
      this.revision++;
      get.registry.set(this.result, AsyncResult.initial());
    };

    const outdated = (event: ResourceKey<IConnectionInfoParams>) => {
      if (this.session.active && affects(event) && !this.deleted) {
        invalidate();
      }
    };

    const remove = (event: ResourceKey<IConnectionInfoParams>) => {
      if (this.session.active && affects(event)) {
        this.deleted = true;
        this.incarnation++;
        invalidate();
      }
    };

    const update = (event: ResourceKey<IConnectionInfoParams>) => {
      if (this.session.active && this.deleted && affects(event) && this.connections.get(this.key)) {
        this.deleted = false;
        invalidate();
      }
    };

    const clear = () => {
      if (this.session.active) {
        this.incarnation++;
        invalidate();
      }
    };

    this.connections.onDataOutdated.addHandler(outdated);
    this.connections.onItemDelete.addHandler(remove);
    this.connections.onItemUpdate.addHandler(update);
    this.connections.onClear.addHandler(clear);
    const releaseContinuity = get.registry.subscribe(connectionReadContinuity, invalidate);
    const releaseConsent = get.registry.subscribe(connectionReadConsentPending(connectionRowIdentity(this.key)), invalidate);
    get.addFinalizer(() => {
      releaseContinuity();
      releaseConsent();
      this.connections.onDataOutdated.removeHandler(outdated);
      this.connections.onItemDelete.removeHandler(remove);
      this.connections.onItemUpdate.removeHandler(update);
      this.connections.onClear.removeHandler(clear);
    });
  }).pipe(Atom.keepAlive);

  constructor(
    readonly session: EffectSession,
    private readonly connections: ConnectionInfoResource,
    private readonly key: IConnectionInfoParams,
  ) {}

  get isLoadable(): boolean {
    return !this.deleted && this.connections.captureReadContinuity(this.session).current() && !this.connections.isReadAwaitingConsent(this.key);
  }

  load(force = false): Promise<ConnectionView> {
    const fence = this.connections.captureReadContinuity(this.session);
    const clone = (value: ConnectionView) => {
      this.assertReadAdmitted(fence);
      return structuredClone(value);
    };

    if (this.loading) {
      return this.loading.then(clone);
    }

    const pending = this.inLane(async () => {
      try {
        return await this.loadCurrent(force, fence);
      } catch (cause) {
        if (isConnectionReadBlocked(cause)) {
          throw cause;
        }

        throw new LoadingError(() => void this.load(true).catch(() => {}), undefined, { cause });
      }
    });

    this.loading = pending.finally(() => {
      this.loading = undefined;
    });

    return this.loading.then(clone);
  }

  update(settings: SettingsUpdate | null): Promise<{ readonly view: ConnectionView; readonly isCurrent: () => boolean }> {
    return this.inLane(async () => {
      const current = await this.loadCurrent(this.rereadBeforeWrite);
      const { active, enter } = this.captureOperation();
      let command: Parameters<typeof writeConnectionNavigatorSettings>[1];

      if (!settings) {
        command = { type: 'Clear', input: { projectId: this.key.projectId, id: this.key.connectionId } };
      } else {
        const changes = typeof settings === 'function' ? settings(structuredClone(current)) : settings;
        const baseline = changes.userSettings ? current.navigatorSettings : current.defaultNavigatorSettings;
        command = { type: 'Set', input: { ...this.key, settings: { ...DEFAULT_NAVIGATOR_VIEW_SETTINGS, ...baseline, ...changes } } };
      }

      let dispatched = false;
      const dispatch = () => {
        enter();
        dispatched = true;
      };

      let connection: ConnectionView;

      try {
        connection = await writeConnectionNavigatorSettings(this.session, command, dispatch);
        this.verifyId(connection);
      } catch (error) {
        if (dispatched && this.session.active) {
          this.rereadBeforeWrite = true;

          if (active()) {
            this.session.registry.set(this.result, AsyncResult.initial());
          }
        }

        throw error;
      }

      if (active()) {
        this.session.registry.set(this.result, AsyncResult.success(connection));
      }

      return { view: structuredClone(connection), isCurrent: active };
    });
  }

  private async inLane<A>(run: () => Promise<A>): Promise<A> {
    this.assertSession();
    this.session.registry.get(this.watch);
    const incarnation = this.incarnation;

    return await Effect.runPromise(
      this.lane.withPermit(
        Effect.tryPromise({
          try: () => {
            this.assertSession();

            if (this.deleted || this.incarnation !== incarnation) {
              throw new Error('The connection navigator settings operation was superseded');
            }

            return run();
          },
          catch: error => error,
        }),
      ),
    );
  }

  private async loadCurrent(force: boolean, fence = this.connections.captureReadContinuity(this.session)): Promise<ConnectionView> {
    this.assertReadAdmitted(fence);
    const { registry } = this.session;

    const previous = registry.get(this.result);

    if (!force && previous._tag === 'Success' && this.connections.get(this.key)) {
      return structuredClone(previous.value);
    }

    if (!force && previous._tag === 'Failure') {
      throw Cause.squash(previous.cause);
    }

    const { enter, unchanged } = this.captureOperation();
    const admit = () => {
      this.assertReadAdmitted(fence);
      enter();
    };

    registry.set(this.result, AsyncResult.initial(true));

    try {
      if (!unchanged()) {
        throw new Error('The navigator settings read is no longer admitted');
      }

      await fence.run(() =>
        force && this.connections.getException(this.key) ? this.connections.refresh(this.key) : this.connections.load(this.key),
      );

      admit();
      const result = await fence.run(() => readConnectionNavigatorSettings(this.session, this.key, admit));
      admit();
      const connection = result.find(candidate => candidate.id === this.key.connectionId && candidate.projectId === this.key.projectId);

      if (!connection) {
        throw new Error('The requested connection navigator settings were not found');
      }

      registry.set(this.result, AsyncResult.success(connection));
      this.rereadBeforeWrite = false;

      return structuredClone(connection);
    } catch (error) {
      if (unchanged() && fence.current() && !isConnectionReadBlocked(error)) {
        registry.set(this.result, AsyncResult.failure(Cause.fail(error)));
      }

      throw error;
    }
  }

  private assertReadAdmitted(fence: IConnectionReadFence): void {
    fence.enter();

    if (this.connections.isReadAwaitingConsent(this.key)) {
      throw new ConnectionReadAwaitingConsent();
    }
  }

  private captureOperation() {
    const revision = this.revision;
    const unchanged = () => this.session.active && this.revision === revision && !this.deleted;
    const active = () => unchanged() && !!this.connections.get(this.key);

    return {
      active,
      unchanged,
      enter: () => {
        if (!active()) {
          throw new Error('The navigator settings operation is no longer admitted');
        }
      },
    };
  }

  private verifyId(connection: ConnectionView): void {
    if (connection.id !== this.key.connectionId || connection.projectId !== this.key.projectId) {
      throw new Error('The navigator settings acknowledgement did not match the requested connection');
    }
  }

  private assertSession(): void {
    if (!this.session.active) {
      throw new Error('The navigator settings session is no longer active');
    }
  }
}
