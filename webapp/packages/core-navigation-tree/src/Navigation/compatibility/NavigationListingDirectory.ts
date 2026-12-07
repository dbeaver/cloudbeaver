/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';

import type { NavigationNodeRef } from '../domain/NavigationIdentity.js';
import type { NavigationState } from '../state/createNavigationState.js';
import { NavigationStateError } from '../state/errors/NavigationStateError.js';
import { ScopedNavigationBranch } from './ScopedNavigationBranch.js';

type Entry = { window: ScopedNavigationBranch; owners: Set<symbol>; unsubscribe: () => void };
type Pending = { controller: AbortController; owners: Set<symbol>; opened: Promise<boolean> };

export class NavigationListingDirectory {
  private readonly entries = new Map<string, Entry>();
  private readonly pending = new Map<string, Pending>();
  private readonly listeners = new Set<(path: string) => void>();
  private readonly pathListeners = new Map<string, Set<() => void>>();
  private revision = 0;
  private closed = false;

  constructor(private readonly state: NavigationState) {}

  get(path: string): ScopedNavigationBranch | undefined {
    return this.entries.get(path)?.window;
  }

  paths(): IterableIterator<string> {
    return this.entries.keys();
  }

  isOpening(path: string): boolean {
    return this.pending.has(path);
  }

  subscribePath(path: string, listener: () => void): () => void {
    if (this.closed) {
      return () => {};
    }

    const listeners = this.pathListeners.get(path) ?? new Set<() => void>();
    listeners.add(listener);
    this.pathListeners.set(path, listeners);

    return () => {
      listeners.delete(listener);

      if (listeners.size === 0 && this.pathListeners.get(path) === listeners) {
        this.pathListeners.delete(path);
      }
    };
  }

  subscribe(listener: (path: string) => void): () => void {
    if (!this.closed) {
      this.listeners.add(listener);
    }

    return () => this.listeners.delete(listener);
  }

  readonly getRevision = (): number => this.revision;

  async open(input: {
    session: EffectSession;
    target: NavigationNodeRef | string;
    limit: number;
    withDetails: boolean;
    owner: symbol;
    retry: boolean;
    isCurrent: () => boolean;
    beforeAdopt: () => Promise<void>;
    publish: (branch: ScopedNavigationBranch | undefined, adopted: boolean) => void;
  }): Promise<boolean> {
    const { session, target, limit, withDetails, owner, retry, isCurrent, beforeAdopt, publish } = input;
    const path = typeof target === 'string' ? target : target.uri;
    const superseded = () => new NavigationStateError({ reason: 'Superseded', nodePath: path });

    if (this.closed || !isCurrent()) {
      throw superseded();
    }

    const previous = this.entries.get(path);
    const existing = previous?.window;

    if (previous && existing?.active && existing.limit === limit && existing.withDetails === withDetails) {
      previous.owners.add(owner);
      await (retry ? existing.retry() : existing.ready());

      if (!isCurrent() || !existing.active || !previous.owners.has(owner)) {
        throw superseded();
      }

      return true;
    }

    const pending = this.pending.get(path);

    if (pending) {
      pending.owners.add(owner);
      const opened = await pending.opened;

      if (!isCurrent() || !pending.owners.has(owner)) {
        throw superseded();
      }

      return opened;
    }

    const owners = new Set(existing?.active ? previous?.owners : []);
    owners.add(owner);
    this.release(path, false);
    const controller = new AbortController();
    const current = () => !this.closed && session.active && !controller.signal.aborted && owners.size > 0;
    const opened = (async () => {
      const window = await ScopedNavigationBranch.open(session, this.state, target, limit, withDetails, current, controller.signal);

      try {
        await beforeAdopt();
        await window.ready(controller.signal);

        if (!current() || !window.active) {
          throw superseded();
        }

        const onChange = () => {
          if (this.entries.get(path)?.window !== window) {
            return;
          }

          if (!window.active) {
            this.release(path, false);
            publish(undefined, false);
            return;
          }

          publish(window, false);
          this.changed(path);
        };
        const unsubscribe = window.subscribe(onChange);
        this.entries.set(path, { window, owners, unsubscribe });
        publish(window, true);
        this.changed(path);

        return true;
      } catch (error) {
        if (this.entries.get(path)?.window === window) {
          this.release(path, false);
        }

        await window.close();
        throw error;
      }
    })();
    this.pending.set(path, { controller, owners, opened });
    this.changed(path);

    try {
      const didOpen = await opened;

      if (!current() || !isCurrent() || !owners.has(owner)) {
        throw superseded();
      }

      return didOpen;
    } catch (error) {
      if (!current()) {
        throw superseded();
      }

      throw error;
    } finally {
      if (this.pending.get(path)?.controller === controller) {
        this.pending.delete(path);
        this.changed(path);
      }
    }
  }

  release(path?: string, includeDescendants = true, keep?: (path: string) => boolean, owner?: symbol): void {
    const matches = (uri: string) => !keep?.(uri) && (path === undefined || uri === path || (includeDescendants && uri.startsWith(`${path}/`)));
    const releaseOwner = (owners: Set<symbol>) => {
      if (owner === undefined) {
        owners.clear();
      } else {
        owners.delete(owner);
      }

      return owners.size === 0;
    };

    for (const [uri, { controller, owners }] of this.pending) {
      if (matches(uri) && releaseOwner(owners)) {
        controller.abort();
        this.pending.delete(uri);
        this.changed(uri);
      }
    }

    for (const [uri, { window, unsubscribe, owners }] of this.entries) {
      if (matches(uri) && releaseOwner(owners)) {
        this.entries.delete(uri);
        unsubscribe();
        void window.close();
        this.changed(uri);
      }
    }
  }

  close(): void {
    this.closed = true;
    this.release();
    this.listeners.clear();
    this.pathListeners.clear();
  }

  private changed(path: string): void {
    this.revision++;

    for (const listener of [...this.listeners]) {
      listener(path);
    }

    for (const listener of [...(this.pathListeners.get(path) ?? [])]) {
      listener();
    }
  }
}
