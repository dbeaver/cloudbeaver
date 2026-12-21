/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, autorun, computed, createAtom, observable, runInAction } from 'mobx';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  useSessionNotifications,
  getComputed,
  type IFolderExplorerContext,
  useExecutor,
  useObjectRef,
  useObservableRef,
  useUserData,
} from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { ExecutorInterrupter, type ISyncExecutor, SyncExecutor } from '@cloudbeaver/core-executor';
import { EObjectFeature, type NavNode, NavTreeResource, type ScopedNavigationBranch } from '@cloudbeaver/core-navigation-tree';

import { useActiveProjects } from '@cloudbeaver/core-projects';
import { ResourceKeyUtils } from '@cloudbeaver/core-resource';
import type { IDNDData } from '@cloudbeaver/core-ui';
import { type ILoadableState, MetadataMap, isArraysEqual } from '@cloudbeaver/core-utils';

import type { useNavigationNodes } from '../../NodesManager/useNavigationNodes.js';
import { useNavigationSnapshotReader } from '../../NodesManager/useNavigationSnapshotReader.js';
import { ElementsTreeService } from './ElementsTreeService.js';
import type { IElementsTreeAction } from './IElementsTreeAction.js';
import type { INavTreeNodeInfo } from './INavTreeNodeInfo.js';
import type { NavigationNodeRendererComponent } from './NavigationNodeComponent.js';
import { transformNodeInfo } from './transformNodeInfo.js';

export interface IElementsTreeCustomRenderer {
  readonly matches: (nodeId: string) => boolean;
  readonly Component: NavigationNodeRendererComponent;
}

export type IElementsTreeCustomNodeInfo = (nodeId: string, info: INavTreeNodeInfo) => INavTreeNodeInfo;

export interface IElementsTreeNodeExpandedInfo {
  expanded: boolean;
  expandable?: boolean;
}

export type IElementsTreeNodeExpandInfoGetter = (tree: IElementsTree, nodeId: string, state: ITreeNodeState) => IElementsTreeNodeExpandedInfo | null;

export type IElementsTreeFilter = (
  tree: IElementsTree,
  filter: string,
  node: NavNode,
  children: string[],
  state: MetadataMap<string, ITreeNodeState>,
) => string[];

export interface ITreeNodeState {
  selected: boolean;
  expanded: boolean;
  showInFilter: boolean;
}

interface IElementsTreeUserState {
  nodeState: Array<[string, ITreeNodeState]>;
  filter: string;
}

export interface IElementsTreeSettings {
  filter: boolean;
  filterAll: boolean;
  saveExpanded: boolean;
  saveFilter: boolean;
  showFolderExplorerPath: boolean;
  configurable: boolean;
  projects: boolean;
  objectsDescription: boolean;
  showTableContents: boolean;
}

export interface IElementsTreeOptions {
  settings?: IElementsTreeSettings;
  disabled?: boolean;
  filters?: IElementsTreeFilter[];
  renderers?: IElementsTreeCustomRenderer[];
  nodeInfoTransformers?: IElementsTreeCustomNodeInfo[];
  expandStateGetters?: IElementsTreeNodeExpandInfoGetter[];
  /** Allows to pass external state. It can be used to manipulate a tree state from the outside or to store it in an external state */
  localState?: MetadataMap<string, ITreeNodeState>;
  getChildren: (id: string) => string[] | undefined;
  getListing?: (id: string) => ScopedNavigationBranch | undefined;
  loadChildren: (id: string, manual: boolean, isCurrent?: () => boolean) => Promise<boolean>;
  onBranchClosed?: (nodeId?: string) => void;
  onFilter?: (value: string) => Promise<void> | void;
  onSelect?: (node: NavNode, state: boolean) => Promise<void> | void;
  onExpand?: (node: NavNode, state: boolean) => Promise<void> | void;
  onOpen?: (node: NavNode, folder: boolean) => Promise<void> | void;
  onClick?: (node: NavNode) => Promise<void> | void;
  isGroup?: (node: NavNode) => boolean;
  customSelect?: (node: NavNode, multiple: boolean, nested: boolean) => Promise<void> | void;
  beforeSelect?: (node: NavNode, multiple: boolean, nested: boolean) => Promise<void> | void;
  customSelectReset?: () => Promise<void> | void;
}

interface IOptions extends IElementsTreeOptions {
  baseRoot: string;
  root: string;
  folderExplorer: IFolderExplorerContext;
  nodes: ReturnType<typeof useNavigationNodes>;
}

interface IActiveDragObservation {
  readonly getSnapshot: () => readonly IDNDData[];
  readonly subscribe: (listener: () => void) => () => void;
}

export interface IElementsTree extends ILoadableState {
  actions: ISyncExecutor<IElementsTreeAction>;
  settings?: IElementsTreeSettings;
  baseRoot: string;
  root: string;
  readonly filtering: boolean;
  readonly filter: string;
  disabled: boolean;
  activeDnDData: IDNDData[];
  readonly activeDragObservation?: IActiveDragObservation;
  nodeInfoTransformers: IElementsTreeCustomNodeInfo[];
  renderers: IElementsTreeCustomRenderer[];
  state: MetadataMap<string, ITreeNodeState>;
  userData: IElementsTreeUserState;

  getTransformedNodeInfo(node: NavNode): INavTreeNodeInfo;
  getNode: (nodeId: string) => NavNode | undefined;
  getNodeState: (nodeId: string) => ITreeNodeState;
  isNodeExpanded: (nodeId: string, ignoreFilter?: boolean) => boolean;
  isNodeExpandable: (nodeId: string) => boolean;
  isNodeLeaf: (node: NavNode) => boolean;
  getExpanded: () => string[];
  getSelected: () => string[];
  isNodeSelected: (nodeId: string) => boolean;
  isNodeIndeterminateSelected: (nodeId: string) => boolean;
  getNodeChildren: (nodeId: string) => string[];
  getLoadedChildren: (nodeId: string) => string[] | undefined;
  getListing: (nodeId: string) => ScopedNavigationBranch | undefined;
  isGroup?: (node: NavNode) => boolean;
  setFilter: (value: string) => Promise<void>;
  select: (node: NavNode, multiple: boolean, nested: boolean) => Promise<void>;
  resetSelection(): Promise<void>;
  setDnDData: (data: IDNDData, dragging: boolean) => void;
  open: (node: NavNode, path: string[], leaf: boolean) => Promise<void>;
  click: (node: NavNode, path: string[], leaf: boolean) => Promise<void>;
  expand: (node: NavNode, state: boolean) => Promise<void>;
  focus: (nodeId: string) => void;
  show: (nodeId: string, parents: string[], isCurrent?: () => boolean) => Promise<void>;
  refresh: (nodeId: string) => Promise<void>;
  collapse: (nodeId?: string) => void;
  loadPath: (path: string[], lastNode?: string, isCurrent?: () => boolean) => Promise<string | undefined>;
}

function useTreeContributions<T>(items: T[] = []): T[] {
  const [previous, setPrevious] = useState(items);

  if (!isArraysEqual(previous, items, Object.is, true)) {
    setPrevious(items);
    return items;
  }

  return previous;
}

export function useElementsTree(options: IOptions): IElementsTree {
  const activeProjects = useActiveProjects();
  const notificationService = useSessionNotifications();
  const navTreeResource = useService(NavTreeResource);
  const actionReader = useObjectRef({ navigation: useNavigationSnapshotReader() });
  const { nodes } = options;
  const elementsTreeService = useService(ElementsTreeService);

  const [localTreeNodesState] = useState(
    () =>
      new MetadataMap<string, ITreeNodeState>(() => ({
        selected: false,
        expanded: false,
        showInFilter: false,
      })),
  );

  options = useObjectRef(options);
  options.nodeInfoTransformers = useTreeContributions(options.nodeInfoTransformers);
  options.renderers = useTreeContributions(options.renderers);
  options.filters = useTreeContributions(options.filters);
  options.expandStateGetters = useTreeContributions(options.expandStateGetters);
  const state = options.localState || localTreeNodesState;

  async function handleLoadChildren(id: string, manual: boolean, isCurrent = () => true): Promise<boolean> {
    if (!isCurrent()) {
      return false;
    }

    try {
      const context = await elementsTreeService.onLoad.execute({ nodeId: id, manual });

      if (!isCurrent() || ExecutorInterrupter.isInterrupted(context)) {
        return false;
      }

      const loaded = await options.loadChildren(id, manual, isCurrent);

      return isCurrent() && loaded;
    } catch (exception: any) {
      if (isCurrent()) {
        notificationService.logException(exception);
      }

      return false;
    }
  }

  const [loadingNodes] = useState(() => observable.map(new Map<string, Promise<void>>(), { deep: false }));

  const functionsRef = useObjectRef({
    async loadTree(nodeId: string, isCurrent: () => boolean = () => true) {
      await Promise.all(loadingNodes.values());

      if (!isCurrent()) {
        return;
      }

      const path = options.folderExplorer.state.fullPath;
      const preloadedRoot = path.length === 1 && nodeId === path[0] ? nodeId : await elementsTree.loadPath(path, undefined, isCurrent);

      if (!isCurrent()) {
        return;
      }

      if (preloadedRoot !== options.folderExplorer.state.folder) {
        if (preloadedRoot === undefined) {
          options.folderExplorer.open([], options.baseRoot);
        } else {
          this.exitNodeFolder(preloadedRoot);
        }

        return;
      }

      await this.loadNodes([nodeId], isCurrent);
    },

    async loadNodes(nodes: string[], isCurrent: () => boolean) {
      const promises = [];

      for (const nodeId of nodes) {
        if (!isCurrent()) {
          break;
        }

        const promise = this.loadNode(nodeId, isCurrent).finally(() => {
          if (loadingNodes.get(nodeId) === promise) {
            loadingNodes.delete(nodeId);
          }
        });

        loadingNodes.set(nodeId, promise);

        promises.push(promise);
      }

      await Promise.all(promises);
    },

    async loadNode(nodeId: string, isCurrent: () => boolean) {
      const expanded = elementsTree.isNodeExpanded(nodeId, true);

      if (!expanded && nodeId !== options.root) {
        if (!elementsTree.isNodeExpandable(nodeId) && options.getListing?.(nodeId)?.active) {
          options.onBranchClosed?.(nodeId);
        }

        return;
      }

      const loaded = await handleLoadChildren(nodeId, false, isCurrent);

      if (!isCurrent()) {
        return;
      }

      if (!loaded) {
        if (expanded) {
          elementsTree.collapse(nodeId);
        }

        return;
      }

      await this.loadNodes(options.getChildren(nodeId) ?? [], isCurrent);
    },

    exitNodeFolder(nodeId: string) {
      runInAction(() => {
        const folderExplorer = options.folderExplorer;

        if (folderExplorer.state.fullPath.length === 1 || nodeId === options.baseRoot) {
          return;
        }

        const pathIndex = folderExplorer.state.fullPath.indexOf(nodeId);

        if (pathIndex >= 0) {
          folderExplorer.open(folderExplorer.state.fullPath.slice(0, pathIndex - 1), folderExplorer.state.fullPath[pathIndex - 1]!);
        }
      });
    },

    getNestedChildren(nodeId: string): string[] {
      const nestedChildren: string[] = [];
      const prevChildren = elementsTree.getNodeChildren(nodeId);
      nestedChildren.push(...prevChildren);

      while (prevChildren.length) {
        const nodeKey = prevChildren.shift()!;
        const children = elementsTree.getNodeChildren(nodeKey);
        prevChildren.push(...children);
        nestedChildren.push(...children);
      }

      return nestedChildren;
    },

    async resetSelection() {
      const { navigation } = actionReader;

      for (const [id, nodeState] of state) {
        if (!navigation.isCurrent()) {
          return;
        }

        if (nodeState.selected) {
          nodeState.selected = false;

          if (options.onSelect) {
            const node = navigation.getNode(id);

            if (node) {
              await options.onSelect(node, false);
            }
          }
        }
      }
    },

    async clearSelection(nodeId: string) {
      const { navigation } = actionReader;
      const node = navigation.getNode(nodeId);

      const ignore = node && options.isGroup?.(node) ? this.getNestedChildren(nodeId) : [];

      for (const [id, nodeState] of state) {
        if (!navigation.isCurrent()) {
          return;
        }

        if (nodeState.selected && id !== nodeId && !ignore.includes(id)) {
          nodeState.selected = false;

          if (options.onSelect) {
            const node = navigation.getNode(id);

            if (node) {
              await options.onSelect(node, false);
            }
          }
        }
      }
    },
    async setSelection(nodeId: string, selected: boolean): Promise<void> {
      const node = actionReader.navigation.getNode(nodeId);

      if (!node) {
        return;
      }

      const treeNodeState = state.get(nodeId);
      const selectionState = elementsTree.isNodeSelected(nodeId);

      if (selectionState === selected) {
        return;
      }

      if (options.isGroup?.(node)) {
        const children = elementsTree.getNodeChildren(nodeId);

        for (const child of children) {
          await this.setSelection(child, selected);
        }

        if (children.length === 0) {
          return;
        }
      } else {
        treeNodeState.selected = selected;
      }

      await options.onSelect?.(node, selected);
    },
  });

  const userData = useUserData<IElementsTreeUserState>(
    `elements-tree-${options.baseRoot}`,
    () =>
      observable<IElementsTreeUserState>({
        nodeState: [],
        filter: '',
      }),
    async data => {
      runInAction(() => {
        if (!options.settings?.saveFilter) {
          data.filter = '';
        }

        if (options.settings?.saveExpanded) {
          state.sync(data.nodeState);
        } else {
          state.unSync();
          state.clear();
        }
      });

      try {
        await functionsRef.loadTree(options.root);
      } catch {}
    },
    data => typeof data === 'object' && typeof data.filter === 'string' && Array.isArray(data.nodeState),
  );

  useEffect(
    () =>
      autorun(() => {
        if (options.settings?.saveExpanded) {
          runInAction(() => {
            userData.nodeState = Array.from(state);
            state.sync(userData.nodeState);
          });
        } else {
          state.unSync();
        }
      }),
    [state, userData, options.settings],
  );

  const [activeDrags] = useState(createActiveDragList);
  const elementsTree = useObservableRef<IElementsTree & { nodes: typeof nodes }>(
    () => ({
      actions: new SyncExecutor(),
      activeDragObservation: activeDrags.observation,
      get activeDnDData() {
        return activeDrags.readCompatibility();
      },
      set activeDnDData(data) {
        activeDrags.replace(data);
      },
      get filter(): string {
        return this.userData.filter;
      },
      get filtering(): boolean {
        return this.filter !== '';
      },
      isLoading(): boolean {
        return loadingNodes.size > 0;
      },
      isLoaded(): boolean {
        return this.getNode(this.root) !== undefined;
      },
      isOutdated(): boolean {
        return this.nodes.isOutdated(this.root);
      },
      getNodeState(nodeId: string) {
        return this.state.get(nodeId);
      },
      getNode(nodeId: string) {
        return this.nodes.getNode(nodeId);
      },
      getTransformedNodeInfo(node: NavNode): INavTreeNodeInfo {
        return transformNodeInfo(node, this.nodeInfoTransformers);
      },
      isNodeExpanded(nodeId: string, ignoreFilter?: boolean): boolean {
        if (nodeId === this.root) {
          return true;
        }

        if (this.filtering && this.settings?.filterAll && !ignoreFilter) {
          return this.getNodeChildren(nodeId).length > 0;
        }

        const nodeState = this.getNodeState(nodeId);
        const expanded = nodeState.expanded || nodeState.showInFilter;

        if (!expanded && options.expandStateGetters?.length) {
          return options.expandStateGetters
            .map(getExpandState => getExpandState(this, nodeId, nodeState))
            .filter(stateInfo => stateInfo !== null)
            .some(stateInfo => stateInfo?.expanded);
        }

        return expanded;
      },
      isNodeExpandable(nodeId: string): boolean {
        if (nodeId === this.root) {
          return false;
        }

        if (options.expandStateGetters?.length) {
          const nodeState = this.getNodeState(nodeId);

          return options.expandStateGetters
            .map(getExpandState => getExpandState(this, nodeId, nodeState))
            .filter(stateInfo => stateInfo !== null)
            .every(stateInfo => stateInfo?.expandable !== false);
        }

        return true;
      },
      isNodeLeaf(node: NavNode): boolean {
        const children = this.getLoadedChildren(node.uri);
        const view = this.getListing(node.uri)?.view;
        const empty = children?.length === 0 && view?.complete && !view.stale && !view.waiting && !view.failure;

        return (
          (!this.settings?.showTableContents &&
            node.objectFeatures.includes(EObjectFeature.entity) &&
            !node.objectFeatures.includes(EObjectFeature.keyValue)) ||
          !node.hasChildren ||
          empty === true
        );
      },
      getExpanded(): string[] {
        return Array.from(this.state)
          .filter(([, state]) => state.expanded)
          .map(([key]) => key);
      },
      getSelected(): string[] {
        return Array.from(this.state)
          .filter(([, state]) => state.selected)
          .map(([key]) => key);
      },
      isNodeSelected(nodeId: string): boolean {
        const node = this.getNode(nodeId);

        if (node && elementsTree.isGroup?.(node)) {
          const children = this.getNodeChildren(nodeId);

          if (children.length > 0) {
            return children.every(child => this.isNodeSelected(child));
          }

          return false;
        }

        return this.getNodeState(nodeId).selected;
      },
      isNodeIndeterminateSelected(nodeId: string): boolean {
        if (this.isNodeSelected(nodeId)) {
          return false;
        }

        const node = this.getNode(nodeId);

        if (node && elementsTree.isGroup?.(node)) {
          const children = this.getLoadedChildren(nodeId) ?? [];

          if (children.length > 0) {
            return children.some(child => this.isNodeSelected(child) || this.isNodeIndeterminateSelected(child));
          }

          return false;
        }

        return false;
      },
      getNodeChildren(nodeId: string): string[] {
        const node = this.getNode(nodeId);
        const children = this.getLoadedChildren(nodeId) ?? [];

        if (!node) {
          return []; // Maybe filter should accept nodeId, so we be able to apply filters to empty node
        }

        return (options.filters || []).reduce((children, filter) => filter(elementsTree, elementsTree.filter, node, children, this.state), children);
      },
      async setFilter(value: string) {
        runInAction(() => {
          this.userData.filter = value;

          for (const nodeState of this.state.values()) {
            nodeState.showInFilter = false;
          }
        });

        await options.onFilter?.(value);
      },
      collapse(nodeId?: string) {
        if (nodeId !== undefined) {
          if (!this.isNodeExpandable(nodeId)) {
            return;
          }

          const treeNodeState = this.state.get(nodeId);

          treeNodeState.expanded = false;
          treeNodeState.showInFilter = false;
          options.onBranchClosed?.(nodeId);

          return;
        }

        for (const state of this.state.values()) {
          state.expanded = false;
          state.showInFilter = false;
        }

        options.onBranchClosed?.();
      },
      async refresh(nodeId: string): Promise<void> {
        try {
          await navTreeResource.refreshNode(nodeId);
        } catch (exception: any) {
          notificationService.logException(exception, 'app_navigationTree_refresh_error');
        }
      },
      focus(nodeId: string): void {
        this.actions.execute({ type: 'focus', nodeId });
      },
      async show(nodeId: string, path: string[], isCurrent = () => true): Promise<void> {
        const { navigation } = actionReader;
        const rootIndex = path.indexOf(this.baseRoot);

        if (!navigation.isCurrent() || !isCurrent() || rootIndex < 0) {
          return;
        }

        const branchPath = path.slice(rootIndex);
        const preloaded = await this.loadPath(branchPath, nodeId, isCurrent);

        if (!isCurrent() || !navigation.isCurrent()) {
          return;
        }

        const node = preloaded === nodeId ? navigation.getNode(nodeId) : undefined;

        if (!node) {
          notificationService.logError({
            title: 'app_navigationTree_node_not_found',
            message: nodeId,
          });
        } else {
          runInAction(() => {
            for (const parent of branchPath) {
              const state = this.getNodeState(parent);
              state.expanded = true;
            }

            this.select(node, false, false);

            if (isCurrent()) {
              this.actions.execute({ type: 'show', nodeId });
            }
          });

          if (isCurrent()) {
            await functionsRef.loadTree(this.baseRoot, isCurrent);
          }
        }
      },
      async click(node: NavNode) {
        await options.onClick?.(node);
      },
      async open(node: NavNode) {
        await options.onOpen?.(node, false);
      },
      async expand(node: NavNode, state: boolean) {
        if (!this.isNodeExpandable(node.uri) || (state && this.isNodeLeaf(node))) {
          return;
        }

        const treeNodeState = this.state.get(node.uri);

        try {
          if (state || (this.filtering && !treeNodeState.showInFilter)) {
            state = await handleLoadChildren(node.uri, true);
          }

          if (this.filtering) {
            treeNodeState.showInFilter = !treeNodeState.showInFilter && state;

            if (!treeNodeState.showInFilter) {
              const nested = functionsRef.getNestedChildren(node.uri);

              for (const nodeId of nested) {
                const treeNodeState = this.state.get(nodeId);
                treeNodeState.showInFilter = false;
              }
            }
          } else {
            await options.onExpand?.(node, state);
            // The branch can settle before React commits the next metadata snapshot.
            const children = this.getNode(node.uri) ? this.getNodeChildren(node.uri) : (this.getLoadedChildren(node.uri) ?? []);
            treeNodeState.expanded = state && children.length > 0;
          }

          if (state) {
            await functionsRef.loadTree(node.uri);
          }

          if (!treeNodeState.expanded && !treeNodeState.showInFilter) {
            options.onBranchClosed?.(node.uri);
          }
        } catch {
          treeNodeState.expanded = false;

          if (this.filtering) {
            treeNodeState.showInFilter = false;
          }
        }
      },
      async select(node: NavNode, multiple: boolean, nested: boolean) {
        if (options.customSelect) {
          await options.customSelect(node, multiple, nested);
          return;
        }

        if (options.beforeSelect) {
          await options.beforeSelect(node, multiple, nested);
        }

        const selected = this.isNodeSelected(node.uri);

        if (!multiple) {
          await functionsRef.clearSelection(node.uri);

          if (selected) {
            return;
          }
        }

        await functionsRef.setSelection(node.uri, !selected);
      },
      async resetSelection(): Promise<void> {
        if (options.customSelectReset) {
          await options.customSelectReset();
          return;
        }

        await functionsRef.resetSelection();
      },
      async loadPath(path: string[], lastNode?: string, isCurrent = () => true): Promise<string | undefined> {
        let lastLoadedNode: string | undefined;

        for (const [index, nodeId] of path.entries()) {
          if (!isCurrent()) {
            return;
          }

          const loaded = await handleLoadChildren(nodeId, false, isCurrent);

          if (!loaded) {
            return lastLoadedNode;
          }

          lastLoadedNode = nodeId;

          const next = path[index + 1] ?? lastNode;
          const branch = next ? options.getListing?.(nodeId) : undefined;

          if (branch && next && !(await branch.findChild(next, isCurrent))) {
            return lastLoadedNode;
          }
        }

        if (lastNode !== undefined && lastLoadedNode !== undefined && options.getChildren(lastLoadedNode)?.includes(lastNode)) {
          return lastNode;
        }

        return lastLoadedNode;
      },
      setDnDData(data: IDNDData, dragging: boolean) {
        activeDrags.set(data, dragging);
      },
    }),
    {
      state: observable.ref,
      settings: observable.ref,
      isGroup: observable.ref,
      disabled: observable.ref,
      root: observable.ref,
      filter: computed,
      filtering: computed,
      renderers: observable.ref,
      nodeInfoTransformers: observable.ref,
      baseRoot: observable.ref,
      collapse: action.bound,
      userData: observable.ref,
      nodes: observable.ref,
      getLoadedChildren: observable.ref,
      getListing: observable.ref,
    },
    {
      state,
      isGroup: options.isGroup,
      disabled: options.disabled,
      root: options.root,
      settings: options.settings,
      baseRoot: options.baseRoot,
      renderers: options.renderers,
      nodeInfoTransformers: options.nodeInfoTransformers,
      userData,
      nodes,
      getLoadedChildren: options.getChildren,
      getListing: options.getListing ?? noListing,
    },
    ['isLoaded'],
  );

  const reload = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const root = options.root;
  useEffect(() => {
    functionsRef.loadTree(root).catch(() => ({}));
    return () => clearTimeout(reload.current);
  }, [functionsRef, root]);

  const loadTreeThreshold = useCallback(() => {
    clearTimeout(reload.current);
    reload.current = setTimeout(() => {
      functionsRef.loadTree(root).catch(() => ({}));
    }, 500);
  }, [functionsRef, root]);

  useExecutor({
    executor: navTreeResource.onDataOutdated,
    postHandlers: [loadTreeThreshold],
  });

  // TODO: trigger nav tree sync (navigationTreeProjectsExpandStateGetter is returning new state)
  //       we want to have abstraction
  const lastProjects = useRef(activeProjects);
  useEffect(() => {
    if (lastProjects.current !== activeProjects) {
      lastProjects.current = activeProjects;
      loadTreeThreshold();
    }
  }, [activeProjects, loadTreeThreshold]);

  useExecutor({
    executor: navTreeResource.onNodesDeleted,
    handlers: [
      function deleteNodeState(key) {
        runInAction(() => {
          if (!options.settings?.saveExpanded) {
            ResourceKeyUtils.forEach(key, key => {
              state.delete(key);
            });
          }
        });
      },
    ],
  });

  useExecutor({
    executor: navTreeResource.onItemUpdate,
    handlers: [
      function exitFolder(key) {
        ResourceKeyUtils.forEach(key, key => {
          const children = options.getChildren(key);

          if (!children) {
            functionsRef.exitNodeFolder(key);
          } else if (options.getListing?.(key)?.active && (key === options.baseRoot || !elementsTree.isNodeExpandable(key))) {
            loadTreeThreshold();
          }
        });
      },
    ],
  });

  useExecutor({
    executor: navTreeResource.onItemDelete,
    handlers: [
      function collapseDeletedTree(key) {
        ResourceKeyUtils.forEach(key, path => {
          elementsTree.collapse(path);
          functionsRef.exitNodeFolder(path);
        });
      },
    ],
  });

  // sync settings
  const filterDisabled = getComputed(() => !options.settings?.filter && elementsTree.filtering);

  useEffect(() => {
    if (filterDisabled) {
      elementsTree.setFilter('');
    }
  });

  return elementsTree;
}

function createActiveDragList() {
  let entries: IDNDData[] = [];
  const listeners = new Set<() => void>();
  const legacyChanges = createAtom('Navigation active drags');

  function replace(next: IDNDData[]) {
    if (next === entries) {
      return;
    }

    entries = next;
    legacyChanges.reportChanged();

    for (const listener of [...listeners]) {
      if (listeners.has(listener)) {
        listener();
      }
    }
  }

  const observation: IActiveDragObservation = {
    getSnapshot: () => entries,
    subscribe(listener) {
      const notify = () => listener();
      listeners.add(notify);

      return () => listeners.delete(notify);
    },
  };

  return {
    observation,
    readCompatibility() {
      legacyChanges.reportObserved();
      return entries;
    },
    replace,
    set(data: IDNDData, dragging: boolean) {
      if (entries.includes(data) !== dragging) {
        replace(dragging ? [...entries, data] : entries.filter(entry => entry !== data));
      }
    },
  };
}

function noListing(): undefined {
  return undefined;
}
