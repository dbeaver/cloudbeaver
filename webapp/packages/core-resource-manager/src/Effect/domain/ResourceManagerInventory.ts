/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { navigationNode, type NavigationBindings, type NavigationNodeRef } from '@cloudbeaver/core-navigation-tree';
import { DetailsError, type GetResourceListQueryVariables, type RmResource } from '@cloudbeaver/core-sdk';
import { getPathParent, getPathParents } from '@cloudbeaver/core-utils';
import { Effect } from 'effect';

import type { ResourceManager } from './ResourceManager.js';
import type { ResourceManagerPublication } from './ResourceManagerPublication.js';
import { resourceManagerNavigationUri } from './resourceManagerNavigationUri.js';
import { containsResourcePath, getRmResourceKey, getRmResourcePath } from './resourceManagerPaths.js';

export type ResourceManagerRead = { readonly kind: 'item' | 'children'; readonly path: string } | { readonly kind: 'root' };
export type ResourceManagerRoot = { readonly projects: readonly string[]; readonly current: () => boolean };
export type ResourceInfoIncludes = Omit<GetResourceListQueryVariables, 'projectId'>;
export type RmResourceInfo = RmResource;

type Entry = {
  readonly value: RmResourceInfo | undefined;
  readonly proof: ResourceManagerPublication;
  readonly fresh: boolean;
  readonly includeProperties: boolean;
};

type Listing = Omit<Entry, 'value' | 'includeProperties'> & {
  readonly members: readonly string[];
  readonly complete: boolean;
};

type Work = { readonly reads: readonly ResourceManagerRead[]; readonly origin: ResourceManagerPublication };
type Failure = { readonly error: Error; readonly current: () => boolean; readonly includeProperties: boolean };

function readId(read: ResourceManagerRead): string {
  return read.kind === 'root' ? 'root' : `${read.kind}:${read.path}`;
}

function affected(read: ResourceManagerRead, change: ResourceManagerRead): boolean {
  if (change.kind === 'root') {
    return true;
  }

  if (read.kind === 'root') {
    return change.kind === 'item' && !getPathParent(change.path);
  }

  return change.kind === 'item'
    ? containsResourcePath(change.path, read.path) || (read.kind === 'children' && getPathParent(change.path) === read.path)
    : (read.kind === 'children' && read.path === change.path) || getPathParent(read.path) === change.path;
}

export class ResourceManagerInventory {
  private readonly entries = new Map<string, Entry>();
  private readonly listings = new Map<string, Listing>();
  private readonly projects = new Map<string, string>();
  private rootListing: { readonly members: readonly string[]; readonly current: () => boolean; readonly fresh: boolean } | null = null;
  private readonly failures = new Map<string, Failure>();
  private readonly uses = new Map<string, Map<string, string | null>>();
  private connectEvents?: () => () => void;
  private disconnectEvents?: () => void;
  private readonly events = new Map<string, object>();
  private readonly heldDisplay = new Set<string>();
  private readonly reads = new Set<Work>();
  private readonly scheduled = new Map<Work, Promise<unknown>>();
  private readonly rootListeners = new Set<(paths: readonly string[]) => void>();
  private readonly projectInvalidations = new Set<(paths: readonly string[]) => void>();
  private readonly listeners = new Set<() => void>();
  private notificationQueued = false;
  private epoch = 0;
  private active = true;

  constructor(private readonly navigation: Pick<NavigationBindings, 'projectPartition'>) {}

  capture(): () => boolean {
    const epoch = this.epoch;

    return () => this.active && this.epoch === epoch;
  }

  subscribeProjectRoots(listener: (paths: readonly string[]) => void): () => void {
    this.rootListeners.add(listener);
    return () => this.rootListeners.delete(listener);
  }

  publishProjectRoots(paths: readonly string[]): void {
    for (const listener of this.rootListeners) {
      listener(paths);
    }
  }

  subscribeProjectInvalidations(listener: (paths: readonly string[]) => void): () => void {
    this.projectInvalidations.add(listener);
    return () => this.projectInvalidations.delete(listener);
  }

  invalidateProjects(paths: readonly string[]): void {
    if (!this.active || paths.length === 0) {
      return;
    }

    this.invalidate(paths.map(path => ({ kind: 'item', path })));

    for (const listener of this.projectInvalidations) {
      listener(paths);
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);

    return () => this.listeners.delete(listener);
  }

  notifyChange(): void {
    for (const paths of this.uses.values()) {
      for (const [path, incarnation] of paths) {
        if (incarnation === null) {
          paths.set(path, this.projectIncarnationFor(path));
        }
      }
    }

    if (this.notificationQueued) {
      return;
    }

    this.notificationQueued = true;
    queueMicrotask(() => {
      this.notificationQueued = false;

      for (const listener of this.listeners) {
        listener();
      }
    });
  }

  close(): void {
    this.active = false;
    this.connectEvents = undefined;
    this.stopEvents();
    this.uses.clear();
    this.clear();
    this.listeners.clear();
    this.rootListeners.clear();
    this.projectInvalidations.clear();
  }

  clear(): void {
    this.epoch++;

    for (const entry of [...this.entries.values(), ...this.listings.values()]) {
      entry.proof.release();
    }

    this.entries.clear();
    this.listings.clear();
    this.projects.clear();
    this.failures.clear();
    this.events.clear();
    this.heldDisplay.clear();
    this.rootListing = null;
    this.notifyChange();
  }

  root(): string[] {
    const members = this.rootListing?.members ?? [...this.projects.keys()];

    return members.filter(project => {
      const incarnation = this.projects.get(project);

      return incarnation !== undefined && this.isCurrentProject(project, incarnation);
    });
  }

  children(path: string): readonly string[] {
    const listing = this.listings.get(path);

    if (listing?.proof.isOwnerCurrent()) {
      return listing.members;
    }

    const members = new Set<string>();

    for (const [key, entry] of this.entries) {
      if (entry.proof.isOwnerCurrent()) {
        for (const candidate of [key, ...getPathParents(key)]) {
          if (getPathParent(candidate) === path) {
            members.add(candidate);
          }
        }
      }
    }

    return [...members];
  }

  get(path: string): RmResourceInfo | undefined {
    const entry = this.entries.get(path);

    return entry && (entry.proof.isCurrent() || (this.heldDisplay.has(path) && entry.proof.isOwnerCurrent())) ? entry.value : undefined;
  }

  isLoaded(read: ResourceManagerRead, includeProperties: boolean): boolean {
    if (read.kind === 'root') {
      return this.rootListing?.current() === true && this.rootListing.members.every(path => this.hasEntry(path, includeProperties));
    }

    if (read.kind === 'item') {
      return this.hasEntry(read.path, includeProperties);
    }

    const listing = this.listings.get(read.path);

    return (
      listing?.complete === true && listing.proof.isCurrent() && (!includeProperties || listing.members.every(member => this.hasEntry(member, true)))
    );
  }

  isFresh(read: ResourceManagerRead, includeProperties: boolean): boolean {
    if (!this.isLoaded(read, includeProperties)) {
      return false;
    }

    switch (read.kind) {
      case 'root':
        return this.rootListing?.fresh === true && this.rootListing.members.every(path => this.isFresh({ kind: 'item', path }, includeProperties));
      case 'item':
        return this.entries.get(read.path)?.fresh === true;
      case 'children':
        return this.listings.get(read.path)?.fresh === true;
    }
  }

  isLoading(read: ResourceManagerRead): boolean {
    return [...this.scheduled.keys()].some(work => work.origin.isOwnerCurrent() && work.reads.some(active => readId(active) === readId(read)));
  }

  error(read: ResourceManagerRead, includeProperties?: boolean): Error | null {
    const failure = this.failures.get(readId(read));

    return failure?.current() && (includeProperties !== false || !failure.includeProperties) ? failure.error : null;
  }

  bindEvents(connect: () => () => void): () => void {
    if (!this.active) {
      return () => {};
    }

    this.connectEvents = connect;
    this.startEvents();

    return () => {
      if (this.connectEvents === connect) {
        this.connectEvents = undefined;
        this.stopEvents();
      }
    };
  }

  private startEvents(): void {
    const connect = this.connectEvents;

    if (connect && this.uses.size && !this.disconnectEvents) {
      const release = connect();

      if (connect === this.connectEvents && this.uses.size && !this.disconnectEvents) {
        this.disconnectEvents = release;
      } else {
        release();
      }
    }
  }

  private stopEvents(): void {
    const release = this.disconnectEvents;
    this.disconnectEvents = undefined;
    release?.();
  }

  use(id: string, paths: readonly string[]): void {
    if (this.active) {
      this.uses.set(id, new Map(paths.filter(Boolean).map(path => [path, this.projectIncarnationFor(path)])));

      try {
        this.startEvents();
      } catch (error) {
        this.uses.delete(id);
        throw error;
      }

      this.notifyChange();
    }
  }

  free(id: string): void {
    if (this.uses.delete(id)) {
      if (!this.uses.size) {
        this.stopEvents();
      }

      this.notifyChange();
    }
  }

  hasUse(id: string): boolean {
    return this.uses.has(id);
  }

  isInUse(path?: string): boolean {
    if (path === undefined) {
      return this.uses.size > 0;
    }

    const incarnation = this.projectIncarnationFor(path);

    if (incarnation === null) {
      return false;
    }

    let used = false;

    for (const paths of this.uses.values()) {
      if (paths.get(path) === null) {
        paths.set(path, incarnation);
      }

      used ||= paths.get(path) === incarnation;
    }

    return used;
  }

  holdDeletedDisplay(path: string): void {
    for (const key of this.entries.keys()) {
      if (containsResourcePath(path, key) && this.get(key) !== undefined) {
        this.heldDisplay.add(key);
      }
    }
  }

  retireDisplay(path: string): void {
    for (const key of this.heldDisplay) {
      if (containsResourcePath(path, key)) {
        this.heldDisplay.delete(key);
      }
    }
  }

  captureEvent(path: string): { readonly current: () => boolean; readonly release: () => void } {
    const token = {};
    this.events.set(path, token);
    this.fence([{ kind: 'item', path }]);
    this.notifyChange();

    return {
      current: () => this.events.get(path) === token,
      release: () => {
        if (this.events.get(path) === token) {
          this.events.delete(path);
          this.notifyChange();
        }
      },
    };
  }

  invalidate(changes: readonly ResourceManagerRead[]): void {
    this.invalidateReads(changes);
    this.notifyChange();
  }

  private invalidateReads(changes: readonly ResourceManagerRead[]): void {
    this.fence(changes);

    for (const [path, entry] of this.entries) {
      if (changes.some(change => affected({ kind: 'item', path }, change))) {
        this.entries.set(path, { ...entry, fresh: false });
      }
    }

    for (const [path, listing] of this.listings) {
      if (changes.some(change => affected({ kind: 'children', path }, change))) {
        this.listings.set(path, { ...listing, fresh: false });
      }
    }

    for (const id of this.failures.keys()) {
      if (changes.some(change => affected(this.readFromId(id), change))) {
        this.failures.delete(id);
      }
    }

    if (this.rootListing && changes.some(change => affected({ kind: 'root' }, change))) {
      this.rootListing = { ...this.rootListing, fresh: false };
    }
  }

  remove(path: string): void {
    this.invalidateReads([{ kind: 'item', path }]);
    this.removeSubtree(path);
    this.notifyChange();
  }

  acknowledge(paths: readonly string[]): void {
    for (const pending of this.events.keys()) {
      if (paths.some(path => containsResourcePath(path, pending) || containsResourcePath(pending, path))) {
        this.events.delete(pending);
      }
    }

    this.invalidate(paths.map(path => ({ kind: 'item', path })));
  }

  async read(
    reads: readonly ResourceManagerRead[],
    root: ResourceManagerRoot | null,
    refresh: boolean,
    includeProperties: boolean,
    service: ResourceManager['Service'],
    origin: ResourceManagerPublication,
    signal: AbortSignal,
    admit: () => Promise<boolean>,
  ): Promise<string[] | null> {
    const work = { reads, origin };
    origin.beginRead(signal);
    this.reads.add(work);

    try {
      if ((refresh || origin.requiresObservation || !reads.every(read => this.isFresh(read, includeProperties))) && !(await admit())) {
        return null;
      }

      return await this.schedule(work, async () => {
        origin.assertCurrent();
        signal.throwIfAborted();

        if (!refresh) {
          for (const read of reads) {
            const error = this.error(read, includeProperties);

            if (error) {
              throw error;
            }
          }

          if (!origin.requiresObservation && reads.every(read => this.isFresh(read, includeProperties))) {
            return [];
          }
        }

        try {
          let patch = await this.fetch(reads, root?.projects ?? [], includeProperties, service, origin, signal);

          if (this.observeExisting(patch.entries.keys(), origin)) {
            origin.beginRead(signal);
            patch = await this.fetch(reads, root?.projects ?? [], includeProperties, service, origin, signal);

            if (this.observeExisting(patch.entries.keys(), origin)) {
              origin.beginRead(signal);
              origin.invalidateRead();
            }
          }

          origin.assertCurrent();

          if (origin.requiresObservation) {
            throw new DetailsError('Resource identity was not established by its metadata read');
          }

          origin.publish(() => this.commit(reads, root, patch, includeProperties, origin));

          return [...new Set([...patch.entries.keys(), ...patch.listings.keys()])];
        } catch (error) {
          if (origin.isCurrent() && !signal.aborted) {
            const failure = error instanceof Error ? error : new Error(String(error));
            origin.publish(() =>
              reads.forEach(read => this.failures.set(readId(read), { error: failure, current: origin.isOwnerCurrent, includeProperties })),
            );
          }

          throw error;
        }
      });
    } finally {
      this.reads.delete(work);
    }
  }

  async readText(path: string, service: ResourceManager['Service'], origin: ResourceManagerPublication, signal: AbortSignal): Promise<string> {
    origin.beginRead(signal);
    const work: Work = { reads: [{ kind: 'item', path }], origin };
    this.reads.add(work);

    try {
      return await this.schedule(work, async () => {
        origin.assertCurrent();
        const { projectId, path: resourcePath } = getRmResourceKey(path);
        const result = await Effect.runPromise(service.readText({ projectId, resourcePath }), { signal });
        origin.assertCurrent();

        return result.value;
      });
    } finally {
      this.reads.delete(work);
    }
  }

  write(paths: readonly string[], origin: ResourceManagerPublication, dispatch: () => Promise<void>): Promise<void> {
    return this.schedule({ reads: paths.map(path => ({ kind: 'item', path })), origin }, dispatch);
  }

  private schedule<A>(work: Work, execute: () => Promise<A>): Promise<A> {
    const blockers = [...this.scheduled].filter(([previous]) =>
      previous.reads.some(left => work.reads.some(right => affected(left, right) || affected(right, left))),
    );

    const result = Promise.allSettled(blockers.map(([, running]) => running))
      .then(execute)
      .finally(() => {
        this.scheduled.delete(work);
        this.notifyChange();
      });

    this.scheduled.set(work, result);
    this.notifyChange();

    return result;
  }

  private isCurrentProject(project: string, incarnation: string): boolean {
    return this.navigation.projectPartition(project)?.projectIncarnation === incarnation;
  }

  private projectIncarnationFor(path: string): string | null {
    return this.navigation.projectPartition(getRmResourceKey(path).projectId)?.projectIncarnation ?? null;
  }

  private hasEntry(path: string, includeProperties: boolean): boolean {
    const entry = this.entries.get(path);

    return entry?.proof.isCurrent() === true && (!includeProperties || entry.includeProperties);
  }

  private fence(changes: readonly ResourceManagerRead[], except?: ResourceManagerPublication): void {
    for (const work of this.reads) {
      if (work.origin !== except && work.reads.some(read => changes.some(change => affected(read, change)))) {
        work.origin.invalidateRead();
      }
    }
  }

  private readFromId(id: string): ResourceManagerRead {
    if (id === 'root') {
      return { kind: 'root' };
    }

    const index = id.indexOf(':');

    return { kind: id.startsWith('item:') ? 'item' : 'children', path: id.slice(index + 1) };
  }

  private removeSubtree(path: string): void {
    this.retireDisplay(path);

    for (const map of [this.entries, this.listings]) {
      for (const [key, row] of map) {
        if (containsResourcePath(path, key)) {
          row.proof.release();
          map.delete(key);
        }
      }
    }

    if (!getPathParent(path)) {
      this.projects.delete(path);
    }

    const parent = getPathParent(path);
    const listing = this.listings.get(parent);

    if (listing?.members.includes(path)) {
      this.listings.set(parent, { ...listing, members: listing.members.filter(member => member !== path) });
    }
  }

  private subject(path: string, origin: ResourceManagerPublication): { node: NavigationNodeRef; parent: NavigationNodeRef } {
    const identity = getRmResourceKey(path);
    const partition = origin.nodes.find(node => node.partition.projectId === identity.projectId)?.partition;

    if (!partition) {
      throw new DetailsError(`Resource "${path}" has no captured project`);
    }

    return {
      node: navigationNode(partition, resourceManagerNavigationUri(identity.projectId, identity.path)),
      parent: navigationNode(partition, resourceManagerNavigationUri(identity.projectId, identity.parent)),
    };
  }

  private observeExisting(paths: Iterable<string>, origin: ResourceManagerPublication): boolean {
    const recreated = origin.observeExisting(
      [...paths].filter(path => getRmResourceKey(path).name !== undefined).map(path => ({ path, ...this.subject(path, origin) })),
    );

    for (const path of recreated) {
      this.retireDisplay(path);
    }

    if (recreated.length > 0) {
      this.notifyChange();
    }

    return recreated.length > 0;
  }

  private async fetch(
    reads: readonly ResourceManagerRead[],
    projects: readonly string[],
    includeProperties: boolean,
    service: ResourceManager['Service'],
    origin: ResourceManagerPublication,
    signal: AbortSignal,
  ) {
    const entries = new Map<string, RmResourceInfo | undefined>();
    const listings = new Map<string, readonly string[]>();
    const list = async (projectId: string, path: string, nameMask?: string) => {
      origin.assertCurrent();
      signal.throwIfAborted();
      const { resources } = await Effect.runPromise(service.readList({ projectId, path, nameMask, includeProperties }), { signal });
      origin.assertCurrent();
      signal.throwIfAborted();

      return resources;
    };

    const readNamed = async (key: string) => {
      const { projectId, parent, name } = getRmResourceKey(key);
      const resources = await list(projectId, parent, name);

      if (name) {
        const matches = resources.filter(resource => resource.name === name);

        if (matches.length !== 1) {
          throw new DetailsError(`Resource "${key}" could not be identified in the response`);
        }

        entries.set(key, matches[0]!);
      } else {
        entries.set(key, resources[0]);
      }
    };

    for (const read of reads) {
      if (read.kind === 'root') {
        for (const project of projects) {
          await readNamed(project);
        }
      } else if (read.kind === 'item') {
        await readNamed(read.path);
      } else {
        const { projectId, path, name } = getRmResourceKey(read.path);
        const members = new Set<string>();

        for (const resource of await list(projectId, path)) {
          const member = getRmResourcePath(read.path, resource.name);

          if (getPathParent(member) !== read.path || members.has(member)) {
            throw new DetailsError(`Resource "${member}" could not be identified in the listing`);
          }

          entries.set(member, resource);
          members.add(member);
        }

        listings.set(read.path, [...members]);

        if (name && origin.needsObservationFor(resourceManagerNavigationUri(projectId, path))) {
          await readNamed(read.path);
        }
      }
    }

    return { entries, listings };
  }

  private commit(
    reads: readonly ResourceManagerRead[],
    root: ResourceManagerRoot | null,
    patch: { entries: ReadonlyMap<string, RmResourceInfo | undefined>; listings: ReadonlyMap<string, readonly string[]> },
    includeProperties: boolean,
    origin: ResourceManagerPublication,
  ): void {
    const retain = (path: string) => {
      const { node, parent } = this.subject(path, origin);

      return origin.retainIdentity(node, parent);
    };

    const entries = [...patch.entries].map(([path, value]) => [path, { value, proof: retain(path), fresh: true, includeProperties }] as const);
    const listings = [...patch.listings].map(
      ([path, members]) => [path, { members: Object.freeze([...members]), proof: retain(path), complete: true, fresh: true }] as const,
    );

    for (const node of origin.nodes) {
      const { projectId, projectIncarnation } = node.partition;

      if (projectId !== null && projectIncarnation !== null) {
        const previous = this.projects.get(projectId);

        if (previous !== undefined && previous !== projectIncarnation) {
          this.removeSubtree(projectId);
        }

        this.projects.set(projectId, projectIncarnation);
      }
    }

    for (const [path, listing] of listings) {
      const held: string[] = [];
      const previousMembers = new Set(this.children(path));

      for (const work of this.reads) {
        if (work.origin !== origin && work.origin.isOwnerCurrent()) {
          for (const read of work.reads) {
            if (read.kind !== 'root' && read.path !== path && containsResourcePath(path, read.path)) {
              const child = [read.path, ...getPathParents(read.path)].find(candidate => getPathParent(candidate) === path);

              if (child) {
                previousMembers.add(child);
              }
            }
          }
        }
      }

      for (const previous of previousMembers) {
        if (!listing.members.includes(previous)) {
          this.fence([{ kind: 'item', path: previous }], origin);

          if ([...this.heldDisplay].some(key => containsResourcePath(previous, key) && this.get(key) !== undefined)) {
            held.push(previous);
          } else {
            this.removeSubtree(previous);
          }
        }
      }

      this.listings.get(path)?.proof.release();
      this.listings.set(path, held.length === 0 ? listing : { ...listing, members: [...listing.members, ...held], complete: false, fresh: false });
    }

    for (const [path, entry] of entries) {
      const previous = this.entries.get(path);
      const parent = getPathParent(path);
      const listing = this.listings.get(parent);
      const value =
        entry.value && previous?.fresh && previous.proof.isCurrent() && previous.value?.properties !== undefined && !includeProperties
          ? { ...entry.value, properties: previous.value.properties }
          : entry.value;

      previous?.proof.release();
      const covered = includeProperties || value?.properties !== undefined;
      this.entries.set(path, { ...entry, value, includeProperties: covered });
      this.heldDisplay.delete(path);

      const id = readId({ kind: 'item', path });

      if (covered || !this.failures.get(id)?.includeProperties) {
        this.failures.delete(id);
      }

      if (listing && !listing.members.includes(path)) {
        this.listings.set(parent, { ...listing, members: [...listing.members, path], complete: false, fresh: false });
      }
    }

    for (const read of reads) {
      const id = readId(read);

      if (includeProperties || !this.failures.get(id)?.includeProperties) {
        this.failures.delete(id);
      }
    }

    if (root) {
      this.rootListing = { members: root.projects, current: root.current, fresh: true };
    }

    this.notifyChange();
  }
}
