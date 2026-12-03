/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  concat,
  concatMap,
  debounceTime,
  defer,
  delayWhen,
  distinctUntilChanged,
  filter,
  firstValueFrom,
  from,
  ignoreElements,
  map,
  merge,
  Observable,
  type Observer,
  of,
  repeat,
  retry,
  share,
  shareReplay,
  Subject,
  switchMap,
  take,
  throwError,
  timeout,
  timer,
} from 'rxjs';

import { injectable } from '@cloudbeaver/core-di';
import { Executor, type IExecutor, type ISyncExecutor, SyncExecutor } from '@cloudbeaver/core-executor';
import {
  CbClientEventId as ClientEventId,
  EnvironmentService,
  CbServerEventId as ServerEventId,
  type WsTopicSubscribedEvent,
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

interface IConfirmedSessionTopic {
  events$: Observable<ISessionEvent>;
  waitUntilReady: () => Promise<void>;
}

const RETRY_INTERVALS = [1000, 5000, 30000, 60000]; // 1s, 5s, 30s, 1m
const MAX_RETRY_ATTEMPTS = 4;
const SUBSCRIPTION_TIMEOUT_MS = 15_000;

@injectable(() => [SessionExpireService, EnvironmentService])
export class SessionEventSource implements IServerEventEmitter<ISessionEvent, ISessionEvent, SessionEventId, SessionEventTopic> {
  readonly eventsSubject: Observable<ISessionEvent>;
  readonly onActivate: IExecutor;
  readonly onInit: ISyncExecutor;

  private readonly errorSubject: Subject<Error>;
  private readonly subject: TransportSubject<ISessionEvent>;
  private readonly transportEvents$: Observable<ISessionEvent>;
  private readonly oldEventsSubject: Subject<ISessionEvent>;
  private readonly emitSubject: Subject<ISessionEvent>;
  private readonly disconnectSubject = new BehaviorSubject(false);
  private nextTopicRequestId = 0;

  constructor(
    private readonly sessionExpireService: SessionExpireService,
    environmentService: EnvironmentService,
  ) {
    this.onActivate = new Executor();
    this.onInit = new SyncExecutor();
    this.oldEventsSubject = new Subject();
    this.errorSubject = new Subject();

    this.subject = new TransportSubject<ISessionEvent>(environmentService);

    const ready$ = defer(() => from(this.onActivate.execute())).pipe(shareReplay(1));

    this.emitSubject = new Subject();
    this.emitSubject
      .pipe(
        this.handleDisconnected(),
        concatMap(value => ready$.pipe(concatMap(() => from([value])))),
      )
      .subscribe(this.subject);

    this.subject.ready$.subscribe(() => {
      this.onInit.execute();
    });

    this.transportEvents$ = merge(this.oldEventsSubject, ready$.pipe(switchMap(() => this.subject))).pipe(this.handleErrors());
    this.eventsSubject = this.transportEvents$.pipe(filter(event => event.id !== ServerEventId.CbTopicSubscribed));

    this.errorSubject.pipe(debounceTime(1000)).subscribe(error => {
      console.error('Transport:', error);
    });

    this.errorHandler = this.errorHandler.bind(this);
  }

  confirmedTopic(topicId: SessionEventTopic.CbSessionTask): IConfirmedSessionTopic {
    const connected$ = combineLatest([this.subject.connected$, this.disconnectSubject]).pipe(
      map(([connected, disconnected]) => connected && !disconnected),
      distinctUntilChanged(),
    );

    const acknowledgments$ = this.transportEvents$.pipe(
      filter((event): event is WsTopicSubscribedEvent => event.id === ServerEventId.CbTopicSubscribed && event.topicId === topicId),
      map(event => event.requestId),
    );

    const ready$ = connected$.pipe(
      switchMap(connected => {
        if (!connected) {
          return of(false);
        }

        const subscription$ = new Observable<boolean>(observer => {
          const requestId = String(++this.nextTopicRequestId);
          // Install the listener before sending the subscribe request.
          const listener = acknowledgments$
            .pipe(
              filter(id => id === requestId),
              take(1),
            )
            .subscribe({ next: () => observer.next(true), error: error => observer.error(error) });

          this.emit({ id: ClientEventId.CbClientTopicSubscribe, topicId, requestId });

          return () => {
            listener.unsubscribe();
            this.emit({ id: ClientEventId.CbClientTopicUnsubscribe, topicId, requestId });
          };
        });

        return concat(of(false), subscription$);
      }),
      shareReplay({ bufferSize: 1, refCount: true }),
    );

    return {
      events$: merge(this.eventsSubject.pipe(filter(event => event.topicId === topicId)), ready$.pipe(ignoreElements())),
      waitUntilReady: async () => {
        await firstValueFrom(
          ready$.pipe(
            filter(ready => ready),
            timeout({
              first: SUBSCRIPTION_TIMEOUT_MS,
              with: () => throwError(() => new ServiceError('The server did not confirm the event subscription')),
            }),
          ),
        );
      },
    };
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
        this.emitSubject.next({ id: ClientEventId.CbClientTopicSubscribe, topicId } as ITopicSubEvent);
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
          this.emitSubject.next({ id: ClientEventId.CbClientTopicUnsubscribe, topicId } as ITopicSubEvent);
        } catch (err) {
          observer.error(err);
        }

        subscription.unsubscribe();
      };
    });
  }

  emit(event: ISessionEvent): this {
    this.emitSubject.next(event);
    return this;
  }

  connect(): void {
    this.disconnectSubject.next(false);
  }

  disconnect(): void {
    this.disconnectSubject.next(true);
  }

  private handleDisconnected() {
    return delayWhen<ISessionEvent>(() => {
      if (this.disconnectSubject.value) {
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
            if (this.sessionExpireService.expired || this.disconnectSubject.value) {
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
