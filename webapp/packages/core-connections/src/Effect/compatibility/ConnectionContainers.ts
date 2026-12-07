/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AppAuthService } from '@cloudbeaver/core-authentication';
import { injectable } from '@cloudbeaver/core-di';
import { NavTreeResource } from '@cloudbeaver/core-navigation-tree';
import { isResourceAlias, type ResourceKey, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { type ILoadableState, LoadingError } from '@cloudbeaver/core-utils';
import { Cause, Effect } from 'effect';
import { Atom } from 'effect/reactivity';
import { createAtom } from 'mobx';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import type { ICatalogData, IObjectContainerParams, IStructContainers, ObjectContainer } from '../../ConnectionContainer.js';
import { ConnectionInfoResource, createConnectionParam, isConnectionInfoParamEqual } from '../../ConnectionInfoResource.js';
import { type IConnectionMetadataEntry, type IConnectionMetadataQuery, makeConnectionMetadataQuery } from '../state/makeConnectionMetadataQuery.js';
import { readStructContainers } from './readStructContainers.js';

type Containers = IStructContainers | undefined;
type Entry = IConnectionMetadataEntry<Containers>;

@injectable(() => [EffectCompatibilityBootstrap, NavTreeResource, ConnectionInfoResource, AppAuthService])
export class ConnectionContainers {
  private readonly sessions = new WeakMap<EffectSession, ReturnType<ConnectionContainers['createSession']>>();
  private readonly observations = new WeakMap<Entry, ReturnType<typeof createAtom>>();

  constructor(
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly navTreeResource: NavTreeResource,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly appAuthService: AppAuthService,
  ) {}

  forConnection(session: EffectSession, key: IObjectContainerParams): Entry {
    let state = this.sessions.get(session);

    if (!state) {
      state = this.createSession(session);
      this.sessions.set(session, state);
    }

    return state.entry(key);
  }

  get(key: IObjectContainerParams): Containers {
    const session = this.current;
    const result = session && this.read(session, key);

    return result?._tag === 'Success' && this.connectionInfoResource.get(createConnectionParam(key.projectId, key.connectionId))?.connected
      ? result.value
      : undefined;
  }

  getSchema(key: IConnectionInfoParams, schemaId: string): ObjectContainer | undefined {
    return this.get(key)?.schemaList.find(schema => schema.name === schemaId);
  }

  getCatalogData(key: IConnectionInfoParams, catalogId: string): ICatalogData | undefined {
    return this.get({ ...key, catalogId })?.catalogList.find(item => item.catalog.name === catalogId);
  }

  isLoading(key: IObjectContainerParams | null): boolean {
    const session = this.current;

    return !!(session && key && this.read(session, key).waiting);
  }

  async load(key: IObjectContainerParams): Promise<Containers> {
    const session = this.current;

    if (!session) {
      return undefined;
    }

    const entry = this.forConnection(session, key);
    const value = await entry.load(session.registry.get(entry.snapshot)._tag === 'Failure');

    return session.active && value ? structuredClone(value) : undefined;
  }

  loader(getKey: () => IObjectContainerParams | null): ILoadableState {
    const session = this.current;
    const read = () => {
      const key = getKey();
      return session?.active && key ? this.read(session, key) : undefined;
    };

    const load = async (force: boolean) => {
      const key = getKey();

      if (session?.active && key) {
        await this.forConnection(session, key).load(force);
      }
    };

    return {
      isLoaded: () => read()?._tag === 'Success' || getKey() === null || !session?.active,
      isLoading: () => read()?.waiting === true,
      isError: () => read()?._tag === 'Failure',
      get exception() {
        const result = read();

        return result?._tag === 'Failure'
          ? new LoadingError(() => void load(true).catch(() => {}), undefined, { cause: Cause.squash(result.cause) })
          : null;
      },
      load: () => load(false),
      reload: () => load(true),
    };
  }

  private get current(): EffectSession | undefined {
    const session = this.effects.applicationIfInitialized?.current;

    return session?.active ? session : undefined;
  }

  private read(session: EffectSession, key: IObjectContainerParams) {
    const entry = this.forConnection(session, key);
    let observer = this.observations.get(entry);

    if (!observer) {
      let release: (() => void) | undefined;
      const observation = createAtom(
        'ConnectionContainers',
        () => {
          if (session.active) {
            release = session.registry.subscribe(entry.snapshot, () => observation.reportChanged());
          }
        },
        () => {
          release?.();
          release = undefined;
        },
      );

      observer = observation;
      this.observations.set(entry, observer);
    }

    observer.reportObserved();

    return session.registry.get(entry.snapshot);
  }

  private createSession(session: EffectSession) {
    const entries = new Map<string, { key: IObjectContainerParams; entry: Entry; connected: boolean | undefined }>();
    const byCatalog = new Map<string | undefined, IConnectionMetadataQuery<Containers>>();
    const watch = Atom.make(get => {
      const invalidateNodes = (nodes: ResourceKey<string>) => {
        if (!session.active) {
          return;
        }

        for (const { key, entry } of entries.values()) {
          const result = session.registry.get(entry.snapshot);
          const value = result._tag === 'Success' ? result.value : undefined;
          const matched =
            isResourceAlias(nodes) ||
            ResourceKeyUtils.some(nodes, uri => {
              const connection = this.connectionInfoResource.getConnectionForNode(uri);
              const nodePath = this.connectionInfoResource.get(key)?.nodePath;

              return (
                (connection && isConnectionInfoParamEqual(key, createConnectionParam(connection))) ||
                (nodePath !== undefined && (nodePath === uri || this.navTreeResource.getNodeParents(uri).includes(nodePath))) ||
                value?.parentNode?.uri === uri ||
                value?.catalogList.some(item => item.catalog.uri === uri || item.schemaList.some(schema => schema.uri === uri)) ||
                value?.schemaList.some(schema => schema.uri === uri) ||
                false
              );
            });

          if (matched) {
            entry.invalidate();
          }
        }
      };

      const invalidateConnection = (key: IConnectionInfoParams) => {
        for (const item of entries.values()) {
          if (isConnectionInfoParamEqual(item.key, key)) {
            item.connected = false;
            item.entry.invalidate();
          }
        }
      };

      const updateConnection = (event: ResourceKey<IConnectionInfoParams>) => {
        if (!session.active) {
          return;
        }

        for (const item of entries.values()) {
          if (isResourceAlias(event) || ResourceKeyUtils.some(event, key => isConnectionInfoParamEqual(item.key, key))) {
            const connected = this.connectionInfoResource.get(item.key)?.connected;
            const result = session.registry.get(item.entry.snapshot);
            const recovered = connected && (item.connected === false || (item.connected === undefined && result._tag === 'Failure'));
            item.connected = connected;

            if (recovered) {
              item.entry.invalidate();
            }
          }
        }
      };

      const clear = () => {
        for (const item of entries.values()) {
          item.connected = undefined;
        }
      };

      this.navTreeResource.onDataOutdated.addHandler(invalidateNodes);
      this.navTreeResource.onNodesDeleted.addHandler(invalidateNodes);
      this.connectionInfoResource.onConnectionClose.addHandler(invalidateConnection);
      this.connectionInfoResource.onItemUpdate.addHandler(updateConnection);
      this.connectionInfoResource.onClear.addHandler(clear);
      get.addFinalizer(() => {
        this.navTreeResource.onDataOutdated.removeHandler(invalidateNodes);
        this.navTreeResource.onNodesDeleted.removeHandler(invalidateNodes);
        this.connectionInfoResource.onConnectionClose.removeHandler(invalidateConnection);
        this.connectionInfoResource.onItemUpdate.removeHandler(updateConnection);
        this.connectionInfoResource.onClear.removeHandler(clear);
      });
    }).pipe(Atom.keepAlive);

    return {
      entry: ({ projectId, connectionId, catalogId: requestedCatalog }: IObjectContainerParams) => {
        const catalogId = requestedCatalog || undefined;
        const id = JSON.stringify([projectId, connectionId, catalogId]);
        let item = entries.get(id);

        if (!item) {
          let catalog = byCatalog.get(catalogId);

          if (!catalog) {
            catalog = makeConnectionMetadataQuery<Containers, unknown>(undefined, (transport, key, enter) =>
              Effect.suspend(() => {
                const admitted = () => this.appAuthService.authenticated && this.connectionInfoResource.get(key)?.connected === true;

                if (!admitted()) {
                  return Effect.succeed(undefined);
                }

                const admitRequest = () => {
                  enter();

                  if (!admitted()) {
                    throw new Error('The structure containers connection is no longer admitted');
                  }
                };

                return readStructContainers(transport, { ...key, catalogId }, admitRequest).pipe(Effect.tap(() => Effect.try(admitRequest)));
              }),
            );

            byCatalog.set(catalogId, catalog);
          }

          const key = { projectId, connectionId, catalogId };
          item = { key, entry: catalog.entry(session, this.connectionInfoResource, key), connected: this.connectionInfoResource.get(key)?.connected };
          entries.set(id, item);
        }

        session.registry.get(watch);

        return item.entry;
      },
    };
  }
}
