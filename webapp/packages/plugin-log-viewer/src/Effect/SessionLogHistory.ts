/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AppAuthService, UserInfoResource } from '@cloudbeaver/core-authentication';
import { readActiveUser } from '@cloudbeaver/core-authentication/Effect/state/ActiveUserQuery.js';
import { injectable } from '@cloudbeaver/core-di';
import { ServerEventId, SessionResource } from '@cloudbeaver/core-root';
import { observeSessionReadiness } from '@cloudbeaver/core-root/Effect/state/sessionReadiness.js';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { LoadingError, uuid } from '@cloudbeaver/core-utils';
import { DateTime, Effect, type Scope } from 'effect';
import { Atom } from 'effect/reactivity';

import type { ILogEntry } from '../LogViewer/ILogEntry.js';
import { LogViewerSettingsService } from '../LogViewer/LogViewerSettingsService.js';
import { SessionLogsEventHandler } from '../SessionLogsEventHandler.js';
import { drainSessionLog } from './drainSessionLog.js';

interface LogSnapshot {
  readonly items: readonly ILogEntry[];
  readonly epoch: number;
  readonly revision: number;
  readonly settled: number;
  readonly error: LoadingError | null;
}

const initial: LogSnapshot = { items: [], epoch: 0, revision: 0, settled: -1, error: null };
export const sessionLogSnapshot = Atom.make(initial).pipe(Atom.keepAlive);
export const emptySessionLogSnapshot = Atom.make(initial);

class SessionLogBatchUnconfirmed extends Error {
  constructor(cause: unknown) {
    super('Session log batch consumption is unconfirmed; a new request cannot replay this batch', { cause });
  }
}

@injectable(() => [
  EffectCompatibilityBootstrap,
  SessionResource,
  UserInfoResource,
  AppAuthService,
  LogViewerSettingsService,
  SessionLogsEventHandler,
])
export class SessionLogHistory {
  private readonly flights = new WeakMap<EffectSession, Promise<void>>();
  private readonly consumers = new WeakMap<EffectSession, { signals: Set<AbortSignal>; release: () => void }>();
  private retired = false;
  private stopReadiness?: () => void;

  constructor(
    private readonly runtime: EffectCompatibilityBootstrap,
    private readonly sessionResource: SessionResource,
    private readonly userInfoResource: UserInfoResource,
    private readonly appAuthService: AppAuthService,
    private readonly logViewerSettingsService: LogViewerSettingsService,
    private readonly events: SessionLogsEventHandler,
  ) {}

  register(): void {
    if (this.retired || this.stopReadiness) {
      return;
    }

    this.stopReadiness = observeSessionReadiness(this.runtime.application, { accepted: this.onSessionUpdate, invalidated: this.onInvalidation });
    this.userInfoResource.onDataOutdated.addHandler(this.onInvalidation);
  }

  dispose(): void {
    this.retired = true;
    this.stopReadiness?.();
    this.stopReadiness = undefined;
    this.userInfoResource.onDataOutdated.removeHandler(this.onInvalidation);
  }

  private readonly onSessionUpdate = (session: EffectSession) => {
    if (this.isCurrent(session)) {
      this.clear(session);
      this.invalidate(session);
    }
  };

  private readonly onInvalidation = () => {
    const session = this.runtime.applicationIfInitialized?.current;

    if (session?.active) {
      this.invalidate(session);
    }
  };

  retain(session: EffectSession, signal: AbortSignal): Effect.Effect<unknown, never, Scope.Scope> {
    return Effect.acquireRelease(
      Effect.sync(() => {
        if (signal.aborted || !this.isCurrent(session)) {
          return undefined;
        }

        let consumer = this.consumers.get(session);

        if (!consumer) {
          const stop = this.events.onEvent(ServerEventId.CbSessionLogUpdated, () => this.invalidate(session));
          const releaseDemand = this.events.acquireDemand();
          consumer = {
            signals: new Set(),
            release() {
              stop();
              releaseDemand();
            },
          };

          this.consumers.set(session, consumer);
        }

        const wasRetained = this.hasDemand(session);
        const retained = consumer;
        retained.signals.add(signal);

        if (!wasRetained && !this.flights.has(session)) {
          this.invalidate(session);
        }

        return () => {
          retained.signals.delete(signal);

          if (retained.signals.size === 0) {
            this.consumers.delete(session);
            retained.release();
          }
        };
      }),
      release => Effect.sync(() => release?.()),
    );
  }

  clear(session: EffectSession): void {
    if (this.isCurrent(session)) {
      session.registry.update(sessionLogSnapshot, snapshot => ({
        ...snapshot,
        items: [],
        epoch: snapshot.epoch + 1,
        settled: snapshot.revision,
      }));
    }
  }

  private invalidate(session: EffectSession): void {
    if (this.isCurrent(session)) {
      session.registry.update(sessionLogSnapshot, snapshot => ({ ...snapshot, revision: snapshot.revision + 1 }));
      void this.read(session);
    }
  }

  private read(session: EffectSession): Promise<void> {
    if (!this.isCurrent(session) || !this.hasDemand(session)) {
      return Promise.resolve();
    }

    const pending = this.flights.get(session);

    if (pending) {
      return pending;
    }

    const captured = session.registry.get(sessionLogSnapshot);

    if (captured.settled === captured.revision || captured.error) {
      return Promise.resolve();
    }

    const task = Promise.resolve()
      .then(() => this.readBatch(session, captured))
      .finally(() => {
        this.flights.delete(session);

        void this.read(session);
      });

    this.flights.set(session, task);

    return task;
  }

  private isCurrent(session: EffectSession): boolean {
    return !this.retired && session.active && this.runtime.applicationIfInitialized?.current === session;
  }

  private hasDemand(session: EffectSession): boolean {
    const consumer = this.consumers.get(session);
    return consumer !== undefined && [...consumer.signals].some(signal => !signal.aborted);
  }

  private async readBatch(session: EffectSession, captured: LogSnapshot): Promise<void> {
    const current = () => this.isCurrent(session) && session.registry.get(sessionLogSnapshot).epoch === captured.epoch;
    const assertCurrent = () => {
      if (!current()) {
        throw new Error('The session log read was superseded');
      }
    };

    let dispatched = false;
    let revision = captured.revision;

    try {
      assertCurrent();
      await this.sessionResource.load();
      assertCurrent();
      await Effect.runPromise(readActiveUser(session));
      assertCurrent();

      if (!this.appAuthService.authenticated) {
        this.clear(session);
        return;
      }

      if (!this.hasDemand(session)) {
        return;
      }

      const transport = session.registry.get(sessionGraphQLTransport);

      if (!transport) {
        throw new Error('The session log transport is unavailable');
      }

      const maxLogRecords = this.logViewerSettingsService.maxLogRecords;
      const { log } = await Effect.runPromise(
        drainSessionLog(transport, this.logViewerSettingsService.logBatchSize, () => {
          assertCurrent();

          if (dispatched) {
            throw new SessionLogBatchUnconfirmed(undefined);
          }

          if (!this.appAuthService.authenticated || !this.hasDemand(session)) {
            throw new Error('The session log read is no longer admitted');
          }

          revision = session.registry.get(sessionLogSnapshot).revision;
          dispatched = true;
        }),
      );

      if (!current()) {
        return;
      }

      if (!this.appAuthService.authenticated) {
        this.clear(session);
        return;
      }

      const rows = log
        .map<ILogEntry>(item => ({
          id: uuid(),
          type: item.type,
          time: item.time === null ? undefined : DateTime.formatIso(item.time),
          message: item.message ?? undefined,
          stackTrace: item.stackTrace ?? undefined,
        }))
        .reverse();

      session.registry.update(sessionLogSnapshot, snapshot => ({
        ...snapshot,
        items: [...rows, ...snapshot.items].slice(0, Math.max(0, Math.floor(maxLogRecords))),
        settled: revision,
      }));
    } catch (cause) {
      if (this.isCurrent(session) && (dispatched || (current() && this.hasDemand(session)))) {
        const error = new LoadingError(
          () => {
            if (this.isCurrent(session) && session.registry.get(sessionLogSnapshot).error === error) {
              session.registry.update(sessionLogSnapshot, snapshot => ({ ...snapshot, error: null, revision: snapshot.revision + 1 }));
              void this.read(session);
            }
          },
          undefined,
          { cause: dispatched ? new SessionLogBatchUnconfirmed(cause) : cause },
        );

        session.registry.update(sessionLogSnapshot, snapshot => ({ ...snapshot, error }));
      }
    }
  }
}
