/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { BehaviorSubject, catchError, EMPTY, Observable, shareReplay, Subject, Subscriber, Subscription, take, throwError } from 'rxjs';
import { webSocket } from 'rxjs/webSocket';

import type { EnvironmentService } from '@cloudbeaver/core-sdk';
import { GlobalConstants, uuid } from '@cloudbeaver/core-utils';

import { longPolling } from './longPolling.js';

export class TransportSubject<T> extends Subject<T> {
  readonly ready$: Observable<void>;
  readonly connected$: Observable<boolean>;

  private ws: ReturnType<typeof webSocket<T>>;
  private poll: ReturnType<typeof longPolling<T>>;

  private ready: Subject<void>;
  private readonly connected = new BehaviorSubject(false);
  private active: Subject<T>;
  private output: Subject<T>;

  private sub: Subscription | null;

  constructor(environmentService: EnvironmentService) {
    super();

    this.output = new Subject();
    this.ready = new Subject();

    this.ready$ = this.ready.pipe(take(1), shareReplay(1));
    this.connected$ = this.connected.asObservable();

    this.sub = null;

    this.ws = webSocket<T>({
      url: environmentService.wsEndpoint,
      openObserver: { next: () => this.ready.next() },
      closeObserver: {
        next: event => {
          console.warn(`Websocket closed (${event.code}): ${event.reason}`);
        },
      },
    });

    const pollUrl = new URL(GlobalConstants.absoluteServiceHTTPUrl('events'), window.location.href);
    pollUrl.searchParams.set('eventChannelId', uuid());
    this.poll = longPolling<T>({
      url: pollUrl.href,
      startObserver: { next: () => this.ready.next() },
    });

    this.active = window.WebSocket ? this.ws : this.poll;
  }

  override next(value: T): void {
    this.active.next(value);
  }

  protected _subscribe(subscriber: Subscriber<T>): Subscription {
    if (this.output.isStopped) {
      this.output = new Subject();
    }

    const subscription = this.output.subscribe(subscriber);

    if ((!this.sub || this.sub.closed) && !this.closed) {
      this.connect();
    }

    return subscription;
  }

  private connect() {
    if (this.sub) {
      this.sub.unsubscribe();
    }

    const transport = this.active;
    const subscription = transport
      .pipe(
        catchError(err => {
          if (transport === this.ws) {
            console.warn('WebSocket failed, switching to polling');

            this.switchToPolling();

            return EMPTY;
          }

          return throwError(() => err);
        }),
      )
      .subscribe({
        next: value => this.output.next(value),
        error: err => {
          this.connected.next(false);
          this.output.error(err);
        },
        complete: () => {
          if (transport === this.ws) {
            console.warn('WebSocket closed, switching to polling');
            this.switchToPolling();

            return;
          }

          this.connected.next(false);
          this.output.complete();
        },
      });

    if (transport === this.active) {
      this.sub = subscription;

      if (!subscription.closed) {
        this.connected.next(true);
      }
    }
  }

  private switchToPolling(): void {
    this.connected.next(false);
    this.active = this.poll;
    this.connect();
  }

  override unsubscribe(): void {
    if (this.sub) {
      this.sub.unsubscribe();
      this.sub = null;
    }

    this.ready.complete();
    this.connected.next(false);
    this.connected.complete();
    this.output.complete();
    super.unsubscribe();
  }
}
