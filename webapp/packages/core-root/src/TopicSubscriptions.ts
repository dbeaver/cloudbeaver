/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

export class TopicSubscriptions<T extends string> {
  private readonly changes = new Map<T, { subscribed: boolean; ready: Promise<void> }>();

  constructor(private readonly send: (topic: T, subscribe: boolean) => Promise<void>) {}

  subscribe(topic: T): Promise<void> {
    return this.update(topic, true);
  }

  unsubscribe(topic: T): Promise<void> {
    return this.update(topic, false);
  }

  private update(topic: T, subscribed: boolean): Promise<void> {
    const previous = this.changes.get(topic);

    if (previous?.subscribed === subscribed) {
      return previous.ready;
    }

    // The server applies each POST independently. Only changes to the same topic must wait.
    const send = () => this.send(topic, subscribed);
    const ready = previous ? previous.ready.then(send, send) : send();
    this.changes.set(topic, { subscribed, ready });

    const clear = () => {
      if (this.changes.get(topic)?.ready === ready) {
        this.changes.delete(topic);
      }
    };

    void ready.then(subscribed ? undefined : clear, clear);

    return ready;
  }
}
