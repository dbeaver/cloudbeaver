/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { NavTreeResource } from '@cloudbeaver/core-navigation-tree';
import { isResourceAlias, type ResourceKey, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { metadataGetNodeExtendedDDL } from '@cloudbeaver/core-sdk/effect/navigation';
import { Effect } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';
import { AsyncResult, Atom } from 'effect/reactivity';

const api = GraphQLClient.make(GraphQLGroup.make(metadataGetNodeExtendedDDL));
const empty = Atom.make(AsyncResult.success<string | null>(null));

@injectable(() => [NavTreeResource])
export class ExtendedDDLQueries {
  private readonly bySession = new WeakMap<EffectSession, (nodeId: string) => ReturnType<ExtendedDDLQueries['createQuery']>>();

  constructor(private readonly navTreeResource: NavTreeResource) {}

  query(session: EffectSession | null, nodeId: string): ReturnType<ExtendedDDLQueries['createQuery']> {
    if (!session) {
      return empty;
    }

    let byNode = this.bySession.get(session);

    if (!byNode) {
      byNode = Atom.family((path: string) => this.createQuery(session, path));
      this.bySession.set(session, byNode);
    }

    return byNode(nodeId);
  }

  private createQuery(session: EffectSession, nodeId: string) {
    const deleted = Atom.make(false);
    const read = Effect.gen(function* readExtendedDDL() {
      const transport = yield* Atom.get(sessionGraphQLTransport);

      if (!transport) {
        return yield* Effect.fail(new Error('The DDL session has no GraphQL transport'));
      }

      const client = yield* api.pipe(Effect.provide(transport.protocolLayer));
      const result = yield* client.metadataGetNodeExtendedDDL({ nodeId });

      return result.metadataGetNodeExtendedDDL;
    });
    const refreshTarget = Atom.make(get => (get(deleted) ? Effect.succeed(null) : session.run(read)));

    return Atom.readable(
      get => {
        if (!session.active || get.registry !== session.registry) {
          return AsyncResult.success(null);
        }

        const invalidate = (key: ResourceKey<string>) => {
          if (session.active && !get.registry.get(deleted) && (isResourceAlias(key) || ResourceKeyUtils.some(key, path => path === nodeId))) {
            get.refresh(refreshTarget);
          }
        };

        const remove = (key: ResourceKey<string>) => {
          if (session.active && !isResourceAlias(key) && ResourceKeyUtils.some(key, path => path === nodeId)) {
            get.set(deleted, true);
          }
        };

        get.addFinalizer(() => {
          this.navTreeResource.onDataOutdated.removeHandler(invalidate);
          this.navTreeResource.onNodesDeleted.removeHandler(remove);
        });

        this.navTreeResource.onDataOutdated.addHandler(invalidate);
        this.navTreeResource.onNodesDeleted.addHandler(remove);

        return get(deleted) ? AsyncResult.success(null) : get(refreshTarget);
      },
      refresh => refresh(refreshTarget),
    );
  }
}
