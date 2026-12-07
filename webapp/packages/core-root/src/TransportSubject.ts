/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { catchError, EMPTY, Observable, shareReplay, Subject, Subscriber, Subscription, take, throwError } from 'rxjs';
import { webSocket } from 'rxjs/webSocket';

import type { EnvironmentService } from '@cloudbeaver/core-sdk';
import { GlobalConstants } from '@cloudbeaver/core-utils';

import { longPolling } from './longPolling.js';

type PendingEvent<T> = { readonly value: T; readonly admitted?: () => boolean; readonly onDispatch?: () => void };

export class TransportSubject<T> extends Subject<T> {
  readonly ready$: Observable<void>;
  readonly continuity$: Observable<boolean>;

  private ws: ReturnType<typeof webSocket<T>>;
  private poll: ReturnType<typeof longPolling<T>>;

  private ready: Subject<void>;
  private readonly continuity = new Subject<boolean>();
  private interrupted = false;
  private active: Subject<T>;
  private output: Subject<T>;

  private sub: Subscription | null;
  private readonly pending: PendingEvent<T>[] = [];
  private socket?: WebSocket;
  private draining = false;

  constructor(environmentService: EnvironmentService) {
    super();

    this.output = new Subject();
    this.ready = new Subject();

    this.ready$ = this.ready.pipe(take(1), shareReplay(1));
    this.continuity$ = this.continuity.asObservable();

    this.sub = null;

    this.ws = webSocket<T>({
      url: environmentService.wsEndpoint,
      openObserver: {
        next: event => {
          if (this.active === this.ws && !this.closed) {
            const socket = event.target as WebSocket;
            this.socket = socket;
            this.draining = true;
            queueMicrotask(() => this.flushSocket(socket));
            this.updateContinuity(false);
            this.ready.next();
          }
        },
      },
      closeObserver: {
        next: event => {
          if (this.active === this.ws) {
            this.resetSocket();
            this.updateContinuity(true);
          }

          console.warn(`Websocket closed (${event.code}): ${event.reason}`);
        },
      },
    });

    this.poll = longPolling<T>({
      url: GlobalConstants.absoluteServiceHTTPUrl('events'),
      startObserver: { next: () => this.ready.next() },
      responseObserver: { next: () => this.updateContinuity(false) },
    });

    this.active = window.WebSocket ? this.ws : this.poll;
  }

  get isInterrupted(): boolean {
    return this.interrupted;
  }

  override next(value: T, admitted?: () => boolean, onDispatch?: () => void): void {
    if (this.closed || !this.admits(admitted) || this.closed) {
      return;
    }

    const event = { value, admitted, onDispatch };

    if (this.active === this.ws) {
      const socket = this.socket;

      if (this.draining || socket?.readyState !== WebSocket.OPEN) {
        this.pending.push(event);
      } else {
        this.sendSocket(event, socket);
      }
    } else {
      this.active.next(value);
      this.notifyDispatch(onDispatch);
    }
  }

  private flushSocket(socket: WebSocket): void {
    if (this.closed || this.socket !== socket || this.active !== this.ws) {
      return;
    }

    try {
      for (const event of this.pending) {
        if (this.closed || this.socket !== socket || socket.readyState !== WebSocket.OPEN) {
          break;
        }

        if (this.admits(event.admitted) && this.socket === socket && socket.readyState === WebSocket.OPEN) {
          this.sendSocket(event, socket);
        }
      }
    } finally {
      if (this.socket === socket) {
        this.pending.length = 0;
        this.draining = false;
      }
    }
  }

  private sendSocket(event: PendingEvent<T>, socket: WebSocket): void {
    this.ws.next(event.value);

    if (this.socket === socket && socket.readyState === WebSocket.OPEN) {
      this.notifyDispatch(event.onDispatch);
    }
  }

  private admits(admitted?: () => boolean): boolean {
    try {
      return admitted?.() !== false;
    } catch (error) {
      console.error(error);

      return false;
    }
  }

  private notifyDispatch(onDispatch?: () => void): void {
    try {
      onDispatch?.();
    } catch (error) {
      console.error(error);
    }
  }

  private resetSocket(): void {
    this.socket = undefined;
    this.pending.length = 0;
    this.draining = false;
  }

  protected _subscribe(subscriber: Subscriber<T>): Subscription {
    if (this.output.closed || this.output.isStopped) {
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

    const source = this.active;
    const subscription = new Subscription();
    this.sub = subscription;
    const stream = source
      .pipe(
        catchError(err => {
          this.updateContinuity(true);

          if (this.active === this.ws) {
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
          if (this.sub === subscription) {
            subscription.unsubscribe();
            this.output.error(err);
          }
        },
        complete: () => {
          if (this.sub !== subscription) {
            return;
          }

          this.updateContinuity(true);

          if (this.active === this.ws) {
            console.warn('WebSocket closed, switching to polling');
            this.switchToPolling();

            return;
          }

          subscription.unsubscribe();
          this.output.complete();
        },
      });

    subscription.add(stream);
  }

  private switchToPolling(): void {
    this.resetSocket();
    this.active = this.poll;
    this.connect();
  }

  private updateContinuity(interrupted: boolean): void {
    if (!this.closed && this.interrupted !== interrupted) {
      this.interrupted = interrupted;
      this.continuity.next(!interrupted);
    }
  }

  override unsubscribe(): void {
    this.resetSocket();

    if (this.sub) {
      this.sub.unsubscribe();
      this.sub = null;
    }

    this.ready.complete();
    this.continuity.complete();
    this.output.complete();
    super.unsubscribe();
  }
}
