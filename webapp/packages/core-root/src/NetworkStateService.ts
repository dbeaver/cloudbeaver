/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { makeObservable, observable } from 'mobx';

import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { Executor, type IExecutor } from '@cloudbeaver/core-executor';
import { GraphQLService } from '@cloudbeaver/core-sdk';
import { errorOf } from '@cloudbeaver/core-utils';

import { isNetworkFetchError, NetworkError } from './NetworkError.js';

@injectable(() => [GraphQLService])
export class NetworkStateService extends Bootstrap {
  get state(): boolean {
    return this.networkState;
  }

  readonly networkStateExecutor: IExecutor<boolean>;
  private readonly stateListeners = new Set<() => void>();
  private networkState: boolean;
  private readonly online = () => this.setState(true);
  private readonly offline = () => this.setState(false);
  private releaseInterceptor?: () => void;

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
    if (this.releaseInterceptor) {
      return;
    }

    this.publishState(window.navigator.onLine);
    this.releaseInterceptor = this.graphQLService.transport.retainInterceptor(this.networkIssuesInterceptor.bind(this));
    window.addEventListener('online', this.online);
    window.addEventListener('offline', this.offline);
  }

  protected override dispose(): void {
    window.removeEventListener('online', this.online);
    window.removeEventListener('offline', this.offline);
    this.releaseInterceptor?.();
    this.releaseInterceptor = undefined;
    this.stateListeners.clear();
  }

  subscribeState(listener: () => void): () => void {
    const subscription = () => listener();
    this.stateListeners.add(subscription);

    return () => this.stateListeners.delete(subscription);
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

    this.publishState(state);
    this.networkStateExecutor.execute(this.networkState);
  }

  private publishState(state: boolean): void {
    if (this.networkState === state) {
      return;
    }

    this.networkState = state;

    for (const listener of [...this.stateListeners]) {
      if (this.stateListeners.has(listener)) {
        try {
          listener();
        } catch (error) {
          console.error(error);
        }
      }
    }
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
