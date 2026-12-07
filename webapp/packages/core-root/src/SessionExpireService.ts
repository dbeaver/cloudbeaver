/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { Executor, type IExecutor } from '@cloudbeaver/core-executor';
import { EServerErrorCode, GQLError, GraphQLService, SessionError } from '@cloudbeaver/core-sdk';
import { errorOf } from '@cloudbeaver/core-utils';
import { makeObservable, observable, untracked } from 'mobx';

export const SESSION_EXPIRE_MIN_TIME = 5 * 1000 * 60;

@injectable(() => [GraphQLService])
export class SessionExpireService extends Bootstrap {
  private isExpired = false;
  private readonly expiredListeners = new Set<() => void>();

  onSessionExpire: IExecutor;
  constructor(private readonly graphQLService: GraphQLService) {
    super();

    this.sessionExpired = this.sessionExpired.bind(this);

    this.onSessionExpire = new Executor();
    makeObservable<this, 'isExpired'>(this, {
      isExpired: observable,
    });
  }

  get expired(): boolean {
    return this.isExpired;
  }

  readonly getExpiredSnapshot = (): boolean => untracked(() => this.expired);

  readonly subscribeExpired = (listener: () => void): (() => void) => {
    const subscription = () => listener();
    this.expiredListeners.add(subscription);

    return () => this.expiredListeners.delete(subscription);
  };

  override register(): void {
    this.graphQLService.registerInterceptor(this.sessionExpiredInterceptor.bind(this));
  }

  retainInterceptor(isApplicationCurrent: () => boolean): () => void {
    let active = true;
    const isCurrent = () => active && isApplicationCurrent();
    const release = this.graphQLService.transport.retainInterceptor(request => this.sessionExpiredInterceptor(request, isCurrent));

    return () => {
      active = false;
      release();
    };
  }

  sessionExpired(): void {
    if (this.expired) {
      return;
    }

    const e = new SessionError('Session expired');
    this.graphQLService.blockRequests(e);
    this.isExpired = true;
    this.onSessionExpire.execute();

    for (const listener of [...this.expiredListeners]) {
      if (this.expiredListeners.has(listener)) {
        try {
          listener();
        } catch (error) {
          console.error(error);
        }
      }
    }

    window.location.reload();
  }

  private async sessionExpiredInterceptor(request: Promise<any>, isCurrent: () => boolean = () => true): Promise<any> {
    try {
      return await request;
    } catch (exception: any) {
      const gqlError = errorOf(exception, GQLError);

      if (gqlError?.errorCode === EServerErrorCode.sessionExpired && isCurrent()) {
        this.sessionExpired();
      }

      throw exception;
    }
  }
}
