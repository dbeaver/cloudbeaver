/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type Connectable, concatMap, connectable, defer, EMPTY, filter, map, merge, Observable, of, Subject } from 'rxjs';

import { type ISyncExecutor, SyncExecutor } from '@cloudbeaver/core-executor';
import type { IResource } from '@cloudbeaver/core-resource';
import { compose } from '@cloudbeaver/core-utils';

import type { IBaseServerEvent, IServerEventCallback, IServerEventEmitter, Unsubscribe } from './IServerEventEmitter.js';

interface ISubscribedResourceInfo {
  listeners: number;
  disposeSubscription: Unsubscribe;
}

export abstract class TopicEventHandler<
  TEvent extends IBaseServerEvent<TEventID, TTopic>,
  SourceEvent extends IBaseServerEvent<TEventID, TTopic>,
  TEventID extends string = string,
  TTopic extends string = string,
> implements IServerEventEmitter<TEvent, SourceEvent, TEventID, TTopic> {
  readonly onInit: ISyncExecutor;
  readonly eventsSubject: Connectable<TEvent>;

  private disposeSubscription: Unsubscribe | null;
  private retainedDemand = 0;
  private readonly activeResources: Array<IResource<any, any, any, any, any>>;
  private readonly subscribedResources: Map<IResource<any, any, any, any, any>, ISubscribedResourceInfo>;
  private readonly serverSubject?: Observable<TEvent>;
  private readonly subject: Subject<TEvent>;
  constructor(
    readonly topic: string,
    private readonly emitter: IServerEventEmitter<SourceEvent>,
    ordered = false,
  ) {
    this.onInit = new SyncExecutor();
    this.subject = new Subject();
    this.activeResources = [];
    this.subscribedResources = new Map();
    this.disposeSubscription = null;
    this.serverSubject = this.emitter.multiplex(topic, this.map);
    const events = merge(this.subject, this.serverSubject);
    const deliveries = ordered
      ? events.pipe(
          map(event => ({ event, admit: this.prepareDelivery(event) })),
          concatMap(({ event, admit }) => defer(() => (admit() ? of(event) : EMPTY))),
        )
      : events;

    this.eventsSubject = connectable(deliveries, {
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

  acquireDemand(): Unsubscribe {
    this.retainedDemand++;

    try {
      this.reconcileDemand();
    } catch (error) {
      this.retainedDemand--;
      throw error;
    }

    let released = false;

    return () => {
      if (released) {
        return;
      }

      released = true;
      this.retainedDemand--;
      this.reconcileDemand();
    };
  }

  private resourceUseHandler(resource: IResource<any, any, any, any, any>) {
    const index = this.activeResources.indexOf(resource);

    if (index !== -1) {
      if (!resource.useTracker.isResourceInUse) {
        this.removeActiveResource(resource);
      }
    } else {
      if (resource.useTracker.isResourceInUse) {
        this.activeResources.push(resource);

        this.reconcileDemand();
      }
    }
  }

  private removeActiveResource(resource: IResource<any, any, any, any, any>) {
    const index = this.activeResources.indexOf(resource);

    if (index !== -1) {
      this.activeResources.splice(index, 1);
      this.reconcileDemand();
    }
  }

  private reconcileDemand(): void {
    if (this.retainedDemand > 0 || this.activeResources.length > 0) {
      if (!this.disposeSubscription) {
        const sub = this.eventsSubject.connect();
        this.disposeSubscription = () => sub.unsubscribe();
      }
    } else {
      const dispose = this.disposeSubscription;
      this.disposeSubscription = null;
      dispose?.();
    }
  }

  private registerResource(resource: IResource<any, any, any, any, any>): void {
    let info = this.subscribedResources.get(resource);

    if (!info) {
      info = {
        listeners: 0,
        disposeSubscription: this.resourceUseHandler.bind(this, resource),
      };

      this.subscribedResources.set(resource, info);
      resource.useTracker.onUse.addHandler(info.disposeSubscription);
      // console.log('Register: ', resource.getName());
    }

    info.listeners++;
  }

  private removeResource(resource: IResource<any, any, any, any, any>): void {
    const info = this.subscribedResources.get(resource);

    if (info) {
      info.listeners--;

      if (info.listeners === 0) {
        this.removeActiveResource(resource);
        resource.useTracker.onUse.removeHandler(info.disposeSubscription);
        this.subscribedResources.delete(resource);
        // console.log('Unregister: ', resource.getName());
      }
    }
  }

  protected prepareDelivery(_event: TEvent): () => boolean {
    return () => true;
  }

  protected abstract map(event: SourceEvent): TEvent;
}
