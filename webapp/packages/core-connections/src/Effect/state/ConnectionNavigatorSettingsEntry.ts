/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { DEFAULT_NAVIGATOR_VIEW_SETTINGS, type NavigatorViewSettings } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { DatabaseConnectionNavigatorViewSettingsFragment as ConnectionView } from '@cloudbeaver/core-sdk';
import { Cause, Effect, Exit, Semaphore } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { readConnectionNavigatorSettings, writeConnectionNavigatorSettings } from '../compatibility/connectionNavigatorSettingsTransport.js';
import {
  connectionReadContinuity,
  captureSessionReadFence,
  ConnectionReadAwaitingConsent,
  ConnectionReadSuperseded,
  isConnectionReadBlocked,
} from './ConnectionReadContinuity.js';
import {
  connectionReadConsentPending,
  connectionReadStatusSnapshot,
  connectionReadEpoch,
  connectionMetadataRevision,
} from './ConnectionReadStatuses.js';
import { connectionRowIdentity, connectionDeleted } from './ConnectionRows.js';
import { cachedConnection, captureConnectionAdmission, captureConnectionRead, readConnectionInventory } from './connectionInventory.js';

type SettingsUpdate = NavigatorViewSettings | ((current: ConnectionView) => NavigatorViewSettings);
type Result = AsyncResult.AsyncResult<ConnectionView, unknown>;
const initial = AsyncResult.initial<ConnectionView, unknown>();
const entries = Atom.family((session: EffectSession) =>
  Atom.family((id: string) =>
    Atom.make(() => {
      const [projectId, connectionId] = JSON.parse(id) as [string, string];
      return new ConnectionNavigatorSettingsEntry(session, { projectId, connectionId });
    }).pipe(Atom.keepAlive),
  ),
);

export function connectionNavigatorSettingsEntry(session: EffectSession, key: IConnectionInfoParams): ConnectionNavigatorSettingsEntry {
  if (!session.active) {
    throw new ConnectionReadSuperseded();
  }

  return session.registry.get(entries(session)(connectionRowIdentity(key)));
}

export class ConnectionNavigatorSettingsEntry {
  private readonly lane = Semaphore.makeUnsafe(1);
  private readonly id: string;
  private readonly generation: Atom.Atom<object>;
  private readonly value = Atom.make<{ generation: object; result: Result } | null>(null).pipe(Atom.keepAlive);
  readonly result: Atom.Atom<Result>;
  private reconcile = false;

  constructor(
    readonly session: EffectSession,
    private readonly key: IConnectionInfoParams,
  ) {
    this.id = connectionRowIdentity(key);
    this.generation = Atom.make(get => {
      get(connectionReadEpoch);
      get(connectionMetadataRevision(this.id));
      get(connectionDeleted(this.id));
      get(connectionReadConsentPending(this.id));
      get(connectionReadContinuity);

      return {};
    }).pipe(Atom.setLazy(false), Atom.keepAlive);

    this.result = Atom.make(get => {
      const current = get(this.value);
      return current && current.generation === get(this.generation) ? current.result : initial;
    });
  }

  get isLoadable(): boolean {
    return (
      this.session.active &&
      !this.session.registry.get(connectionDeleted(this.id)) &&
      captureSessionReadFence(this.session).current() &&
      !this.session.registry.get(connectionReadConsentPending(this.id))
    );
  }

  load(force = false): Effect.Effect<ConnectionView, unknown> {
    const { session, key } = this;
    const admission = captureConnectionAdmission(session, key);
    const fence = captureSessionReadFence(session);
    const before = session.active ? session.registry.get(this.value) : null;

    return session.run(
      this.lane.withPermit(
        Effect.gen({ self: this }, function* read() {
          if (!admission.current() || !fence.current()) {
            return yield* Effect.fail(new ConnectionReadSuperseded());
          }

          return yield* this.loadCurrent(force && session.registry.get(this.value) === before);
        }),
      ),
    );
  }

  update(
    settings: SettingsUpdate | null,
    draftCurrent: () => boolean = () => true,
  ): Effect.Effect<{ readonly view: ConnectionView; readonly isCurrent: () => boolean; readonly nodePath?: string }, unknown> {
    const { session, key } = this;
    const admission = captureConnectionAdmission(session, key);
    const fence = captureSessionReadFence(session);

    return this.lane.withPermit(
      Effect.gen({ self: this }, function* write() {
        if (!draftCurrent() || !admission.current() || !fence.current()) {
          return yield* Effect.fail(new ConnectionReadSuperseded());
        }

        const current = yield* this.loadCurrent(this.reconcile);

        if (!draftCurrent() || !admission.current() || !fence.current()) {
          return yield* Effect.fail(new ConnectionReadSuperseded());
        }

        const generation = session.registry.get(this.generation);
        const admitted = captureConnectionRead(session, key);
        const isCurrent = () => admission.current() && fence.current() && admitted() && session.registry.get(this.generation) === generation;
        let command: Parameters<typeof writeConnectionNavigatorSettings>[1];

        if (!settings) {
          command = { type: 'Clear', input: { projectId: key.projectId, id: key.connectionId } };
        } else {
          const changes = typeof settings === 'function' ? settings(structuredClone(current)) : settings;
          const baseline = changes.userSettings ? current.navigatorSettings : current.defaultNavigatorSettings;
          command = { type: 'Set', input: { ...key, settings: { ...DEFAULT_NAVIGATOR_VIEW_SETTINGS, ...baseline, ...changes } } };
        }

        let dispatched = false;
        const dispatch = () => {
          if (!draftCurrent() || !isCurrent()) {
            throw new ConnectionReadSuperseded();
          }

          dispatched = true;
        };

        const write = writeConnectionNavigatorSettings(session, command, dispatch).pipe(
          Effect.flatMap(view =>
            view.id === key.connectionId && view.projectId === key.projectId
              ? Effect.succeed(view)
              : Effect.fail(new Error('The navigator settings acknowledgement did not match the requested connection')),
          ),
        );

        const view = yield* write.pipe(
          Effect.onExit(exit =>
            Effect.sync(() => {
              if (Exit.isFailure(exit) && dispatched && admission.current()) {
                this.reconcile = true;

                if (isCurrent()) {
                  session.registry.set(this.value, null);
                }
              }
            }),
          ),
        );

        if (isCurrent()) {
          session.registry.set(this.value, { generation, result: AsyncResult.success(view) });
        }

        const row = cachedConnection(session, key);

        return { view: structuredClone(view), isCurrent: () => draftCurrent() && isCurrent(), nodePath: row?.connected ? row.nodePath : undefined };
      }),
    );
  }

  private loadCurrent(force: boolean) {
    return Effect.gen({ self: this }, function* load() {
      const { session, key, id } = this;
      const { registry } = session;

      if (!session.active || registry.get(connectionDeleted(id))) {
        return yield* Effect.fail(new ConnectionReadSuperseded());
      }

      if (registry.get(connectionReadConsentPending(id))) {
        return yield* Effect.fail(new ConnectionReadAwaitingConsent());
      }

      const previous = registry.get(this.result);

      if (!force && previous._tag === 'Success' && captureConnectionRead(session, key)()) {
        return structuredClone(previous.value);
      }

      if (!force && previous._tag === 'Failure') {
        return yield* Effect.failCause(previous.cause);
      }

      const fence = captureSessionReadFence(session);
      const generation = registry.get(this.generation);
      const current = () => session.active && fence.current() && registry.get(this.generation) === generation;
      registry.set(this.value, { generation, result: previous._tag === 'Success' ? AsyncResult.waiting(previous) : AsyncResult.initial(true) });
      const read = Effect.gen(function* readSettings() {
        yield* readConnectionInventory(session, { kind: 'exact', keys: [key] }, force && !!registry.get(connectionReadStatusSnapshot(id))?.exception);
        const check = captureConnectionRead(session, key);
        const enter = () => {
          if (!current() || !check()) {
            throw new ConnectionReadSuperseded();
          }
        };

        yield* Effect.try({ try: enter, catch: cause => cause });
        const result = yield* readConnectionNavigatorSettings(session, key, enter);
        yield* Effect.try({ try: enter, catch: cause => cause });
        const connection = result.find(row => row.id === key.connectionId && row.projectId === key.projectId);

        if (!connection) {
          return yield* Effect.fail(new Error('The requested connection navigator settings were not found'));
        }

        return connection;
      });

      const connection = yield* Effect.raceFirst(read, fence.interrupted).pipe(
        Effect.onExit(exit =>
          Effect.sync(() => {
            if (!current() || !Exit.isFailure(exit)) {
              return;
            }

            const cause = Cause.squash(exit.cause);

            if (Cause.hasInterruptsOnly(exit.cause) || isConnectionReadBlocked(cause) || cause instanceof ConnectionReadSuperseded) {
              registry.set(this.value, null);
              return;
            }

            registry.set(this.value, { generation, result: AsyncResult.failure<ConnectionView, unknown>(exit.cause) });
          }),
        ),
      );

      if (!current()) {
        return yield* Effect.fail(new ConnectionReadSuperseded());
      }

      registry.set(this.value, { generation, result: AsyncResult.success(connection) });
      this.reconcile = false;

      return structuredClone(connection);
    });
  }
}
