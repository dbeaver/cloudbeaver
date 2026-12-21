/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, makeObservable } from 'mobx';

import {
  type Connection,
  ConnectionInfoResource,
  ConnectionsManagerService,
  type IConnectionInfoParams,
  NavNodeExtensionsService,
} from '@cloudbeaver/core-connections';
import { injectable } from '@cloudbeaver/core-di';
import { Executor, type IExecutor, type ISyncExecutor, SyncExecutor } from '@cloudbeaver/core-executor';
import { EObjectFeature, NavigationStateError, NavNodeManagerService, NavTreeResource } from '@cloudbeaver/core-navigation-tree';
import { type ResourceKey, resourceKeyList } from '@cloudbeaver/core-resource';
import { MetadataMap } from '@cloudbeaver/core-utils';
import { ACTION_COLLAPSE_ALL, ACTION_FILTER, type IActiveView, type IViewActionMembership, View } from '@cloudbeaver/core-view';

import type { ITreeNodeState } from './ElementsTree/useElementsTree.js';

export interface INavigationNodeSelectionData {
  id: ResourceKey<string>;
  selected: boolean[];
}

interface INavigationNodeShowData {
  id: string;
  path: string[];
  isCurrent?: () => boolean;
  track?: (work: Promise<void>) => void;
}

@injectable(() => [NavNodeManagerService, ConnectionsManagerService, ConnectionInfoResource, NavNodeExtensionsService, NavTreeResource])
export class NavigationTreeService extends View<string> {
  readonly treeState: MetadataMap<string, ITreeNodeState>;
  readonly nodeSelectionTask: ISyncExecutor<INavigationNodeSelectionData>;
  readonly showNodeExecutor: IExecutor<INavigationNodeShowData>;

  constructor(
    private readonly navNodeManagerService: NavNodeManagerService,
    private readonly connectionsManagerService: ConnectionsManagerService,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly navNodeExtensionsService: NavNodeExtensionsService,
    private readonly navTreeResource: NavTreeResource,
    actionMembership?: IViewActionMembership,
  ) {
    super(null, actionMembership);

    this.treeState = new MetadataMap<string, ITreeNodeState>(() => ({
      showInFilter: false,
      expanded: false,
      selected: false,
    }));

    this.nodeSelectionTask = new SyncExecutor();
    this.showNodeExecutor = new Executor();
    this.getView = this.getView.bind(this);
    this.getChildren = this.getChildren.bind(this);
    this.loadTreeBranch = this.loadTreeBranch.bind(this);
    this.registerAction(ACTION_FILTER, ACTION_COLLAPSE_ALL);

    makeObservable<NavigationTreeService, 'unselectAll'>(this, {
      selectNode: action,
      unselectAll: action,
    });
  }

  getChildren(id: string): string[] | undefined {
    return this.navNodeManagerService.getTree(id);
  }

  async navToNode(id: string, parentId?: string): Promise<void> {
    await this.navNodeManagerService.navToNode(id, parentId);
  }

  async showNode(id: string): Promise<void> {
    await this.revealNode(id);
  }

  async showCreatedNode(id: string, receipt?: Pick<INavigationNodeShowData, 'track'> & { current: () => boolean }): Promise<void> {
    await this.revealNode(id, path => this.navTreeResource.markOutdated(resourceKeyList([...path])), receipt?.current, receipt?.track);
  }

  private async revealNode(
    id: string,
    beforeReveal?: (path: readonly string[]) => void,
    isCurrent = () => true,
    track?: (work: Promise<void>) => void,
  ): Promise<void> {
    if (!isCurrent()) {
      return;
    }

    const reveal = await this.navTreeResource.readRevealPath(id);

    if (!reveal) {
      return;
    }

    const current = () => isCurrent() && reveal.isCurrent();

    if (current()) {
      beforeReveal?.(reveal.path);

      if (current()) {
        await this.showNodeExecutor.execute({ id, path: [...reveal.path], isCurrent: current, track });
      }
    }
  }

  async loadTreeBranch(id: string, tryConnect: boolean, owner: symbol, isCurrent: () => boolean): Promise<boolean> {
    const sessionCurrent = this.navTreeResource.captureBranchSession();
    const current = () => sessionCurrent() && isCurrent();

    return await this.loadBranch(id, tryConnect, current, () => this.navTreeResource.openNavigationBranch(id, current, tryConnect, owner));
  }

  private async loadBranch(id: string, tryConnect: boolean, isCurrent: () => boolean, openWindow: () => Promise<boolean>): Promise<boolean> {
    if (!isCurrent()) {
      return false;
    }

    if (this.isConnectionNode(id)) {
      const node = this.navNodeManagerService.getNode(id);

      if (!node?.projectId) {
        return false;
      }

      const connectionParam = this.connectionInfoResource.getConnectionIdForNodeId(node.projectId, node.uri);
      let connection: Connection | undefined;

      if (connectionParam) {
        connection = await this.connectionInfoResource.load(connectionParam);
      } else {
        return false;
      }

      if (!connection.connected) {
        if (!isCurrent() || !tryConnect) {
          return false;
        }

        const connected = await this.tryInitConnection(connectionParam);

        if (!connected) {
          return false;
        }
      }
    }

    if (!isCurrent()) {
      return false;
    }

    try {
      return (await openWindow()) && isCurrent();
    } catch (error) {
      if (error instanceof NavigationStateError && error.reason === 'Superseded') {
        return false;
      }

      throw error;
    }
  }

  selectNode(id: string, multiple?: boolean): void {
    if (!multiple) {
      this.unselectAll();
    }

    const metadata = this.treeState.get(id);
    metadata.selected = !metadata.selected;

    this.nodeSelectionTask.execute({
      id,
      selected: [metadata.selected],
    });
  }

  isNodeExpanded(navNodeId: string): boolean {
    return this.treeState.get(navNodeId).expanded;
  }

  isNodeSelected(navNodeId: string): boolean {
    return this.treeState.get(navNodeId).selected;
  }

  expandNode(navNodeId: string, state: boolean): void {
    const metadata = this.treeState.get(navNodeId);
    metadata.expanded = state;
  }

  getView(): IActiveView<string> | null {
    const element = Array.from(this.treeState).find(([key, metadata]) => metadata.selected);

    if (!element) {
      return null;
    }

    return {
      context: element[0],
      extensions: this.navNodeExtensionsService.extensions,
    };
  }

  unselectAll() {
    const list: string[] = [];

    for (const [id, metadata] of this.treeState) {
      metadata.selected = false;
      list.push(id);
    }

    this.nodeSelectionTask.execute({
      id: resourceKeyList(list),
      selected: list.map(() => false),
    });
  }

  private isConnectionNode(navNodeId: string) {
    const node = this.navNodeManagerService.getNode(navNodeId);
    return node?.objectFeatures.includes(EObjectFeature.dataSource);
  }

  private async tryInitConnection(connectionKey: IConnectionInfoParams): Promise<boolean> {
    const connection = await this.connectionsManagerService.requireConnection(connectionKey);

    return connection?.connected || false;
  }
}
