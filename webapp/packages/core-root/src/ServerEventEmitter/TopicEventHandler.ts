/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type Connectable, connectable, filter, map, merge, Observable, Subject, Subscription } from 'rxjs';

import { type ISyncExecutor, SyncExecutor } from '@cloudbeaver/core-executor';
import type { IResource } from '@cloudbeaver/core-resource';
import { compose } from '@cloudbeaver/core-utils';

import type { IBaseServerEvent, IServerEventCallback, IServerEventEmitter, Unsubscribe } from './IServerEventEmitter.js';

interface ISubscribedResourceInfo {
  listeners: number;
  onUse: () => void;
  subscription?: Subscription;
}

export abstract class TopicEventHandler<
  TEvent extends IBaseServerEvent<TEventID, TTopic>,
  SourceEvent extends IBaseServerEvent<TEventID, TTopic>,
  TEventID extends string = string,
  TTopic extends string = string,
> implements IServerEventEmitter<TEvent, SourceEvent, TEventID, TTopic> {
  readonly onInit: ISyncExecutor;
  readonly eventsSubject: Connectable<TEvent>;

  private connection?: Subscription;
  private owners = 0;
  private readonly subscribedResources: Map<IResource<any, any, any, any, any>, ISubscribedResourceInfo>;
  private readonly serverSubject?: Observable<TEvent>;
  private readonly subject: Subject<TEvent>;
  constructor(
    readonly topic: string,
    private readonly emitter: IServerEventEmitter<SourceEvent>,
  ) {
    this.onInit = new SyncExecutor();
    this.subject = new Subject();
    this.subscribedResources = new Map();
    this.serverSubject = this.emitter.multiplex(topic, this.map);
    this.eventsSubject = connectable(merge(this.subject, this.serverSubject), {
      connector: () => new Subject(),
      resetOnDisconnect: false, // used because subscribers won't receive events after reconnect otherwise
    });

    this.emitter.onInit.next(this.onInit);
  }

  multiplex<T = TEvent>(topicId: TTopic, mapTo: (event: TEvent) => T = event => event as unknown as T): Observable<T> {
    return this.emitter.multiplex(topicId, compose(mapTo, this.map) as unknown as (event: SourceEvent) => T);
  }

  onEvent<T = TEvent>(
    id: TEventID,
    callback: IServerEventCallback<T>,
    mapTo: (event: TEvent) => T = event => event as unknown as T,
    resource?: IResource<any, any, any, any, any>,
  ): Unsubscribe {
    if (resource) {
      this.registerResource(resource);
    }

    const sub = this.eventsSubject
      .pipe(
        filter(e => e.id === id),
        map(mapTo),
      )
      .subscribe(callback);

    return () => {
      sub.unsubscribe();

      if (resource) {
        this.removeResource(resource);
      }
    };
  }

  on<T = TEvent>(
    callback: IServerEventCallback<T>,
    mapTo: (param: TEvent) => T = event => event as unknown as T,
    filterFn: (param: TEvent) => boolean = () => true,
    resource?: IResource<any, any, any, any, any>,
  ): Unsubscribe {
    if (resource) {
      this.registerResource(resource);
    }

    const sub = this.eventsSubject.pipe(filter(filterFn), map(mapTo)).subscribe(callback);

    return () => {
      sub.unsubscribe();

      if (resource) {
        this.removeResource(resource);
      }
    };
  }

  emit<T extends SourceEvent>(event: T): this {
    this.emitter.emit({ topicId: this.topic, ...event });
    return this;
  }

  /** Keep the topic open once a consumer connects. */
  holdSubscription(): Subscription {
    this.owners++;

    return new Subscription(() => {
      if (--this.owners === 0) {
        const connection = this.connection;
        this.connection = undefined;
        connection?.unsubscribe();
      }
    });
  }

  /** Start receiving topic events and keep the topic open until released. */
  acquireSubscription(): Subscription {
    if (!this.connection || this.connection.closed) {
      this.connection = this.eventsSubject.connect();
    }

    return this.holdSubscription();
  }

  private resourceUseHandler(resource: IResource<any, any, any, any, any>): void {
    const info = this.subscribedResources.get(resource);

    if (!info) {
      return;
    }

    if (resource.useTracker.isResourceInUse) {
      info.subscription ??= this.acquireSubscription();
    } else {
      info.subscription?.unsubscribe();
      info.subscription = undefined;
    }
  }

  private registerResource(resource: IResource<any, any, any, any, any>): void {
    let info = this.subscribedResources.get(resource);

    if (!info) {
      info = {
        listeners: 0,
        onUse: this.resourceUseHandler.bind(this, resource),
      };

      this.subscribedResources.set(resource, info);
      resource.useTracker.onUse.addHandler(info.onUse);
      // console.log('Register: ', resource.getName());
    }

    info.listeners++;
  }

  private removeResource(resource: IResource<any, any, any, any, any>): void {
    const info = this.subscribedResources.get(resource);

    if (info) {
      info.listeners--;

      if (info.listeners === 0) {
        info.subscription?.unsubscribe();
        resource.useTracker.onUse.removeHandler(info.onUse);
        this.subscribedResources.delete(resource);
        // console.log('Unregister: ', resource.getName());
      }
    }
  }

  protected abstract map(event: SourceEvent): TEvent;
}
