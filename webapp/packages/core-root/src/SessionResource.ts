/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { SyncExecutor } from '@cloudbeaver/core-executor';
import type { SessionStateFragment } from '@cloudbeaver/core-sdk';
import type { SessionState as NativeSessionState } from '@cloudbeaver/core-sdk/effect/authentication';

import { ServerSessionBootstrap } from './Effect/compatibility/ServerSessionBootstrap.js';
import { toLegacySessionState } from './Effect/compatibility/toLegacySessionState.js';
import { ServerConfigResource } from './ServerConfigResource.js';
import { ServerEventId, SessionEventSource } from './SessionEventSource.js';
import { type ISessionStateEvent, SessionInfoEventHandler } from './SessionInfoEventHandler.js';

export type SessionState = SessionStateFragment;

export interface ISessionAction {
  action: string;
  [key: string]: any;
}

@injectable(() => [ServerSessionBootstrap, SessionInfoEventHandler, ServerConfigResource])
export class SessionResource {
  readonly onDataUpdate = new SyncExecutor();
  readonly onDataOutdated = new SyncExecutor();
  private readonly rows = new WeakMap<NativeSessionState, SessionState>();

  constructor(
    private readonly session: ServerSessionBootstrap,
    private readonly sessionInfoEventHandler: SessionInfoEventHandler,
    private readonly serverConfigResource: ServerConfigResource,
  ) {}

  attachEvents(sessionEventSource: SessionEventSource): () => void {
    const activate = () => this.load();
    const invalidate = () => this.markOutdated();
    const releaseState = this.sessionInfoEventHandler.onEvent(ServerEventId.CbSessionState, event => this.handleSessionStateEvent(event));
    sessionEventSource.onActivate.addHandler(activate);
    this.serverConfigResource.onDataOutdated.addHandler(invalidate);

    return () => {
      this.serverConfigResource.onDataOutdated.removeHandler(invalidate);
      sessionEventSource.onActivate.removeHandler(activate);
      releaseState();
    };
  }

  get data(): SessionState | null {
    const snapshot = this.session.snapshot;

    return snapshot && this.display(snapshot);
  }

  private display(snapshot: NativeSessionState): SessionState {
    let row = this.rows.get(snapshot);

    if (!row) {
      row = toLegacySessionState(snapshot);
      this.rows.set(snapshot, row);
    }

    return row;
  }

  processAction(): ISessionAction | null {
    return this.session.processAction();
  }

  private handleSessionStateEvent(event: ISessionStateEvent): void {
    const update = this.session.captureEvent(event);
    void update.run().catch(error => {
      if (update.isCurrent()) {
        console.error(error);
      }
    });
  }

  async changeLanguage(locale: string): Promise<void> {
    const change = this.session.captureLanguage(locale);
    await this.serverConfigResource.load();
    await change.run();
  }

  async load(): Promise<SessionState> {
    const read = this.session.captureRead();

    if (this.session.isOutdated()) {
      await this.serverConfigResource.load();
    }

    return this.display(await read.run());
  }

  pingSession(isRetained?: () => boolean): void {
    this.captureValidityCheck(isRetained).ping();
  }

  captureValidityCheck(isRetained: () => boolean = () => true): { isCurrent(): boolean; read(): Promise<{ valid: boolean }>; ping(): void } {
    const operation = this.session.captureValidityRead();

    return {
      isCurrent: operation.isCurrent,
      read: operation.run,
      ping: () => this.sessionInfoEventHandler.pingSession(() => isRetained() && operation.isCurrent() && this.session.snapshot?.valid === true),
    };
  }

  markOutdated(): void {
    this.session.invalidate();
  }

  acceptInvalidation(): void {
    this.notify(this.onDataOutdated);
  }

  acceptSnapshot(): void {
    this.notify(this.onDataUpdate);
  }

  private notify(executor: SyncExecutor): void {
    try {
      executor.execute();
    } catch (error) {
      console.error(error);
    }
  }
}
