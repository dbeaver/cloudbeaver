/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { action, computed, createAtom, runInAction } from 'mobx';

import { importLazyComponent } from '@cloudbeaver/core-blocks';
import type { IDataContextProvider } from '@cloudbeaver/core-data-context';
import { type CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import type { NotificationService } from '@cloudbeaver/core-events';
import type { LocalizationService } from '@cloudbeaver/core-localization';
import { DATA_CONTEXT_NAV_NODE, type NavNode, type NavTreeResource } from '@cloudbeaver/core-navigation-tree';
import type { ProjectInfoResource } from '@cloudbeaver/core-projects';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

import { DATA_CONTEXT_ELEMENTS_TREE } from '../../NavigationTree/ElementsTree/DATA_CONTEXT_ELEMENTS_TREE.js';
import type { INodeDeletionDialogItem, INodeDeletionItem, INodeDeletionResult } from './NodeDeletionPlan.js';
import { NodeDeletionInputs, type NodeDeletionPreparation, NodeDeletionWorkflow } from './NodeDeletionWorkflow.js';

const NodeDeletionDialog = importLazyComponent(() => import('./NodeDeletionDialog.js').then(m => m.NodeDeletionDialog));

interface INodeDeletionPresentationInputs {
  readonly dialogs: CommonDialogService;
  readonly notifications: NotificationService;
  readonly localization: LocalizationService;
  readonly navigation: NavTreeResource;
  readonly projects: ProjectInfoResource;
}

export interface INodeDeletionActions {
  readonly readIsDeleting: () => boolean;
  readonly deleteNodes: (nodes: NavNode[]) => Promise<void>;
  readonly observation?: Context.Service.Shape<typeof NodeDeletionWorkflow>['activity'];
}

export interface INodeDeletionSelectionActions {
  readonly readIsDeleting: () => boolean;
  readonly deleteSelection: (context: IDataContextProvider) => Promise<void>;
  readonly registerPreparation: (prepare: NodeDeletionPreparation) => void;
}

class NodeDeletionPresentationInputs extends Context.Service<NodeDeletionPresentationInputs, INodeDeletionPresentationInputs>()(
  'cloudbeaver/NodeDeletionPresentationInputs',
) {}

function createNodeDeletionPresentation({ dialogs, notifications, localization, navigation, projects }: INodeDeletionPresentationInputs) {
  const activity = createAtom('NodeDeletionService.isDeleting');

  const inputs: Context.Service.Shape<typeof NodeDeletionInputs> = {
    captureSession: () => navigation.captureBranchSession(),
    prepare: plan => plan.prepare(navigation, projects),
    confirm,
    notify,
    reportError: error =>
      notifications.logException(error as Parameters<NotificationService['logException']>[0], 'plugin_navigation_tree_delete_incomplete'),
    activityChanged: () => runInAction(() => activity.reportChanged()),
  };

  function bind(workflow: Context.Service.Shape<typeof NodeDeletionWorkflow>) {
    const isDeleting = computed(() => {
      activity.reportObserved();
      return workflow.isDeleting();
    });

    const actions = {
      readIsDeleting: () => isDeleting.get(),
      deleteNodes: action((nodes: NavNode[]) => Effect.runPromise(workflow.deleteNodes(nodes))),
      observation: workflow.activity,
    };

    return { workflow, actions };
  }

  async function confirm(items: INodeDeletionItem[], rows: INodeDeletionDialogItem[]): Promise<INodeDeletionItem[]> {
    if (!items.length) {
      return [];
    }

    const { status, result } = await dialogs.open(NodeDeletionDialog, { items: rows });

    if (status !== DialogueStateResult.Resolved || !result?.length) {
      return [];
    }

    const selected = new Set(result);

    return items.filter(item => selected.has(item.node.uri));
  }

  function notify(results: INodeDeletionResult[], rows: INodeDeletionDialogItem[]): void {
    const deletedCount = results.filter(result => result.status === 'deleted').length;
    const summary = localization.translate(
      results.some(result => result.status === 'unknown') ? 'plugin_navigation_tree_delete_result_confirmed' : 'plugin_navigation_tree_delete_result',
      undefined,
      { count: deletedCount, total: results.length },
    );

    const projects = new Map(rows.map(row => [row.id, row.project]));
    const label = (item: INodeDeletionItem) => `${projects.get(item.node.uri)} / ${item.node.name}`;
    const errors = new Map<INodeDeletionItem | readonly INodeDeletionItem[], string>();

    for (const { item, status, error, batch } of results) {
      if (status === 'deleted' || errors.has(batch ?? item)) {
        continue;
      }

      if (status === 'unknown') {
        const message = localization.translate('plugin_navigation_tree_delete_unknown');
        errors.set(batch ?? item, `${(batch ?? [item]).map(label).join(', ')}: ${message}${error instanceof Error ? `\n${error.message}` : ''}`);
      } else {
        const reason = error instanceof Error ? error.message : localization.translate(`plugin_navigation_tree_delete_${status}`);
        errors.set(item, `${label(item)}: ${reason}`);
      }
    }

    if (deletedCount > 0) {
      notifications.logSuccess({
        title: 'plugin_navigation_tree_delete_success',
        message: summary,
      });
    }

    if (errors.size) {
      notifications.logError({
        title: deletedCount > 0 ? 'plugin_navigation_tree_delete_partial' : 'plugin_navigation_tree_delete_incomplete',
        message: [...errors.values()].join('\n'),
      });
    }
  }

  return { inputs, bind };
}

class NodeDeletionPresentation extends Context.Service<NodeDeletionPresentation>()('cloudbeaver/NodeDeletionPresentation', {
  make: Effect.gen(function* makeNodeDeletionPresentation() {
    const inputs = yield* NodeDeletionPresentationInputs;
    const presentation = createNodeDeletionPresentation(inputs);
    const workflow = yield* NodeDeletionWorkflow.make.pipe(Effect.provideService(NodeDeletionInputs, presentation.inputs));

    return presentation.bind(workflow);
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireNodeDeletionPresentation(
  registration: ApplicationRegistration | undefined,
  inputs: INodeDeletionPresentationInputs,
): Context.Service.Shape<typeof NodeDeletionPresentation> {
  if (registration) {
    return Context.get(
      registration.acquire(NodeDeletionPresentation.layer, Context.make(NodeDeletionPresentationInputs, inputs)),
      NodeDeletionPresentation,
    );
  }

  const presentation = createNodeDeletionPresentation(inputs);

  return presentation.bind(NodeDeletionWorkflow.unscoped(presentation.inputs));
}

export function acquireNodeDeletionActions(registration: ApplicationRegistration, inputs: INodeDeletionPresentationInputs): INodeDeletionActions {
  return acquireNodeDeletionPresentation(registration, inputs).actions;
}

export function acquireNodeDeletionSelectionActions(
  registration: ApplicationRegistration,
  inputs: INodeDeletionPresentationInputs,
): INodeDeletionSelectionActions {
  const { actions, workflow } = acquireNodeDeletionPresentation(registration, inputs);

  return {
    readIsDeleting: actions.readIsDeleting,
    deleteSelection: async context => {
      const nodes = resolveNodeDeletionSelection(inputs.navigation, context);

      if (nodes) {
        await actions.deleteNodes(nodes);
      }
    },
    registerPreparation: prepare => registerNodeDeletionPreparation(registration, workflow, prepare),
  };
}

export function registerNodeDeletionPreparation(
  registration: ApplicationRegistration,
  workflow: Context.Service.Shape<typeof NodeDeletionWorkflow>,
  prepare: NodeDeletionPreparation,
): void {
  registration.acquire(Layer.effectDiscard(workflow.registerPreparation(prepare)), Context.empty());
}

export function resolveNodeDeletionSelection(navigation: NavTreeResource, context: IDataContextProvider): NavNode[] | undefined {
  const node = context.get(DATA_CONTEXT_NAV_NODE);

  if (!node) {
    return;
  }

  const tree = context.get(DATA_CONTEXT_ELEMENTS_TREE);

  return tree?.isNodeSelected(node.uri)
    ? tree
        .getSelected()
        .map(navigation.getNode)
        .filter((node): node is NavNode => !!node)
    : [navigation.getNode(node.uri) ?? node];
}
