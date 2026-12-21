/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import {
  cachedConnection,
  captureConnectionAdmission,
  captureInventoryContinuity,
  readConnectionEvidence,
  subscribeConnectionClear,
  subscribeConnectionRemovals,
  type IConnectionInfoParams,
} from '@cloudbeaver/core-connections';
import type { ILoadableState } from '@cloudbeaver/core-utils';
import { injectable } from '@cloudbeaver/core-di';
import { isResourceAlias, ResourceKeyUtils, type ResourceKey } from '@cloudbeaver/core-resource';
import { FEATURE_AI_ID, ServerConfigResource, SessionExpireService } from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { type AiDatabaseScope, type AiDataSourceSettingsInput, type ConnectionInfoAiSettingsFragment } from '@cloudbeaver/core-sdk';
import { type getUserConnectionAiScope } from '@cloudbeaver/core-sdk/effect';
import { Effect } from 'effect';
import { Atom } from 'effect/reactivity';

import { AiMetadataQuery } from './aiMetadataQuery.js';
import { captureAiTransport, UnconfirmedAiWrite } from './connectionAiTransport.js';

export type ConnectionInfoAiSettings = ConnectionInfoAiSettingsFragment;
type ConnectionInfoAiScope = getUserConnectionAiScope.Result['scope'];
type Entry = {
  key: IConnectionInfoParams;
  settings: AiMetadataQuery<ConnectionInfoAiSettings>;
  scope: AiMetadataQuery<ConnectionInfoAiScope>;
  writing: boolean;
};

type AiSettingsAccess = {
  readonly session: EffectSession;
  readonly connected: () => boolean;
  readonly current: () => boolean;
  readonly settings: Entry['settings'];
  readonly scope: Entry['scope'];
  readonly loadSettings: (force?: boolean) => ReturnType<Entry['settings']['load']>;
  readonly loadScope: (force?: boolean) => ReturnType<Entry['scope']['load']>;
  readonly save: (input: AiDataSourceSettingsInput, canDispatch: () => boolean) => Promise<ConnectionInfoAiSettings>;
};

/** Loader-compatible facade (also used by EE); payloads live only in the session registry. */
@injectable(() => [EffectCompatibilityBootstrap, ServerConfigResource, SessionExpireService])
export class ConnectionInfoAiResource {
  private readonly entries = Atom.family((session: EffectSession) =>
    Atom.make(get => {
      const entries = new Map<string, Entry>();
      const remove = (includes: (key: IConnectionInfoParams) => boolean) => {
        for (const [id, entry] of entries) {
          if (includes(entry.key)) {
            entries.delete(id);
            entry.settings.invalidate();
            entry.scope.invalidate();
          }
        }
      };

      const clear = () => remove(() => true);
      const detachRemoval = subscribeConnectionRemovals(session, remove);
      const detachClear = subscribeConnectionClear(session, clear);
      get.addFinalizer(() => {
        detachRemoval();
        detachClear();
        entries.clear();
      });

      return entries;
    }).pipe(Atom.keepAlive),
  );
  private retired = false;

  constructor(
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly serverConfigResource: ServerConfigResource,
    private readonly sessionExpireService: SessionExpireService,
  ) {}

  [Symbol.dispose](): void {
    this.retired = true;
  }

  get(key: IConnectionInfoParams): ConnectionInfoAiSettings | undefined {
    return this.capture(key)?.settings.current?.value;
  }

  isLoaded(key?: ResourceKey<IConnectionInfoParams>): boolean {
    return !!key && ResourceKeyUtils.every(key, target => !isResourceAlias(target) && this.get(target) !== undefined);
  }

  isOutdated(key?: ResourceKey<IConnectionInfoParams>): boolean {
    return !this.isLoaded(key);
  }

  settingsLoader(readKey: () => IConnectionInfoParams): ILoadableState {
    const read = () => this.capture(readKey());
    return {
      get exception() {
        return read()?.settings.snapshot.error ?? null;
      },
      isLoading: () => read()?.settings.snapshot.pending === true,
      isLoaded: () => read()?.settings.current !== undefined,
      isOutdated: () => read()?.settings.current === undefined,
      isError() {
        return !!this.exception;
      },
      load: async () => {
        await this.require(readKey()).loadSettings();
      },
      reload: async () => {
        await this.require(readKey()).loadSettings(true);
      },
    };
  }

  require(key: IConnectionInfoParams): AiSettingsAccess {
    const binding = this.capture(key);

    if (!binding) {
      throw new Error('There is no active connection AI settings session');
    }

    return binding;
  }

  capture({ projectId, connectionId }: IConnectionInfoParams): AiSettingsAccess | undefined {
    const session = this.effects.applicationIfInitialized?.current;

    if (this.retired || !session?.active) {
      return;
    }

    const key = { projectId, connectionId };
    const access = captureConnectionAdmission(session, key);
    const entry = this.entry(session, key);
    const request = captureAiTransport(
      session,
      () =>
        !this.retired &&
        access.current() &&
        session.registry.get(this.entries(session)).get(this.keyId(key)) === entry &&
        !this.sessionExpireService.expired &&
        this.serverConfigResource.isFeatureEnabled(FEATURE_AI_ID),
    );

    const connected = () => access.current() && cachedConnection(session, key)?.connected === true;

    const readEvidence = (force: boolean) =>
      Effect.gen(function* connectionEvidence() {
        if (!request.current() || entry.writing) {
          return yield* Effect.fail(new Error('The connection AI settings read is no longer admitted'));
        }

        const fence = yield* Effect.try(() => captureInventoryContinuity(session));
        const evidence = yield* readConnectionEvidence(session, key, force);
        const current = () => request.current() && fence.current() && evidence.isCurrent();

        if (!current()) {
          return yield* Effect.fail(new Error('The connection AI settings read was superseded'));
        }

        return { current, fence };
      });

    const loadSettings = (force = false) =>
      entry.settings.load(
        Effect.gen(function* connectionSettings() {
          const { current, fence } = yield* readEvidence(force);
          const { settings } = yield* Effect.raceFirst(
            request.read(
              api => api.getUserConnectionAiSettings({ dataSourceId: key }),
              () => current() && !entry.writing,
            ),
            fence.interrupted,
          );

          return { value: compatibleSettings(settings), isCurrent: current };
        }),
        force,
        request.current,
      );

    const loadScope = (force = false) =>
      entry.scope.load(
        Effect.gen(function* connectionScope() {
          const { current, fence } = yield* readEvidence(force);
          const isCurrent = () => current() && connected();
          const { scope } = yield* Effect.raceFirst(
            request.read(
              api => api.getUserConnectionAiScope({ dataSourceId: key }),
              () => isCurrent() && !entry.writing,
            ),
            fence.interrupted,
          );

          return { value: scope, isCurrent };
        }),
        force,
        () => request.current() && connected(),
      );

    return {
      session,
      connected,
      current: request.current,
      settings: entry.settings,
      scope: entry.scope,
      loadSettings,
      loadScope,
      save: async (input: AiDataSourceSettingsInput, canDispatch: () => boolean) => {
        const previous = entry.settings.current;

        if (entry.writing || !previous || entry.settings.snapshot.pending) {
          throw new Error('The connection AI settings change has no current edit evidence');
        }

        const current = () => request.current() && previous.isCurrent() && entry.settings.current === previous;
        const settings = { ...input, customObjectIds: Array.isArray(input.customObjectIds) ? [...input.customObjectIds] : input.customObjectIds };
        entry.writing = true;

        try {
          const result = await request.write(
            api => api.saveUserConnectionAiSettings({ dataSourceId: key, settings }),
            () => current() && canDispatch() && cachedConnection(session, key)?.canEdit === true && (settings.customObjectIds == null || connected()),
          );

          const value = compatibleSettings(result.settings);

          if (current()) {
            Atom.batch(() => {
              if (settings.scope != null || settings.customObjectIds != null) {
                entry.scope.invalidate();
              }

              entry.settings.accept({ value, isCurrent: previous.isCurrent });
            });
          }

          return value;
        } catch (cause) {
          if (cause instanceof UnconfirmedAiWrite && request.current()) {
            Atom.batch(() => {
              entry.scope.invalidate();
              entry.settings.invalidate();
            });
          }

          throw cause;
        } finally {
          entry.writing = false;
        }
      },
    };
  }

  private entry(session: EffectSession, key: IConnectionInfoParams): Entry {
    const entries = session.registry.get(this.entries(session));
    const id = this.keyId(key);
    let entry = entries.get(id);

    if (!entry) {
      entry = {
        key,
        settings: new AiMetadataQuery(session, 'Connection AI settings'),
        scope: new AiMetadataQuery(session, 'Connection AI custom scope'),
        writing: false,
      };

      entries.set(id, entry);
    }

    return entry;
  }

  private keyId({ projectId, connectionId }: IConnectionInfoParams): string {
    return JSON.stringify([projectId, connectionId]);
  }
}

function compatibleSettings(settings: { readonly metaTransferConfirmed: boolean; readonly scope: string | null }): ConnectionInfoAiSettings {
  return { metaTransferConfirmed: settings.metaTransferConfirmed, scope: (settings.scope as AiDatabaseScope | null) ?? undefined };
}
