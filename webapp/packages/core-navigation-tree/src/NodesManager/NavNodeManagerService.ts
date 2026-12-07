/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IDataContextProvider } from '@cloudbeaver/core-data-context';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import {
  Executor,
  type IExecutionContextProvider,
  type IExecutor,
  type ISyncContextLoader,
  type ISyncExecutor,
  SyncExecutor,
} from '@cloudbeaver/core-executor';
import { NavigationService } from '@cloudbeaver/core-ui';

import { ENodeFeature } from './ENodeFeature.js';
import type { NavNode, NavNodeInfo } from './EntityTypes.js';
import { EObjectFeature } from './EObjectFeature.js';
import { ROOT_NODE_PATH } from './navigationNodeLabels.js';
import { navNodeMoveContext } from './navNodeMoveContext.js';
import { NavTreeResource } from './NavTreeResource.js';
import { NodeManagerUtils } from './NodeManagerUtils.js';
import { ProjectsNavNodeService } from './ProjectsNavNodeService.js';

export interface NavNodeKey {
  nodeId: string;
  parentId?: string;
}

export interface NavNodeValue {
  node: NavNodeInfo;
  parentId?: string;
}

export interface INodeContainerInfo {
  projectId?: string;
  connectionNodeId?: string;
  catalogId?: string;
  schemaId?: string;
}

export interface INavNodePath {
  nodes: NavNodeKey[];
  remove?: boolean;
  navNodeId?: never;
  nodesValue?: never;
}

export interface INavNodeData {
  nodesValue: NavNodeValue[];
  navNodeId?: never;
  nodes?: never;
  remove?: never;
}

export interface INavNodeId {
  navNodeId: string[];
  remove?: boolean;
  nodes?: never;
  nodesValue?: never;
}

export interface INodeNavigationContext {
  projectId: string | undefined;
  nodeId: string;
  parentId?: string;
  folderId: string;
  name?: string;
  icon?: string;
  canOpen: boolean;
  features: string[];

  markOpen(): void;
  getParents: () => string[];
  loadParents: (parents: string[]) => Promise<void>;
}

export interface INodeNavigationData {
  projectId?: string;
  nodeId: string;
  parentId?: string;
  folderId?: string;
}

export enum ENodeMoveType {
  CanDrop,
  Drop,
}

export interface INodeMoveData {
  type: ENodeMoveType;
  targetNode: NavNode;
  moveContexts: IDataContextProvider;
}

@injectable(() => [NavTreeResource, ProjectsNavNodeService, NavigationService])
export class NavNodeManagerService extends Bootstrap {
  readonly onCanOpen: ISyncExecutor<INodeNavigationData>;
  readonly navigator: IExecutor<INodeNavigationData>;
  readonly onMove: IExecutor<INodeMoveData>;

  constructor(
    readonly navTreeResource: NavTreeResource,
    private readonly projectsNavNodeService: ProjectsNavNodeService,
    navigationService: NavigationService,
  ) {
    super();
    this.onMove = new Executor<INodeMoveData>(null, (current, next) => current.type === next.type && current.targetNode === next.targetNode);
    this.onCanOpen = new SyncExecutor<INodeNavigationData>({
      nodeId: ROOT_NODE_PATH,
      parentId: ROOT_NODE_PATH,
    });

    this.navigator = new Executor<INodeNavigationData>(
      {
        nodeId: ROOT_NODE_PATH,
        parentId: ROOT_NODE_PATH,
      },
      (active, current) => active.projectId === current.projectId && active.nodeId === current.nodeId,
    )
      .before(navigationService.navigationTask)
      .addHandler(this.navigateHandler.bind(this));
  }

  async canMove(targetNode: NavNode, moveContexts: IDataContextProvider): Promise<boolean> {
    const isCurrent = this.navTreeResource.captureBranchSession();

    if (!isCurrent()) {
      return false;
    }

    const contexts = await this.onMove.execute({
      type: ENodeMoveType.CanDrop,
      targetNode,
      moveContexts,
    });

    return isCurrent() && contexts.getContext(navNodeMoveContext).canMove;
  }

  canOpen(nodeId: string, parentId?: string, folderId?: string): boolean {
    if (!this.navTreeResource.getNode(nodeId)) {
      return false;
    }

    const contexts = this.onCanOpen.execute({
      nodeId,
      parentId,
      folderId,
    });

    return contexts.getContext(this.navigationNavNodeContext).canOpen;
  }

  async navToNode(nodeId: string, parentId?: string, folderId?: string): Promise<void> {
    await this.navigator.execute({
      nodeId,
      parentId,
      folderId,
    });
  }

  async refreshTree(navNodeId: string): Promise<void> {
    await this.navTreeResource.refreshTree(navNodeId);
  }

  async refreshNode(navNodeId: string): Promise<void> {
    await this.navTreeResource.refreshNode(navNodeId);
  }

  getTree(navNodeId: string): string[] | undefined;
  getTree(navNodeKey: NavNodeKey): string[] | undefined;
  getTree(navNodeKey: NavNodeKey[]): Array<string[] | undefined>;
  getTree(navNodeId: string | NavNodeKey | NavNodeKey[]): string[] | undefined | Array<string[] | undefined> {
    if (typeof navNodeId === 'string') {
      return this.navTreeResource.get(navNodeId);
    }

    if (Array.isArray(navNodeId)) {
      return navNodeId.map(node => this.navTreeResource.get(node.nodeId));
    }

    return this.navTreeResource.get(navNodeId.nodeId);
  }

  getNode(navNodeId: string): NavNode | undefined;
  getNode(navNodeKey: NavNodeKey): NavNode | undefined;
  getNode(navNodeKey: NavNodeKey[]): Array<NavNode | undefined>;
  getNode(navNodeId: string | NavNodeKey | NavNodeKey[]): NavNode | undefined | Array<NavNode | undefined> {
    if (typeof navNodeId === 'string') {
      return this.navTreeResource.getNode(navNodeId);
    }

    if (Array.isArray(navNodeId)) {
      return navNodeId.map(node => this.navTreeResource.getNode(node.nodeId));
    }

    return this.navTreeResource.getNode(navNodeId.nodeId);
  }

  async loadNode(node: NavNodeKey): Promise<NavNode>;
  async loadNode(...nodes: NavNodeKey[]): Promise<NavNode | NavNode[]>;
  async loadNode(...nodes: NavNodeKey[]): Promise<NavNode | NavNode[]> {
    const items = await this.navTreeResource.readNodeAncestry(nodes.map(node => node.nodeId));

    return items.length === 1 ? items[0]!.node : items.map(item => item.node);
  }

  getParent(node: NavNode): NavNode | undefined {
    if (node.parentId === undefined) {
      return undefined;
    }

    return this.navTreeResource.getNode(node.parentId);
  }

  isNodeHasData(node?: string | NavNode): boolean {
    if (typeof node === 'string') {
      node = this.getNode(node);
    }

    if (!node || !node.objectFeatures) {
      return false;
    }

    return node.objectFeatures.includes(ENodeFeature.dataContainer) || node.objectFeatures.includes(ENodeFeature.container);
  }

  async getNodeDatabaseAlias(nodeId: string): Promise<string> {
    return await this.navTreeResource.readFullName(nodeId);
  }

  getNodeContainerInfo(nodeId: string): INodeContainerInfo {
    const initial: INodeContainerInfo = {};

    const scanParents = (res: INodeContainerInfo, nodeId?: string): INodeContainerInfo => {
      if (!nodeId) {
        return res;
      }

      const object = this.getNode(nodeId);

      if (!object) {
        return res;
      }

      if (object.projectId && res.projectId !== object.projectId) {
        res.projectId = object.projectId;
      }

      if (object.objectFeatures.includes(EObjectFeature.dataSource)) {
        res.connectionNodeId = object.uri;
      }

      if (object.objectFeatures.includes(EObjectFeature.catalog)) {
        res.catalogId = object.name; // note that catalogId is node name
      }

      if (object.objectFeatures.includes(EObjectFeature.schema)) {
        res.schemaId = object.name; // note that schemaId is node name
      }

      if (object.parentId === nodeId) {
        return res;
      }

      return scanParents(res, object.parentId);
    };

    return scanParents(initial, nodeId);
  }

  navigationNavNodeContext: ISyncContextLoader<INodeNavigationContext, INodeNavigationData> = (contexts, data) => {
    let nodeId = data.nodeId;
    let projectId = data.projectId;
    let parentId = data.parentId;
    let folderId = '';
    let name: string | undefined;
    let icon: string | undefined;
    let canOpen = false;
    let features: string[] | undefined;

    const node = this.getNode(nodeId);

    if (node) {
      name = node.name;
      icon = node.icon;
      projectId ||= node.projectId;
      features = node.features;

      if (NodeManagerUtils.isDatabaseObject(nodeId)) {
        if (node.folder) {
          const parent = this.getParent(node);
          folderId = nodeId;

          if (parent && !parent.folder) {
            nodeId = parent.uri;
            parentId = parent.parentId;
            name = parent.name;
            icon = parent.icon;
          }
        }

        if (data.folderId) {
          folderId = data.folderId;
        }
      }
    }

    if (!projectId) {
      projectId = this.projectsNavNodeService.getProject(nodeId)?.id;
    }

    const markOpen = () => {
      canOpen = true;
    };

    const isCurrent = this.navTreeResource.captureBranchSession();
    let loadedParents: string[] | undefined;
    const getParents = () => {
      if (!isCurrent()) {
        return [];
      }

      return loadedParents?.slice() ?? this.navTreeResource.getNodeParents(nodeId);
    };

    const loadParents = async (parents: string[]) => {
      if (!parents.length || !isCurrent()) {
        return;
      }

      const [view] = await this.navTreeResource.readNodeAncestry([nodeId]);
      loadedParents = view!.parentPaths;
    };

    return {
      get canOpen() {
        return canOpen;
      },

      projectId,
      nodeId,
      parentId,
      folderId,
      name,
      icon,
      features: features ?? [],

      markOpen,
      getParents,
      loadParents,
    };
  };

  private async navigateHandler(data: INodeNavigationData, contexts: IExecutionContextProvider<INodeNavigationData>): Promise<void> {}
}

export function parseNodeParentId(nodeId: string): string {
  const parentId = nodeId.slice(0, nodeId.lastIndexOf('/'));

  if (parentId === 'database:/') {
    return ROOT_NODE_PATH;
  }

  return parentId;
}
