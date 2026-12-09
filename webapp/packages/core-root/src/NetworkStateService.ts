/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { makeObservable, observable } from 'mobx';

import { Bootstrap } from '@cloudbeaver/core-di';
import { Executor, type IExecutor } from '@cloudbeaver/core-executor';
import { type GraphQLService, GraphQLTransport } from '@cloudbeaver/core-sdk';
import { errorOf } from '@cloudbeaver/core-utils';

import { isNetworkFetchError, NetworkError } from './NetworkError.js';

export class NetworkStateService extends Bootstrap {
  get state(): boolean {
    return this.networkState;
  }

  readonly networkStateExecutor: IExecutor<boolean>;
  private networkState: boolean;
  private registered = false;
  private readonly onOnline = () => this.setState(true);
  private readonly onOffline = () => this.setState(false);
  private readonly interceptor = this.networkIssuesInterceptor.bind(this);

  constructor(private readonly graphQLService: GraphQLService) {
    super();

    this.networkState = true;
    this.networkStateExecutor = new Executor();
    this.networkStateExecutor.setInitialDataGetter(() => this.state);

    makeObservable<NetworkStateService, 'networkState'>(this, {
      networkState: observable,
    });
  }

  override register(): void {
    if (this.registered) {
      return;
    }

    this.networkState = window.navigator.onLine;
    window.addEventListener('online', this.onOnline);
    window.addEventListener('offline', this.onOffline);
    this.graphQLService.registerInterceptor(this.interceptor);
    this.registered = true;
  }

  override dispose(): void {
    if (!this.registered) {
      return;
    }

    window.removeEventListener('online', this.onOnline);
    window.removeEventListener('offline', this.onOffline);
    this.graphQLService.unregisterInterceptor(this.interceptor);
    this.registered = false;
  }

  private setState(state: boolean) {
    if (this.networkState === state) {
      return;
    }

    if (state) {
      if (errorOf(this.graphQLService.client.blockReason, NetworkError)) {
        this.graphQLService.enableRequests();
      }
    } else {
      this.graphQLService.blockRequests(new NetworkError('Network connection was lost'));
    }

    this.networkState = state;
    this.networkStateExecutor.execute(this.networkState);
  }

  private async networkIssuesInterceptor(request: Promise<any>): Promise<any> {
    try {
      return await request;
    } catch (exception: any) {
      if (isNetworkFetchError(exception)) {
        throw new NetworkError('Server is not available. Please check your network connection and try again.', { cause: exception });
      }

      throw exception;
    }
  }
}

export class NetworkState extends Context.Service<NetworkState, NetworkStateService>()('@cloudbeaver/core-root/NetworkState') {
  static readonly layer = Layer.effect(
    NetworkState,
    Effect.gen(function* makeNetworkState() {
      const graphQL = yield* GraphQLTransport;

      return yield* Effect.acquireRelease(
        Effect.sync(() => new NetworkStateService(graphQL)),
        network => Effect.sync(() => network.dispose()),
      );
    }),
  );
}
