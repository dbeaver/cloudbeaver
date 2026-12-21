/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type Context, Effect } from 'effect';
import { action, computed, makeObservable } from 'mobx';

import type { IDataContextProvider } from '@cloudbeaver/core-data-context';
import { injectable } from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { type NavNode, NavTreeResource } from '@cloudbeaver/core-navigation-tree';
import { ProjectInfoResource } from '@cloudbeaver/core-projects';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

import { acquireNodeDeletionPresentation, registerNodeDeletionPreparation, resolveNodeDeletionSelection } from './NodeDeletionPresentation.js';
import type { NodeDeletionPreparation, NodeDeletionWorkflow } from './NodeDeletionWorkflow.js';

@injectable(() => [CommonDialogService, NotificationService, LocalizationService, NavTreeResource, ProjectInfoResource])
export class NodeDeletionService {
  readonly prepareDeletion: Context.Service.Shape<typeof NodeDeletionWorkflow>['prepareDeletion'];
  readonly scopedDeleteNodes: Context.Service.Shape<typeof NodeDeletionWorkflow>['deleteNodes'] | undefined;
  readonly scopedDeletionActivity: Context.Service.Shape<typeof NodeDeletionWorkflow>['activity'] | undefined;
  private readonly workflow: Context.Service.Shape<typeof NodeDeletionWorkflow>;
  private readonly readIsDeleting: () => boolean;

  get isDeleting(): boolean {
    return this.readIsDeleting();
  }

  constructor(
    commonDialogService: CommonDialogService,
    notificationService: NotificationService,
    localizationService: LocalizationService,
    private readonly navTreeResource: NavTreeResource,
    projectInfoResource: ProjectInfoResource,
    registration?: ApplicationRegistration,
  ) {
    const { workflow, actions } = acquireNodeDeletionPresentation(registration, {
      dialogs: commonDialogService,
      notifications: notificationService,
      localization: localizationService,
      navigation: navTreeResource,
      projects: projectInfoResource,
    });

    this.workflow = workflow;
    this.readIsDeleting = actions.readIsDeleting;
    this.prepareDeletion = workflow.prepareDeletion;
    this.scopedDeleteNodes = registration ? workflow.deleteNodes : undefined;
    this.scopedDeletionActivity = registration ? workflow.activity : undefined;

    makeObservable(this, {
      isDeleting: computed,
      delete: action,
    });
  }

  registerPreparation(registration: ApplicationRegistration | undefined, prepare: NodeDeletionPreparation): void {
    if (registration) {
      registerNodeDeletionPreparation(registration, this.workflow, prepare);
    } else {
      this.prepareDeletion.addHandler((nodes, contexts) => prepare(nodes, contexts, () => true));
    }
  }

  bindDeleteSelection(): (context: IDataContextProvider) => Promise<void> {
    const scopedDeleteNodes = this.scopedDeleteNodes;

    if (!scopedDeleteNodes) {
      return context => this.deleteSelection(context);
    }

    const deleteNodes = action((nodes: NavNode[]) => Effect.runPromise(scopedDeleteNodes(nodes)));

    return async context => {
      const nodes = resolveNodeDeletionSelection(this.navTreeResource, context);

      if (nodes) {
        await deleteNodes(nodes);
      }
    };
  }

  async deleteSelection(context: IDataContextProvider): Promise<void> {
    const nodes = resolveNodeDeletionSelection(this.navTreeResource, context);

    if (nodes) {
      await this.delete(nodes);
    }
  }

  delete(nodes: NavNode[]): Promise<void> {
    return Effect.runPromise(this.workflow.deleteNodes(nodes));
  }
}
