/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Cause, Context, Effect, Layer } from 'effect';

import { Executor, ExecutorInterrupter, type IExecutionContextProvider } from '@cloudbeaver/core-executor';
import type { NavNode } from '@cloudbeaver/core-navigation-tree';

import type {
  INodeDeletionDialogItem,
  INodeDeletionItem,
  INodeDeletionOperation,
  INodeDeletionPlan,
  INodeDeletionPlanBuilder,
  INodeDeletionResult,
} from './NodeDeletionPlan.js';
import { nodeDeletionPlanContext } from './nodeDeletionPlanContext.js';

export type NodeDeletionPreparation = (
  nodes: NavNode[],
  contexts: IExecutionContextProvider<NavNode[]>,
  isAttached: () => boolean,
) => void | Promise<void>;

interface INodeDeletionInputs {
  readonly captureSession: () => () => boolean;
  readonly prepare: (plan: INodeDeletionPlanBuilder) => Promise<INodeDeletionPlan>;
  readonly confirm: (items: INodeDeletionItem[], rows: INodeDeletionDialogItem[]) => Promise<INodeDeletionItem[]>;
  readonly notify: (results: INodeDeletionResult[], rows: INodeDeletionDialogItem[]) => void;
  readonly reportError: (error: unknown) => void;
  readonly activityChanged: () => void;
}

export class NodeDeletionInputs extends Context.Service<NodeDeletionInputs, INodeDeletionInputs>()('cloudbeaver/NodeDeletionInputs') {}

function createNodeDeletionWorkflow(inputs: INodeDeletionInputs) {
  const prepareDeletion = new Executor<NavNode[]>();
  const activityListeners = new Set<() => void>();
  let deleting = false;
  let active = true;
  let preparationRevision = 0;

  const activity = {
    getSnapshot: () => deleting,
    subscribe(listener: () => void): () => void {
      if (!active) {
        return () => {};
      }

      const notify = () => listener();
      activityListeners.add(notify);

      return () => {
        activityListeners.delete(notify);
      };
    },
  };

  function publishActivity(): void {
    for (const notify of [...activityListeners]) {
      if (!activityListeners.has(notify)) {
        continue;
      }

      try {
        notify();
      } catch (error) {
        console.error(error);
      }
    }
  }

  function registerPreparation(prepare: NodeDeletionPreparation) {
    return Effect.acquireRelease(
      Effect.sync(() => {
        let attached = true;
        const handler = (nodes: NavNode[], contexts: IExecutionContextProvider<NavNode[]>) => {
          if (attached && active) {
            return prepare(nodes, contexts, () => attached && active);
          }
        };

        prepareDeletion.addHandler(handler);
        preparationRevision++;

        return () => {
          attached = false;
          preparationRevision++;
          prepareDeletion.removeHandler(handler);
        };
      }),
      release => Effect.sync(release),
    );
  }

  function deleteNodes(nodes: NavNode[]) {
    return Effect.suspend(() => {
      if (!active || deleting || !nodes.length) {
        return Effect.void;
      }

      deleting = true;
      inputs.activityChanged();
      publishActivity();

      const sessionCurrent = inputs.captureSession();
      const revision = preparationRevision;
      const isCurrent = () => active && revision === preparationRevision && sessionCurrent();

      return Effect.gen(function* planAndDelete() {
        const unique = [...new Map(nodes.map(node => [node.uri, node])).values()];
        const contexts = yield* Effect.tryPromise({ try: () => prepareDeletion.execute(unique), catch: error => error });

        if (ExecutorInterrupter.isInterrupted(contexts) || !isCurrent()) {
          return;
        }

        const plan = contexts.getContext(nodeDeletionPlanContext);
        const { items, rows } = yield* Effect.tryPromise({ try: () => inputs.prepare(plan), catch: error => error });

        if (!isCurrent()) {
          return;
        }

        const selected = yield* Effect.tryPromise({ try: () => inputs.confirm(items, rows), catch: error => error });

        if (!selected.length || !isCurrent()) {
          return;
        }

        const results = yield* Effect.tryPromise({ try: () => execute(selected, isCurrent), catch: error => error });

        if (isCurrent()) {
          inputs.notify(results, rows);
        }
      }).pipe(
        Effect.catchCause(cause => Effect.sync(() => inputs.reportError(Cause.squash(cause)))),
        Effect.ensuring(
          Effect.sync(() => {
            deleting = false;
            inputs.activityChanged();
            publishActivity();
          }),
        ),
      );
    }).pipe(Effect.uninterruptible);
  }

  return {
    workflow: { prepareDeletion, activity, isDeleting: activity.getSnapshot, deleteNodes, registerPreparation },
    retire: () => {
      active = false;
      activityListeners.clear();
    },
  };
}

async function execute(items: readonly INodeDeletionItem[], isCurrent: () => boolean): Promise<INodeDeletionResult[]> {
  const results: INodeDeletionResult[] = [];
  let pending = [...items];

  while (pending.length) {
    const pendingParents = getParents(pending);
    const ready = pending.filter(item => !pendingParents.has(item.node.uri));

    if (!ready.length) {
      // Invalid ancestry must never cause destructive operations in an arbitrary order.
      results.push(...pending.map(item => ({ item, status: 'skipped' as const })));
      break;
    }

    pending = pending.filter(item => pendingParents.has(item.node.uri));

    // Ready nodes are independent, so their outcomes can only block a later round.
    const blockedParents = getParents(results.filter(result => result.status !== 'deleted').map(result => result.item));
    const handled = new Set<INodeDeletionOperation>();

    for (const first of ready) {
      if (!isCurrent()) {
        return results;
      }

      const operation = first.operation;

      if (handled.has(operation)) {
        continue;
      }

      handled.add(operation);

      const group = ready.filter(item => item.operation === operation);
      const executable: INodeDeletionItem[] = [];

      for (const item of group) {
        const blocked = !item.keepChildren && blockedParents.has(item.node.uri);

        if (blocked) {
          results.push({ item, status: 'skipped' });
        } else {
          executable.push(item);
        }
      }

      if (!executable.length) {
        continue;
      }

      results.push(...(await deleteItems(operation, executable)));
    }
  }

  return results;
}

function getParents(items: ReadonlyArray<{ parents: string[] }>): Set<string> {
  return new Set(items.flatMap(item => item.parents));
}

async function deleteItems(operation: INodeDeletionOperation, items: INodeDeletionItem[]): Promise<INodeDeletionResult[]> {
  try {
    const outcomes = await operation.execute(items.map(item => item.node.uri));

    return items.map(item => {
      const matches = outcomes.filter(outcome => outcome.targetId === item.node.uri);
      const outcome = matches.length === 1 ? matches[0] : undefined;

      return { item, status: outcome?.status ?? 'unknown', error: outcome?.error };
    });
  } catch (error) {
    return items.map(item => ({
      item,
      status: items.length > 1 ? 'unknown' : 'failed',
      error,
      batch: items.length > 1 ? items : undefined,
    }));
  }
}

export class NodeDeletionWorkflow extends Context.Service<NodeDeletionWorkflow>()('cloudbeaver/NodeDeletionWorkflow', {
  make: Effect.gen(function* makeNodeDeletionWorkflow() {
    const inputs = yield* NodeDeletionInputs;
    const owner = yield* Effect.acquireRelease(
      Effect.sync(() => createNodeDeletionWorkflow(inputs)),
      owner => Effect.sync(owner.retire),
    );

    return owner.workflow;
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
  static readonly unscoped = (inputs: INodeDeletionInputs): Context.Service.Shape<typeof NodeDeletionWorkflow> =>
    createNodeDeletionWorkflow(inputs).workflow;
}
