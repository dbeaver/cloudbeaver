/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import {
  catchError,
  concatMap,
  debounceTime,
  defer,
  delayWhen,
  filter,
  from,
  map,
  merge,
  Observable,
  type Observer,
  of,
  ReplaySubject,
  repeat,
  retry,
  share,
  shareReplay,
  Subject,
  type Subscription,
  switchMap,
  takeUntil,
  throwError,
  timer,
} from 'rxjs';

import { Disposable, injectable } from '@cloudbeaver/core-di';
import { Executor, type IExecutor, type ISyncExecutor, SyncExecutor } from '@cloudbeaver/core-executor';
import {
  CbClientEventId as ClientEventId,
  EnvironmentService,
  CbServerEventId as ServerEventId,
  ServiceError,
  CbEventTopic as SessionEventTopic,
} from '@cloudbeaver/core-sdk';

import { isNetworkFetchError, NetworkError } from './NetworkError.js';
import type { IBaseServerEvent, IServerEventCallback, IServerEventEmitter, Unsubscribe } from './ServerEventEmitter/IServerEventEmitter.js';
import { SessionExpireService } from './SessionExpireService.js';
import { TransportSubject } from './TransportSubject.js';

export { ServerEventId, SessionEventTopic, ClientEventId };

export type SessionEventId = ServerEventId | ClientEventId | string;

export interface ISessionEvent<T extends string = SessionEventTopic> extends IBaseServerEvent<SessionEventId, T> {
  id: SessionEventId;
  topicId?: T;
  [key: string]: any;
}

export interface ITopicSubEvent extends ISessionEvent {
  id: ClientEventId.CbClientTopicSubscribe | ClientEventId.CbClientTopicUnsubscribe;
  topicId: SessionEventTopic;
}

interface IOutgoingEvent {
  readonly event: ISessionEvent;
  readonly admitted?: () => boolean;
  readonly onDispatch?: () => void;
}

const RETRY_INTERVALS = [1000, 5000, 30000, 60000]; // 1s, 5s, 30s, 1m
const MAX_RETRY_ATTEMPTS = 4;

@injectable(() => [SessionExpireService, EnvironmentService])
export class SessionEventSource extends Disposable implements IServerEventEmitter<ISessionEvent, ISessionEvent, SessionEventId, SessionEventTopic> {
  readonly eventsSubject: Observable<ISessionEvent>;
  readonly onActivate: IExecutor;
  readonly onInit: ISyncExecutor;
  readonly onTransportContinuity = new SyncExecutor<boolean>();

  private readonly errorSubject: Subject<Error>;
  private readonly subject: TransportSubject<ISessionEvent>;
  private readonly oldEventsSubject: Subject<ISessionEvent>;
  private readonly emitSubject: Subject<IOutgoingEvent>;
  private readonly disconnectSubject: Subject<boolean>;
  private readonly startup = new ReplaySubject<void>(1);
  private readonly retired = new ReplaySubject<void>(1);
  private readonly outgoing: Subscription;
  private started = false;
  private disposed = false;
  private disconnected: boolean;

  constructor(
    private readonly sessionExpireService: SessionExpireService,
    environmentService: EnvironmentService,
  ) {
    super();
    this.onActivate = new Executor();
    this.onInit = new SyncExecutor();
    this.oldEventsSubject = new Subject();
    this.disconnectSubject = new Subject();
    this.errorSubject = new Subject();
    this.disconnected = false;

    this.subject = new TransportSubject<ISessionEvent>(environmentService);

    const ready$ = this.startup.pipe(
      switchMap(() => defer(() => from(this.onActivate.execute()))),
      takeUntil(this.retired),
      shareReplay(1),
    );

    this.emitSubject = new Subject();
    this.outgoing = this.emitSubject
      .pipe(
        this.handleDisconnected(),
        concatMap(value => ready$.pipe(concatMap(() => from([value])))),
      )
      .subscribe(({ event, admitted, onDispatch }) => this.subject.next(event, admitted, onDispatch));

    this.subject.ready$.pipe(takeUntil(this.retired)).subscribe(() => {
      this.onInit.execute();
    });

    this.subject.continuity$.pipe(takeUntil(this.retired)).subscribe(continuous => {
      this.onTransportContinuity.execute(continuous);
    });

    this.eventsSubject = merge(this.oldEventsSubject, ready$.pipe(switchMap(() => this.subject))).pipe(this.handleErrors(), takeUntil(this.retired));

    this.errorSubject.pipe(debounceTime(1000), takeUntil(this.retired)).subscribe(error => {
      console.error('Transport:', error);
    });

    this.errorHandler = this.errorHandler.bind(this);
  }

  get isTransportInterrupted(): boolean {
    return this.subject.isInterrupted;
  }

  start(): void {
    if (!this.disposed && !this.started) {
      this.started = true;
      this.startup.next();
      this.startup.complete();
    }
  }

  protected override dispose(): void {
    if (this.disposed) {
      return;
    }

    this.disposed = true;
    this.outgoing.unsubscribe();
    this.retired.next();
    this.retired.complete();
    this.startup.complete();
    this.subject.unsubscribe();
  }

  onEvent<T = ISessionEvent>(id: SessionEventId, callback: IServerEventCallback<T>, mapTo: (event: ISessionEvent) => T = e => e as T): Unsubscribe {
    const sub = this.eventsSubject
      .pipe(
        filter(event => event.id === id),
        map(mapTo),
      )
      .subscribe(callback);

    return () => {
      sub.unsubscribe();
    };
  }

  on<T = ISessionEvent>(
    callback: IServerEventCallback<T>,
    mapTo: (event: ISessionEvent) => T = e => e as T,
    filterFn: (event: ISessionEvent) => boolean = () => true,
  ): Unsubscribe {
    const sub = this.eventsSubject.pipe(filter(filterFn), map(mapTo)).subscribe(callback);

    return () => {
      sub.unsubscribe();
    };
  }

  multiplex<T = ISessionEvent>(topicId: SessionEventTopic, mapTo: (event: ISessionEvent) => T = e => e as T): Observable<T> {
    return new Observable((observer: Observer<T>) => {
      try {
        this.emitSubject.next({ event: { id: ClientEventId.CbClientTopicSubscribe, topicId } });
      } catch (err) {
        observer.error(err);
      }

      const subscription = this.eventsSubject.subscribe({
        next: x => {
          try {
            if (x.topicId === topicId) {
              observer.next(mapTo(x));
            }
          } catch (err) {
            observer.error(err);
          }
        },
        error: err => observer.error(err),
        complete: () => observer.complete(),
      });

      return () => {
        try {
          this.emitSubject.next({ event: { id: ClientEventId.CbClientTopicUnsubscribe, topicId } });
        } catch (err) {
          observer.error(err);
        }

        subscription.unsubscribe();
      };
    });
  }

  emit(event: ISessionEvent): this {
    this.emitSubject.next({ event });
    return this;
  }

  emitIfCurrent(event: ISessionEvent, admitted: () => boolean, onDispatch?: () => void): this {
    if (admitted()) {
      this.emitSubject.next({ event, admitted, onDispatch });
    }

    return this;
  }

  connect(): void {
    this.disconnected = false;
    this.disconnectSubject.next(this.disconnected);
  }

  disconnect(): void {
    this.disconnected = true;
    this.disconnectSubject.next(this.disconnected);
  }

  private handleDisconnected() {
    return delayWhen<IOutgoingEvent>(() => {
      if (this.disconnected) {
        return this.disconnectSubject.pipe(filter(disconnected => !disconnected));
      }

      return of(true);
    });
  }

  private handleErrors() {
    return (source: Observable<ISessionEvent>): Observable<ISessionEvent> =>
      source.pipe(
        share(),
        catchError(this.errorHandler.bind(this)),
        retry({
          count: MAX_RETRY_ATTEMPTS,
          delay: (error, retryCount) => {
            // Stop retrying if session expired or disconnected
            if (this.sessionExpireService.expired || this.disconnected) {
              return throwError(() => error);
            }

            const delayIndex = Math.min(retryCount - 1, RETRY_INTERVALS.length - 1);
            const delayTime = RETRY_INTERVALS[delayIndex]!;
            console.warn(`Transport retry attempt ${retryCount}/${MAX_RETRY_ATTEMPTS} in ${delayTime}ms`);

            return timer(delayTime);
          },
        }),
        repeat({
          delay: () => timer(RETRY_INTERVALS[0]!),
        }),
      );
  }

  private errorHandler(error: any): Observable<ISessionEvent> {
    if (isNetworkFetchError(error)) {
      const networkError = new NetworkError('Server is not available. Please check your network connection and try again.', { cause: error });
      this.errorSubject.next(networkError);

      return throwError(() => networkError);
    }

    this.errorSubject.next(new ServiceError('Transport error', { cause: error }));

    return throwError(() => error);
  }
}
