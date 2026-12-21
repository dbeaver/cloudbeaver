/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { HashMap, Option } from 'effect';
import { Atom } from 'effect/reactivity';

export interface IConnectionReadStatus {
  readonly metadataRevision?: object;
  readonly invalidation?: object;
  readonly needsExactRead?: boolean;
  readonly awaitingConsent?: boolean;
  readonly loaded: boolean;
  readonly outdated: boolean;
  readonly loading: boolean;
  readonly connecting: boolean;
  readonly exception: Error | null;
  readonly includes: readonly string[];
  readonly outdatedIncludes: readonly string[];
}

const initial: IConnectionReadStatus = {
  loaded: false,
  outdated: true,
  loading: false,
  connecting: false,
  exception: null,
  includes: [],
  outdatedIncludes: [],
};

const empty = HashMap.empty<string, IConnectionReadStatus>();
const snapshot = Atom.make(empty).pipe(Atom.keepAlive);
export const connectionReadEpoch = Atom.make(0).pipe(Atom.keepAlive);

export const connectionReadStatusSnapshot = Atom.family((id: string) => Atom.make(get => Option.getOrUndefined(HashMap.get(get(snapshot), id))));
export const connectionMetadataRevision = Atom.family((id: string) => Atom.map(connectionReadStatusSnapshot(id), status => status?.metadataRevision));
export const connectionReadConsentPending = Atom.family((id: string) =>
  Atom.map(connectionReadStatusSnapshot(id), status => status?.awaitingConsent === true),
);

export class ConnectionReadStatuses {
  constructor(private readonly session: EffectSession) {}

  get(key: string): IConnectionReadStatus {
    return Option.getOrElse(HashMap.get(this.session.registry.get(snapshot), key), () => initial);
  }

  update(keys: readonly string[], change: (status: IConnectionReadStatus) => IConnectionReadStatus): void {
    const previous = this.session.registry.get(snapshot);
    let next = previous;

    for (const key of keys) {
      const status = Option.getOrElse(HashMap.get(next, key), () => initial);
      const updated = change(status);

      if (updated !== status) {
        next = HashMap.set(next, key, updated);
      }
    }

    if (next !== previous) {
      this.session.registry.set(snapshot, next);
    }
  }

  interruptReads(): void {
    this.update([...HashMap.keys(this.session.registry.get(snapshot))], status => ({
      ...status,
      invalidation: {},
      needsExactRead: true,
      outdated: true,
      exception: null,
      outdatedIncludes: status.includes,
    }));
  }

  remove(keys: readonly string[]): void {
    let next = this.session.registry.get(snapshot);

    for (const key of keys) {
      next = HashMap.remove(next, key);
    }

    this.session.registry.set(snapshot, next);
  }

  clear(): void {
    Atom.batch(() => {
      this.session.registry.set(snapshot, empty);
      this.session.registry.update(connectionReadEpoch, epoch => epoch + 1);
    });
  }
}
