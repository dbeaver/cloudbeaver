/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { NavigationBindings, NavigationInvalidation, NavigationNodeRef } from '@cloudbeaver/core-navigation-tree';
import { Data, Effect } from 'effect';

export class ResourceManagerSuperseded extends Data.TaggedError('ResourceManagerSuperseded')<{
  readonly incarnation: string;
}> {}

export class ResourceManagerPublication {
  private current = true;
  private readCurrent: (() => boolean) | undefined;
  private readInvalidated = false;
  private readonly removedNodes = new Set<string>();
  private readonly registration: WeakRef<ResourceManagerPublication>;
  private publicationCurrent: (() => boolean) | undefined;
  private readonly creatable: Set<string>;

  constructor(
    readonly incarnation: string,
    readonly nodes: readonly NavigationNodeRef[],
    readonly parents: readonly NavigationNodeRef[],
    readonly isOwnerCurrent: () => boolean,
    private readonly navigation: Pick<NavigationBindings, 'state'>,
    private readonly pending: Set<WeakRef<ResourceManagerPublication>>,
    creatable: readonly NavigationNodeRef[],
    private readonly identityCurrent?: (refs: readonly NavigationNodeRef[]) => boolean,
    private readonly identityOnly = false,
  ) {
    this.creatable = new Set(creatable.map(node => node.uri));

    for (const entry of pending) {
      const previous = entry.deref();

      if (!previous || !previous.isOwnerCurrent()) {
        pending.delete(entry);
      }
    }

    this.registration = new WeakRef(this);
    pending.add(this.registration);
  }

  readonly isRelevant = (): boolean =>
    this.current &&
    this.isOwnerCurrent() &&
    [...this.nodes, ...this.parents].every(
      node => this.creatable.has(node.uri) || this.navigation.state.canOperate(node) !== this.removedNodes.has(node.uri),
    );

  readonly isCurrent = (): boolean =>
    this.isRelevant() && this.publicationCurrent?.() !== false && !this.readInvalidated && (this.readCurrent === undefined || this.readCurrent());

  bindPublication(current: () => boolean): void {
    if (this.publicationCurrent !== undefined) {
      throw new TypeError('Resource manager publication already has an owner');
    }

    this.publicationCurrent = current;
    this.assertCurrent();
  }

  restrictPublication(current: () => boolean): void {
    const previous = this.publicationCurrent;

    if (!previous) {
      throw new TypeError('Resource manager publication has no owner');
    }

    this.publicationCurrent = () => previous() && current();
    this.assertCurrent();
  }

  retain(nodes: readonly NavigationNodeRef[], parents: readonly NavigationNodeRef[]): ResourceManagerPublication {
    this.assertCurrent();
    const retained = new ResourceManagerPublication(
      this.incarnation,
      nodes,
      parents,
      this.isOwnerCurrent,
      this.navigation,
      this.pending,
      [],
      this.identityCurrent,
    );

    if (this.publicationCurrent) {
      retained.bindPublication(this.publicationCurrent);
    }

    retained.assertCurrent();

    return retained;
  }

  retainIdentity(node: NavigationNodeRef, parent: NavigationNodeRef): ResourceManagerPublication {
    this.assertCurrent();
    const owner = this.identityCurrent;
    const retained = new ResourceManagerPublication(
      this.incarnation,
      [node],
      [parent],
      owner ? () => owner([node, parent]) : this.isOwnerCurrent,
      this.navigation,
      this.pending,
      [],
      owner,
      true,
    );

    retained.assertCurrent();

    return retained;
  }

  readonly isReadSuperseded = (): boolean =>
    this.isRelevant() && this.publicationCurrent?.() !== false && this.readCurrent !== undefined && (this.readInvalidated || !this.readCurrent());

  readonly assertCurrent = (): void => {
    if (!this.isCurrent()) {
      throw new ResourceManagerSuperseded({ incarnation: this.incarnation });
    }
  };

  readonly beginRead = (signal: AbortSignal): void => {
    this.assertCurrent();
    const publicationCurrent = this.navigation.state.capturePublication([...this.nodes, ...this.parents]);
    this.readCurrent = () => !signal.aborted && publicationCurrent();
    this.assertCurrent();
  };

  readonly endRead = (): void => {
    this.assertCurrent();
    this.readCurrent = undefined;
    this.readInvalidated = false;
  };

  readonly restartRead = (): void => {
    this.reconcile(() => {
      this.readCurrent = undefined;
      this.readInvalidated = false;
    });
  };

  readonly invalidateRead = (): void => {
    if (this.readCurrent !== undefined) {
      this.readInvalidated = true;
    }
  };

  get requiresObservation(): boolean {
    return this.nodes.some(node => this.needsObservationFor(node.uri));
  }

  needsObservationFor(uri: string): boolean {
    return this.nodes.some(node => node.uri === uri && this.creatable.has(uri) && !this.navigation.state.canOperate(node));
  }

  observeExisting(subjects: readonly { readonly path: string; readonly node: NavigationNodeRef; readonly parent: NavigationNodeRef }[]): string[] {
    this.assertCurrent();
    const created = subjects.filter(subject => !this.navigation.state.canOperate(subject.node));

    if (created.length > 0) {
      this.impact(
        created.flatMap(subject => [
          { _tag: 'Created' as const, node: subject.node, parent: subject.parent },
          { _tag: 'Parent' as const, parent: subject.parent },
        ]),
        true,
      );
    }

    for (const node of this.nodes) {
      if (this.navigation.state.canOperate(node)) {
        this.creatable.delete(node.uri);
      }
    }

    this.assertCurrent();

    return created.map(subject => subject.path);
  }

  readonly publish = (publish: () => void): void => {
    this.assertCurrent();
    publish();
    this.assertCurrent();
  };

  readonly reconcile = (publish: () => void): void => {
    if (!this.isRelevant() || this.publicationCurrent?.() === false) {
      throw new ResourceManagerSuperseded({ incarnation: this.incarnation });
    }

    publish();

    if (!this.isRelevant() || this.publicationCurrent?.() === false) {
      throw new ResourceManagerSuperseded({ incarnation: this.incarnation });
    }
  };

  impact(impacts: readonly NavigationInvalidation[], structural: boolean): void {
    if (!this.isRelevant()) {
      throw new ResourceManagerSuperseded({ incarnation: this.incarnation });
    }

    if (structural) {
      const changed = impacts.flatMap(impact => ('node' in impact ? [impact.node] : []));

      for (const entry of this.pending) {
        const previous = entry.deref();

        if (!previous) {
          this.pending.delete(entry);
          continue;
        }

        if (
          previous !== this &&
          (!previous.isOwnerCurrent() ||
            previous.nodes.some(previousNode => changed.some(node => intersects(node, previousNode, previous.identityOnly))))
        ) {
          previous.current = false;
          this.pending.delete(entry);
        }
      }
    }

    this.readCurrent = undefined;
    this.readInvalidated = false;

    for (const impact of impacts) {
      if (impact._tag === 'Remove') {
        this.removedNodes.add(impact.node.uri);
      } else if (impact._tag === 'Created') {
        this.removedNodes.delete(impact.node.uri);
      }
    }

    Effect.runSync(this.navigation.state.invalidateMany(impacts));
    this.creatable.clear();
    this.assertCurrent();
  }

  readonly release = (): void => {
    this.current = false;
    this.pending.delete(this.registration);
  };
}

function intersects(first: NavigationNodeRef, second: NavigationNodeRef, descendingOnly: boolean): boolean {
  return (
    first.partition.sessionIncarnation === second.partition.sessionIncarnation &&
    first.partition.projectId === second.partition.projectId &&
    first.partition.projectIncarnation === second.partition.projectIncarnation &&
    (first.uri === second.uri || (!descendingOnly && first.uri.startsWith(`${second.uri}/`)) || second.uri.startsWith(`${first.uri}/`))
  );
}
