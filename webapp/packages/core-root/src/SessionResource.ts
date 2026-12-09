/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { Localization, type LocalizationService } from '@cloudbeaver/core-localization';
import { CachedDataResource } from '@cloudbeaver/core-resource';
import { type GraphQLService, GraphQLTransport, type SessionStateFragment } from '@cloudbeaver/core-sdk';

import { type ServerConfigResource, ServerConfiguration } from './ServerConfigResource.js';
import { ServerEventId, type SessionEventSource, SessionEvents } from './SessionEventSource.js';
import { type ISessionStateEvent, SessionInfoEventHandler } from './SessionInfoEventHandler.js';

export type SessionState = SessionStateFragment;

export interface ISessionAction {
  action: string;
  [key: string]: any;
}

export class SessionResource extends CachedDataResource<SessionState | null> {
  static readonly acquire = Effect.gen(function* acquireSessionState() {
    const graphQL = yield* GraphQLTransport;
    const events = yield* SessionEvents;
    const config = yield* ServerConfiguration;
    const locale = yield* Localization;
    const handler = yield* Effect.acquireRelease(
      Effect.sync(() => new SessionInfoEventHandler(events)),
      handler => Effect.sync(() => events.onInit.removeNext(handler.onInit)),
    );

    return yield* Effect.acquireRelease(
      Effect.sync(() => new SessionResource(graphQL, events, handler, config, locale)),
      resource => Effect.sync(resource.unsubscribe),
    );
  });

  private action: ISessionAction | null;
  private readonly unsubscribe: () => void;

  constructor(
    private readonly graphQLService: GraphQLService,
    sessionEventSource: SessionEventSource,
    private readonly sessionInfoEventHandler: SessionInfoEventHandler,
    serverConfigResource: ServerConfigResource,
    private readonly localizationService: Pick<LocalizationService, 'currentLanguage'>,
  ) {
    super(() => null);

    this.action = null;
    const stopSync = this.sync(
      serverConfigResource,
      () => {},
      () => {},
    );

    const onActivate = () => this.load();
    sessionEventSource.onActivate.addHandler(onActivate);
    const unsubscribe = sessionInfoEventHandler.onEvent(ServerEventId.CbSessionState, this.handleSessionStateEvent.bind(this), undefined, this);
    this.unsubscribe = () => {
      unsubscribe();
      sessionEventSource.onActivate.removeHandler(onActivate);
      stopSync();
    };
  }

  processAction(): ISessionAction | null {
    try {
      return this.action;
    } finally {
      this.action = null;
    }
  }

  private handleSessionStateEvent(event: ISessionStateEvent) {
    this.performUpdate(undefined, [], async () => {
      if (!this.data) {
        return;
      }

      const sessionState: SessionState = {
        ...this.data,
        valid: event?.isValid ?? this.data.valid,
        remainingTime: event.remainingTime,
        actionParameters: event.actionParameters,
        cacheExpired: event?.isCacheExpired ?? this.data.cacheExpired,
        lastAccessTime: String(event.lastAccessTime),
        locale: event.locale,
      };

      this.setData(sessionState);
    });
  }

  async changeLanguage(locale: string): Promise<void> {
    await this.load();

    this.performUpdate(undefined, [], async () => {
      if (this.data?.locale === locale) {
        return;
      }

      await this.graphQLService.sdk.changeSessionLanguage({ locale });

      if (this.data) {
        this.data.locale = locale;
      }
    });

    this.markOutdated();
  }

  protected async loader(): Promise<SessionState> {
    const { session } = await this.graphQLService.sdk.openSession({ defaultLocale: this.localizationService.currentLanguage });

    return session;
  }

  pingSession(): void {
    if (!this.data?.valid) {
      return;
    }

    this.sessionInfoEventHandler.pingSession();
  }

  protected override setData(data: SessionState | null) {
    if (!this.action) {
      this.action = data?.actionParameters;
    }

    super.setData(data);
  }
}

export class SessionStateResource extends Context.Service<SessionStateResource, SessionResource>()('@cloudbeaver/core-root/SessionStateResource') {
  static readonly layer = Layer.effect(SessionStateResource, SessionResource.acquire);
}
