/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { catchError, Observable, shareReplay, Subject, Subscriber, Subscription, take, throwError } from 'rxjs';

import type { EnvironmentService } from '@cloudbeaver/core-sdk';
import { GlobalConstants } from '@cloudbeaver/core-utils';

import { longPolling } from './longPolling.js';
import { webSocketWithTicket } from './webSocketWithTicket.js';

export class TransportSubject<T> extends Subject<T> {
  readonly ready$: Observable<void>;

  private ws: ReturnType<typeof webSocketWithTicket<T>>;
  private poll: ReturnType<typeof longPolling<T>>;

  private ready: Subject<void>;
  private active: Subject<T>;
  private output: Subject<T>;

  private sub: Subscription | null;

  constructor(environmentService: EnvironmentService) {
    super();

    this.output = new Subject();
    this.ready = new Subject();

    this.ready$ = this.ready.pipe(take(1), shareReplay(1));

    this.sub = null;

    this.ws = webSocketWithTicket<T>(
      {
        url: environmentService.wsEndpoint,
        openObserver: { next: () => this.ready.next() },
        closeObserver: {
          next: event => {
            console.warn(`Websocket closed (${event.code}): ${event.reason}`);
          },
        },
      },
      GlobalConstants.absoluteServiceHTTPUrl('event-ticket'),
    );

    this.poll = longPolling<T>({
      url: GlobalConstants.absoluteServiceHTTPUrl('events'),
      startObserver: { next: () => this.ready.next() },
    });

    this.active = window.WebSocket ? this.ws : this.poll;
  }

  override next(value: T): void {
    this.active.next(value);
  }

  async send(value: T): Promise<void> {
    if (this.active === this.poll) {
      await this.poll.send(value);
    } else {
      this.ws.next(value);
    }
  }

  protected _subscribe(subscriber: Subscriber<T>): Subscription {
    if (this.output.isStopped) {
      this.output = new Subject();
    }

    if ((!this.sub || this.sub.closed) && !this.closed) {
      this.connect();
    }

    const subscription = this.output.subscribe(subscriber);

    return subscription;
  }

  private connect() {
    if (this.sub) {
      this.sub.unsubscribe();
    }

    this.sub = this.active
      .pipe(
        catchError(err => {
          if (this.active === this.ws) {
            console.warn('WebSocket failed, switching to polling');

            this.active = this.poll;

            return this.poll;
          }

          return throwError(() => err);
        }),
      )
      .subscribe({
        next: value => this.output.next(value),
        error: err => this.output.error(err),
        complete: () => {
          if (this.active === this.ws) {
            console.warn('WebSocket closed, switching to polling');
            this.switchToPolling();

            return;
          }

          this.output.complete();
        },
      });
  }

  private switchToPolling(): void {
    this.active = this.poll;
    this.connect();
  }

  override unsubscribe(): void {
    if (this.sub) {
      this.sub.unsubscribe();
      this.sub = null;
    }

    this.ready.complete();
    this.output.complete();
    super.unsubscribe();
  }
}
