/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { ConnectionInfoResource, type IConnectionInfoParams } from '@cloudbeaver/core-connections';
import { injectable } from '@cloudbeaver/core-di';
import {
  type CachedMapResource,
  isResourceAlias,
  ResourceKeyUtils,
  type ResourceKey,
  type ResourceKeyFlat,
  type ResourceKeyList,
} from '@cloudbeaver/core-resource';
import { FEATURE_AI_ID, ServerConfigResource, SessionExpireService } from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { type AiDatabaseScope, type AiDataSourceSettingsInput, type ConnectionInfoAiSettingsFragment } from '@cloudbeaver/core-sdk';
import { type getUserConnectionAiScope, GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import { Effect } from 'effect';
import { Atom } from 'effect/reactivity';

import { AiMetadataQuery } from './aiMetadataQuery.js';
import { captureAiTransport, connectionAiClient, UnconfirmedAiWrite } from './connectionAiTransport.js';

export type ConnectionInfoAiSettings = ConnectionInfoAiSettingsFragment;
type CompatibilityLoader = CachedMapResource<IConnectionInfoParams, ConnectionInfoAiSettings>['load'];
type ConnectionInfoAiScope = getUserConnectionAiScope.Result['scope'];
type Entry = {
  settings: AiMetadataQuery<ConnectionInfoAiSettings>;
  scope: AiMetadataQuery<ConnectionInfoAiScope>;
  writing: boolean;
};

/** Loader-compatible facade (also used by EE); payloads live only in the session registry. */
@injectable(() => [EffectCompatibilityBootstrap, ConnectionInfoResource, ServerConfigResource, SessionExpireService])
export class ConnectionInfoAiResource {
  private readonly sessions = new WeakMap<EffectSession, Map<string, Entry>>();

  constructor(
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly connections: ConnectionInfoResource,
    private readonly configuration: ServerConfigResource,
    private readonly expiration: SessionExpireService,
  ) {
    connections.onItemDelete.addHandler(keys => {
      const session = effects.applicationIfInitialized?.current;
      const entries = session && this.sessions.get(session);

      if (!entries) {
        return;
      }

      ResourceKeyUtils.forEach(keys, key => {
        const id = this.keyId(key);
        const entry = entries.get(id);
        entries.delete(id);
        entry?.settings.invalidate();
        entry?.scope.invalidate();
      });
    });

    connections.onClear.addHandler(() => {
      const session = effects.applicationIfInitialized?.current;
      const entries = session && this.sessions.get(session);

      if (session && entries) {
        this.sessions.delete(session);

        for (const entry of entries.values()) {
          entry.settings.invalidate();
          entry.scope.invalidate();
        }
      }
    });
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

  isLoading(key?: ResourceKey<IConnectionInfoParams>): boolean {
    return !!key && ResourceKeyUtils.some(key, target => !isResourceAlias(target) && this.capture(target)?.settings.snapshot.pending === true);
  }

  getException(key: ResourceKeyFlat<IConnectionInfoParams>): Error | null;
  getException(key: ResourceKeyList<IConnectionInfoParams>): Error[] | null;
  getException(key: ResourceKey<IConnectionInfoParams>): Error | Error[] | null;
  getException(key: ResourceKey<IConnectionInfoParams>): Error | Error[] | null {
    const errors = ResourceKeyUtils.map(key, target => (!isResourceAlias(target) ? (this.capture(target)?.settings.snapshot.error ?? null) : null));
    return Array.isArray(errors) ? errors.filter((error): error is Error => error !== null) : errors;
  }

  readonly load = ((key?: ResourceKey<IConnectionInfoParams> | void) => this.read(key, false)) as CompatibilityLoader;
  readonly refresh = ((key?: ResourceKey<IConnectionInfoParams> | void) => this.read(key, true)) as CompatibilityLoader;

  private async read(key: ResourceKey<IConnectionInfoParams> | void, force: boolean): Promise<ConnectionInfoAiSettings | ConnectionInfoAiSettings[]> {
    if (!key) {
      throw new Error('An exact key is required to read connection AI settings');
    }

    const reads = ResourceKeyUtils.map(key, async target => {
      if (isResourceAlias(target)) {
        throw new Error('Resource aliases are not supported by connection AI settings');
      }

      return (await this.require(target).loadSettings(force)).value;
    });

    return Array.isArray(reads) ? Promise.all(reads) : reads;
  }

  require(key: IConnectionInfoParams) {
    const binding = this.capture(key);

    if (!binding) {
      throw new Error('There is no active connection AI settings session');
    }

    return binding;
  }

  capture({ projectId, connectionId }: IConnectionInfoParams) {
    const session = this.effects.applicationIfInitialized?.current;

    if (!session?.active) {
      return;
    }

    const key = { projectId, connectionId };
    const access = this.connections.captureConnectionAccessScope();
    const entry = this.entry(session, key);
    const request = captureAiTransport(
      session,
      () =>
        access.current() &&
        this.sessions.get(session)?.get(this.keyId(key)) === entry &&
        !this.expiration.expired &&
        this.configuration.isFeatureEnabled(FEATURE_AI_ID),
    );

    const connected = () => this.connections.isConnected(key);

    const assertReadable = () => {
      if (!request.current() || entry.writing) {
        throw new Error('The connection AI settings read is no longer admitted');
      }
    };

    const loadSettings = (force = false) =>
      entry.settings.load(
        async () => {
          assertReadable();
          const receipt = await this.connections.readConnectionMetadata(key, (transport, dataSourceId, enter) =>
            connectionAiClient.pipe(
              Effect.flatMap(api => api.getUserConnectionAiSettings({ dataSourceId })),
              Effect.provide(transport.protocolLayer),
              Effect.provideService(GraphQLRequestAdmission, {
                enter: () => {
                  enter();
                  assertReadable();
                },
              }),
            ),
          );

          return { value: compatibleSettings(receipt.value.settings), isCurrent: () => request.current() && receipt.isCurrent() };
        },
        force,
        request.current,
      );

    const loadScope = (force = false) =>
      entry.scope.load(
        async () => {
          assertReadable();
          const receipt = await this.connections.readConnectionMetadata(key, (transport, dataSourceId, enter) =>
            connectionAiClient.pipe(
              Effect.flatMap(api => api.getUserConnectionAiScope({ dataSourceId })),
              Effect.provide(transport.protocolLayer),
              Effect.provideService(GraphQLRequestAdmission, {
                enter: () => {
                  enter();
                  assertReadable();

                  if (!connected()) {
                    throw new Error('The connection is not open');
                  }
                },
              }),
            ),
          );

          return { value: receipt.value.scope, isCurrent: () => request.current() && receipt.isCurrent() && connected() };
        },
        force,
        () => request.current() && connected(),
      );

    return {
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
            () => current() && canDispatch() && this.connections.get(key)?.canEdit === true && (settings.customObjectIds == null || connected()),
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
    let entries = this.sessions.get(session);

    if (!entries) {
      entries = new Map();
      this.sessions.set(session, entries);
    }

    const id = this.keyId(key);
    let entry = entries.get(id);

    if (!entry) {
      entry = {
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
