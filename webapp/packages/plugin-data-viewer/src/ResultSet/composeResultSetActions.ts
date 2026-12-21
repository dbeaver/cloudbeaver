/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ConnectionInfoResource } from '@cloudbeaver/core-connections';
import { ProductConnections } from '@cloudbeaver/core-connections/module';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { ProductTransport } from '@cloudbeaver/core-sdk/module';
import { productUI } from '@cloudbeaver/core-ui/module';
import { Context, Effect, Layer } from 'effect';
import { createService, type ApplicationServices, type IServiceProvider } from '@cloudbeaver/core-di';
import { QuotasService } from '@cloudbeaver/core-root';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { GraphQLService } from '@cloudbeaver/core-sdk';

import { DocumentDataAction } from '../DatabaseDataModel/Actions/Document/DocumentDataAction.js';
import { DocumentEditAction } from '../DatabaseDataModel/Actions/Document/DocumentEditAction.js';
import { DatabaseMetadataAction } from '../DatabaseDataModel/Actions/General/DatabaseMetadataAction.js';
import { DatabaseRefreshAction } from '../DatabaseDataModel/Actions/General/DatabaseRefreshAction.js';
import { GridEditAction } from '../DatabaseDataModel/Actions/Grid/GridEditAction.js';
import { GridHistoryAction } from '../DatabaseDataModel/Actions/Grid/GridHistoryAction.js';
import { GridViewAction } from '../DatabaseDataModel/Actions/Grid/GridViewAction.js';
import { DatabaseDataConstraintAction } from '../DatabaseDataModel/Actions/DatabaseDataConstraintAction.js';
import { IDatabaseDataCacheAction } from '../DatabaseDataModel/Actions/IDatabaseDataCacheAction.js';
import { IDatabaseDataEditAction } from '../DatabaseDataModel/Actions/IDatabaseDataEditAction.js';
import { IDatabaseDataFormatAction } from '../DatabaseDataModel/Actions/IDatabaseDataFormatAction.js';
import { IDatabaseDataMetadataAction } from '../DatabaseDataModel/Actions/IDatabaseDataMetadataAction.js';
import { IDatabaseDataResultAction } from '../DatabaseDataModel/Actions/IDatabaseDataResultAction.js';
import { IDatabaseDataViewAction } from '../DatabaseDataModel/Actions/IDatabaseDataViewAction.js';
import { ResultSetCacheAction } from '../DatabaseDataModel/Actions/ResultSet/ResultSetCacheAction.js';
import { ResultSetDataAction } from '../DatabaseDataModel/Actions/ResultSet/ResultSetDataAction.js';
import { ResultSetDataContentAction } from '../DatabaseDataModel/Actions/ResultSet/ResultSetDataContentAction.js';
import { ResultSetEditAction } from '../DatabaseDataModel/Actions/ResultSet/ResultSetEditAction.js';
import { ResultSetFormatAction } from '../DatabaseDataModel/Actions/ResultSet/ResultSetFormatAction.js';
import { ResultSetReferencesAction } from '../DatabaseDataModel/Actions/ResultSet/ResultSetReferencesAction.js';
import { ResultSetSelectAction } from '../DatabaseDataModel/Actions/ResultSet/ResultSetSelectAction.js';
import { ResultSetViewAction } from '../DatabaseDataModel/Actions/ResultSet/ResultSetViewAction.js';
import { createDatabaseDataActions } from '../DatabaseDataModel/DatabaseDataActions.js';
import type { CreateDatabaseDataActions } from '../DatabaseDataModel/IDatabaseDataActions.js';
import type { IDatabaseDataResult } from '../DatabaseDataModel/IDatabaseDataResult.js';
import type { IDatabaseResultSet } from '../DatabaseDataModel/IDatabaseResultSet.js';
import { type IResultActionFactory, ResultActionFactory, resultActionFactory } from '../DatabaseDataModel/ResultActionFactory.js';
import type { ResultActionFactories } from '../DatabaseDataModel/ResultActionLifetime.js';
import { ResultPresentationState } from '../DatabaseDataModel/ResultPresentationState.js';

export interface IResultSetActionComposition {
  forOptions<TOptions, TResult extends IDatabaseDataResult = IDatabaseResultSet>(): CreateDatabaseDataActions<TOptions, TResult>;
}

export const ResultSetActionComposition = createService<IResultSetActionComposition>('ResultSetActionComposition');

export function resolveResultSetActionComposition(provider: IServiceProvider): IResultSetActionComposition {
  const [registration] = provider.getServices(ApplicationRegistration);
  const factories = registration ? composeResultSetActions(provider) : undefined;

  return {
    forOptions: <TOptions, TResult extends IDatabaseDataResult>() => createDatabaseDataActions<TOptions, TResult>(provider, factories),
  };
}

export function composeResultSetActions(provider: IServiceProvider): ResultActionFactories {
  return buildFactories(
    provider.getService(EffectCompatibilityBootstrap),
    provider.getService(GraphQLService),
    provider.getService(QuotasService),
    provider.getService(ConnectionInfoResource),
    provider.getServices(ResultActionFactory),
  );
}

class ApplicationResultActions extends Context.Service<ApplicationResultActions>()('cloudbeaver/ApplicationResultActions', {
  make: Effect.gen(function* acquireActions() {
    const { effects, quotas, tasks, taskEvents } = yield* ProductSession;
    const { graphql } = yield* ProductTransport;
    const { connectionResource, execution } = yield* ProductConnections;
    const factories = buildFactories(effects, graphql, quotas, connectionResource, []);
    const owners = new Set<() => void>();
    let active = true;

    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        active = false;

        for (const release of owners) {
          release();
        }

        factories.clear();
      }),
    );

    function forOptions<TOptions, TResult extends IDatabaseDataResult = IDatabaseResultSet>(): CreateDatabaseDataActions<TOptions, TResult> {
      const create = createDatabaseDataActions<TOptions, TResult>(undefined, factories);
      return source => {
        if (!active) {
          throw new Error('Result action composition has retired');
        }

        const owner = create(source);
        const release = () => {
          if (owners.delete(release)) {
            void owner.release();
          }
        };

        owners.add(release);

        return { ...owner, release };
      };
    }

    function contribute(...entries: IResultActionFactory<unknown>[]): void {
      if (!active) {
        throw new Error('Result action composition has retired');
      }

      for (const { key, create } of entries) {
        factories.set(key, create);
      }
    }

    return { forOptions, contribute, effects, graphql, tasks, taskEvents, execution };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireResultActions(services?: ApplicationServices): ApplicationResultActions['Service'] | undefined {
  const ui = productUI(services);

  if (!ui || !services) {
    return undefined;
  }

  const inputs = Context.make(ProductConnections, Context.getUnsafe(services, ProductConnections)).pipe(
    Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
    Context.add(ProductTransport, Context.getUnsafe(services, ProductTransport)),
  );

  return Context.get(ui.registration.acquire(ApplicationResultActions.layer, inputs), ApplicationResultActions);
}

function buildFactories(
  effects: EffectCompatibilityBootstrap,
  graphql: GraphQLService,
  quotas: QuotasService,
  connections: ConnectionInfoResource,
  extensions: readonly IResultActionFactory<unknown>[],
) {
  const factories = [
    resultActionFactory(IDatabaseDataMetadataAction, [], ({ source, result }) => new DatabaseMetadataAction(source, result)),
    resultActionFactory(ResultPresentationState, [], () => new ResultPresentationState()),
    resultActionFactory(DatabaseRefreshAction, [], ({ source, result }) => new DatabaseRefreshAction(source, result, effects)),
    resultActionFactory(DocumentDataAction, [], ({ source, result }) => new DocumentDataAction(source, result)),
    resultActionFactory(
      DocumentEditAction,
      [DocumentDataAction],
      ({ source, result, action }) => new DocumentEditAction(source, result, action(DocumentDataAction)),
    ),
    resultActionFactory(GridHistoryAction, [], ({ source, result }) => new GridHistoryAction(source, result)),
    resultActionFactory(
      GridEditAction,
      [IDatabaseDataResultAction, GridHistoryAction],
      ({ source, result, action }) => new GridEditAction(source, result, action(IDatabaseDataResultAction), action(GridHistoryAction)),
    ),
    resultActionFactory(
      GridViewAction,
      [IDatabaseDataResultAction, IDatabaseDataEditAction],
      ({ source, result, action }) => new GridViewAction(source, result, action(IDatabaseDataResultAction), action(IDatabaseDataEditAction)),
    ),
    resultActionFactory(ResultSetDataAction, [], ({ source, result }) => new ResultSetDataAction(source, result)),
    resultActionFactory(
      ResultSetEditAction,
      [ResultSetDataAction, GridHistoryAction],
      ({ source, result, action }) => new ResultSetEditAction(source, result, action(ResultSetDataAction), action(GridHistoryAction)),
    ),
    resultActionFactory(
      ResultSetViewAction,
      [ResultSetDataAction, ResultSetEditAction],
      ({ source, result, action }) => new ResultSetViewAction(source, result, action(ResultSetDataAction), action(ResultSetEditAction)),
    ),
    resultActionFactory(
      ResultSetSelectAction,
      [ResultSetDataAction, ResultSetViewAction, ResultSetEditAction],
      ({ source, result, action }) =>
        new ResultSetSelectAction(source, result, action(ResultSetDataAction), action(ResultSetViewAction), action(ResultSetEditAction)),
    ),
    resultActionFactory(
      ResultSetFormatAction,
      [IDatabaseDataViewAction, IDatabaseDataEditAction],
      ({ source, result, action }) => new ResultSetFormatAction(source, result, action(IDatabaseDataViewAction), action(IDatabaseDataEditAction)),
    ),
    resultActionFactory(
      ResultSetCacheAction,
      [ResultSetDataAction],
      ({ source, result, action }) => new ResultSetCacheAction(source, result, action(ResultSetDataAction)),
    ),
    resultActionFactory(DatabaseDataConstraintAction, [], ({ source, result }) => new DatabaseDataConstraintAction(source, result)),
    resultActionFactory(
      ResultSetDataContentAction,
      [IDatabaseDataResultAction, IDatabaseDataFormatAction, IDatabaseDataCacheAction],
      ({ source, result, action }) =>
        new ResultSetDataContentAction(
          source,
          result,
          action(IDatabaseDataResultAction),
          action(IDatabaseDataFormatAction),
          graphql,
          quotas,
          action(IDatabaseDataCacheAction),
        ),
    ),
    resultActionFactory(ResultSetReferencesAction, [], ({ source, result }) => new ResultSetReferencesAction(source, result, effects, connections)),
    ...extensions,
  ];

  return new Map(factories.map(({ key, create }) => [key, create]));
}
