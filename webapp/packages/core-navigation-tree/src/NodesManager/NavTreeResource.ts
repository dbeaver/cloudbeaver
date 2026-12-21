/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { AppAuthService, UserInfoResource } from '@cloudbeaver/core-authentication';
import { readActiveUser } from '@cloudbeaver/core-authentication/Effect/state/ActiveUserQuery.js';
import { ExecutionContext, Executor, ExecutorInterrupter, type IExecutor, type ISyncContextLoader, SyncExecutor } from '@cloudbeaver/core-executor';
import { getProjectNodeId, type ProjectInfoResource } from '@cloudbeaver/core-projects';
import {
  CachedMapAllKey,
  CachedResourceParamKey,
  type ResourceKey,
  resourceKeyList,
  type ResourceKeyList,
  type ResourceKeySimple,
  ResourceKeyUtils,
} from '@cloudbeaver/core-resource';
import { observeSessionReadiness } from '@cloudbeaver/core-root/Effect/state/sessionReadiness.js';
import type { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { getPathParent, isUndefined } from '@cloudbeaver/core-utils';
import { Effect } from 'effect';

import { type NavigationFilterEditor, NavigationFilterSubmission } from '../Navigation/compatibility/NavigationFilterSubmission.js';
import type { NavigationListingDirectory } from '../Navigation/compatibility/NavigationListingDirectory.js';
import type { ScopedNavigationBranch } from '../Navigation/compatibility/ScopedNavigationBranch.js';
import { toLegacyNavigationEntity } from '../Navigation/compatibility/toLegacyNavigationEntity.js';
import { navigationParentPaths } from '../Navigation/compatibility/navigationParentPaths.js';
import type { NavigationEntity } from '../Navigation/state/NavigationSnapshot.js';
import type { NavigationNodeRef } from '../Navigation/domain/NavigationIdentity.js';
import { NavigationCommandAcknowledgementUnknown } from '../Navigation/domain/errors/NavigationCommandAcknowledgementUnknown.js';
import type { NavigationDeleteOutcome } from '../Navigation/domain/NavigationCommands.js';
import { NavigationStateError } from '../Navigation/state/errors/NavigationStateError.js';
import { navigationNode } from '../Navigation/state/NavigationKey.js';
import { navigationBindings, type NavigationBindings } from '../Navigation/state/navigationBindings.js';
import { navigationWritePending } from '../Navigation/state/navigationWriteActivity.js';
import { type INavigationCommandExecution, runNavigationCommand } from '../Navigation/state/runNavigationCommand.js';
import type { NavTreeSettingsService } from '../NavTreeSettingsService.js';
import type { NavNode } from './EntityTypes.js';
import { isProjectNode } from './isProjectNode.js';
import { ROOT_NODE_PATH } from './navigationNodeLabels.js';
import { NodeManagerUtils } from './NodeManagerUtils.js';

export interface INavNodeMoveData {
  key: ResourceKey<string>;
  target: string;
}

export interface INavNodeRenameData {
  projectId?: string;
  nodeId: string;
  newNodeId: string;
}

export const verifiedNavigationListingContext: ISyncContextLoader<NavigationNodeRef | undefined, ResourceKey<string>> = () => undefined;

export class NavTreeResource {
  private readonly detailSelections = new WeakMap<NavigationListingDirectory, Set<string>>();
  private disposeSubscriptions?: () => void;
  private disposed = false;
  readonly beforeLoad = new Executor<ResourceKey<string>>();
  readonly onDataOutdated = new SyncExecutor<ResourceKey<string>>();
  readonly onItemUpdate = new SyncExecutor<ResourceKeySimple<string>>();
  readonly onItemDelete = new SyncExecutor<ResourceKeySimple<string>>();
  readonly onNodesDeleted = new SyncExecutor<ResourceKeySimple<string>>();
  readonly onNodeRefresh: IExecutor<string>;
  readonly onNodeRename: IExecutor<INavNodeRenameData>;
  readonly onNodeMove: IExecutor<INavNodeMoveData>;

  async admitVerifiedListing(node: NavigationNodeRef): Promise<boolean> {
    const context = new ExecutionContext<ResourceKey<string>>(node.uri);
    context.addContextCreators([[verifiedNavigationListingContext, () => node]]);

    await this.beforeLoad.execute(node.uri, context);

    return !ExecutorInterrupter.isInterrupted(context);
  }

  get childrenLimit(): number {
    return this.navTreeSettingsService.childrenLimit;
  }

  captureBranchSession(): () => boolean {
    const session = this.effects.application.current;

    return () => session?.active === true;
  }

  get listingDirectory(): NavigationListingDirectory | undefined {
    const session = this.effects.application.current;

    return session?.active ? session.registry.get(navigationBindings)?.listings : undefined;
  }

  /** Current accepted metadata for an imperative action, without keeping a query alive. */
  readonly getNode = (nodePath: string): NavNode | undefined => toLegacyNavigationEntity(this.getEntity(nodePath));

  getNodeParents(nodePath: string): string[] {
    const session = this.effects.applicationIfInitialized?.current;
    const state = session?.active ? session.registry.get(navigationBindings)?.state : undefined;
    const snapshot = state && session?.registry.get(state.entitiesByUri);

    return navigationParentPaths(nodePath, path => snapshot?.get(path));
  }

  private getEntity(nodePath: string): NavigationEntity | null {
    const session = this.effects.applicationIfInitialized?.current;
    const navigation = session?.active ? session.registry.get(navigationBindings) : null;

    return session && navigation ? session.registry.get(navigation.state.entityByUri(nodePath)) : null;
  }

  async readFullName(nodePath: string): Promise<string> {
    const session = this.effects.application.current;
    const navigation = session?.active ? session.registry.get(navigationBindings) : null;

    if (!session || !navigation) {
      throw new NavigationStateError({ reason: 'Superseded', nodePath });
    }

    const { state } = navigation;
    const entity = state.findCurrentEntity(nodePath);

    if (entity?.fullName && !entity.fullName.stale) {
      return entity.fullName.value ?? '';
    }

    const selection = { withDetails: false, withFilters: false };
    const resolve = entity ? Effect.succeed(entity.ref) : state.resolveUri(nodePath, selection);
    const view = await Effect.runPromise(session.run(Effect.flatMap(resolve, node => state.readSnapshot({ _tag: 'FullName', node }))));

    if (!session.active) {
      throw new NavigationStateError({ reason: 'Superseded', nodePath });
    }

    return view.entities[0]?.fullName?.value ?? '';
  }

  async readNodeAncestry(paths: readonly string[]): Promise<Array<{ node: NavNode; ancestors: NavNode[]; parentPaths: string[] }>> {
    if (!paths.length) {
      return [];
    }

    const session = this.effects.application.current;
    const navigation = session?.active ? session.registry.get(navigationBindings) : null;

    if (!session || !navigation) {
      throw new NavigationStateError({ reason: 'Superseded', nodePath: paths[0]! });
    }

    return await Effect.runPromise(
      session.run(
        Effect.forEach(paths, nodePath =>
          Effect.gen(function* readNodeAncestry() {
            const root = navigation.root?.uri === nodePath ? navigation.root : navigation.providerRootFor(nodePath);
            const view = yield* navigation.state.readAncestry(root?.uri === nodePath ? root : nodePath);
            const node = toLegacyNavigationEntity(view.entities[0]);

            if (!session.active || !navigation.state.canOperate(view.record.key.node)) {
              return yield* new NavigationStateError({ reason: 'Superseded', nodePath });
            }

            if (!node || !('ancestors' in view.record)) {
              return yield* new NavigationStateError({ reason: 'InvalidResponse', nodePath });
            }

            const ancestors = view.entities.slice(1).flatMap(entity => {
              const parent = toLegacyNavigationEntity(entity);

              return parent ? [parent] : [];
            });

            return { node, ancestors, parentPaths: view.record.ancestors.map(ref => ref.uri).reverse() };
          }),
        ),
      ),
    );
  }

  async readRevealPath(nodePath: string): Promise<{ readonly path: readonly string[]; readonly isCurrent: () => boolean } | null> {
    const session = this.effects.application.current;
    const navigation = session?.active ? session.registry.get(navigationBindings) : null;

    if (!session || !navigation) {
      return null;
    }

    const isCurrent = () => session.active;

    try {
      const path = nodePath === ROOT_NODE_PATH ? [] : await Effect.runPromise(session.run(navigation.state.readRevealPath(nodePath)));

      return isCurrent() ? { path, isCurrent } : null;
    } catch (error) {
      if (!isCurrent() || (error instanceof NavigationStateError && error.reason === 'Superseded')) {
        return null;
      }

      throw error;
    }
  }

  async refreshContainingListing(nodePath: string): Promise<void> {
    const parent = this.getEntity(nodePath)?.parent?.value;
    const branch = parent && this.getNavigationBranch(parent.uri);

    // The listing owns this row. Refresh it without opening the row's own branch.
    if (branch?.active) {
      await branch.refresh();
    } else {
      this.markOutdated(nodePath);
    }
  }

  async openNavigationBranch(nodePath: string, isCurrent: () => boolean, retry: boolean, owner: symbol): Promise<boolean> {
    if (!isCurrent()) {
      throw new NavigationStateError({ reason: 'Superseded', nodePath });
    }

    const limit = this.childrenLimit;

    const session = this.effects.application.current;
    const navigation = session?.active ? session.registry.get(navigationBindings) : null;

    if (!session || !navigation) {
      throw new NavigationStateError({ reason: 'Superseded', nodePath });
    }

    const node = toLegacyNavigationEntity(session.registry.get(navigation.state.entityByUri(nodePath)));
    const projectId = isProjectNode(node) ? node?.projectId : undefined;
    const project = projectId && nodePath === getProjectNodeId(projectId) ? navigation.projectPartition(projectId) : null;
    const provider = navigation.providerRootFor(nodePath);
    let target: NavigationNodeRef | string;

    if (nodePath === navigation.root?.uri) {
      target = navigation.root;
    } else if (project) {
      target = navigationNode(project, nodePath);
    } else if (provider) {
      target = nodePath === provider.uri ? provider : nodePath;
    } else if (NodeManagerUtils.isDatabaseObject(nodePath)) {
      target = nodePath;
    } else {
      return false;
    }

    const directory = navigation.listings;
    const withDetails = this.detailSelections.get(directory)?.has(nodePath) ?? false;

    let generation: number | null = null;
    let offset = 0;

    return await directory.open({
      session,
      target,
      limit,
      withDetails,
      owner,
      retry,
      isCurrent,
      beforeAdopt: async () => {},
      publish: window => {
        if (!session.active) {
          return;
        }

        const view = window?.view;

        if (!window || !view) {
          this.onItemUpdate.execute(nodePath);
          return;
        }

        if (
          view.generation === null ||
          view.stale ||
          view.waiting ||
          view.failure ||
          (generation === view.generation && offset === view.contiguousOffset)
        ) {
          return;
        }

        generation = view.generation;
        offset = view.contiguousOffset;

        if (directory.get(nodePath) === window) {
          this.onItemUpdate.execute(nodePath);
        }
      },
    });
  }

  getNavigationBranch(nodePath: string): ScopedNavigationBranch | undefined {
    return this.listingDirectory?.get(nodePath);
  }

  releaseNavigationBranch(nodePath?: string, includeDescendants = true, keep?: (path: string) => boolean, owner?: symbol): void {
    this.listingDirectory?.release(nodePath, includeDescendants, keep, owner);
  }

  clear(): void {
    const directory = this.listingDirectory;

    if (directory) {
      directory.release();
      this.detailSelections.delete(directory);
    }
  }

  markOutdated(key: ResourceKey<string> = CachedResourceParamKey): void {
    const session = this.effects.application.current;
    const navigation = session?.active ? session.registry.get(navigationBindings) : null;

    if (navigation) {
      Effect.runSync(
        navigation.state.invalidatePaths(
          path => key === CachedMapAllKey || key === CachedResourceParamKey || ResourceKeyUtils.some(key, value => value === path),
        ),
      );
    }

    this.onDataOutdated.execute(key);
  }

  get(key: string): string[] | undefined {
    return this.getNavigationBranch(key)?.view?.display.map(item => item.node.uri);
  }

  has(key: ResourceKeySimple<string>): boolean {
    return ResourceKeyUtils.every(key, path => this.getNavigationBranch(path)?.active === true);
  }

  isLoaded(path: string): boolean {
    return this.getNavigationBranch(path)?.view?.generation != null;
  }

  isOutdated(key: ResourceKeySimple<string>): boolean {
    return ResourceKeyUtils.some(key, path => this.getNavigationBranch(path)?.view?.stale !== false);
  }

  isWritePending(): boolean {
    const session = this.effects.applicationIfInitialized?.current;

    return !!session?.active && session.registry.get(navigationWritePending);
  }

  constructor(
    private readonly navTreeSettingsService: NavTreeSettingsService,
    private readonly userInfoResource: UserInfoResource,
    private readonly projectInfoResource: ProjectInfoResource,
    private readonly appAuthService: AppAuthService,
    private readonly effects: EffectCompatibilityBootstrap,
  ) {
    this.onNodeRename = new Executor();
    this.onNodeMove = new Executor();

    this.onNodeRefresh = new Executor<string>(null, (a, b) => a === b);
  }

  register(): void {
    if (this.disposed || this.disposeSubscriptions) {
      return;
    }

    const markOutdated = () => {
      if (!this.disposed) {
        this.markOutdated(CachedMapAllKey);
      }
    };

    const userChanged = () => {
      if (!this.disposed) {
        this.clear();
      }
    };

    const project = this.projectInfoResource.onDataOutdated;
    const stopReadiness = observeSessionReadiness(this.effects.application, { invalidated: markOutdated });
    const user = this.userInfoResource.onDataOutdated;
    const userChange = this.userInfoResource.onUserChange;

    this.disposeSubscriptions = () => {
      project.removeHandler(markOutdated);
      stopReadiness();
      user.removeHandler(markOutdated);
      userChange.removeHandler(userChanged);
    };

    try {
      project.addHandler(markOutdated);
      user.addHandler(markOutdated);
      userChange.addHandler(userChanged);
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  dispose(): void {
    this.disposed = true;
    const dispose = this.disposeSubscriptions;
    this.disposeSubscriptions = undefined;
    dispose?.();
  }

  private performCommand<T, E>(
    key: ResourceKeySimple<string>,
    update: (context: INavigationCommandExecution) => Effect.Effect<T, E>,
  ): Promise<T | undefined> {
    const session = this.effects.application.current;
    const nodePath = ResourceKeyUtils.toArray(key)[0] ?? ROOT_NODE_PATH;

    const admission = Effect.gen({ self: this }, function* admitNavigationCommand() {
      if (!session?.active) {
        return false;
      }

      yield* readActiveUser(session);

      if (!session.active || !this.appAuthService.authenticated) {
        return false;
      }

      const context = yield* Effect.tryPromise({ try: () => this.beforeLoad.execute(key), catch: error => error });

      return !ExecutorInterrupter.isInterrupted(context);
    });

    return runNavigationCommand(session, nodePath, admission, () => this.appAuthService.authenticated, update);
  }

  async refreshTree(navNodeId: string): Promise<void> {
    await this.refresh(navNodeId, 'Subtree');
  }

  async refreshNode(navNodeId: string): Promise<void> {
    await this.refresh(navNodeId, 'Node');
  }

  private async refresh(navNodeId: string, breadth: 'Node' | 'Subtree'): Promise<void> {
    await this.performCommand(navNodeId, ({ navigation, checkCurrent }) =>
      Effect.gen({ self: this }, function* refreshNode() {
        const node = yield* resolveCommandNode(navigation, navNodeId);
        yield* checkCurrent;
        const command = breadth === 'Subtree' ? navigation.commands.refreshSubtree : navigation.commands.refreshNode;
        const outcome = yield* command(node);
        yield* checkCurrent;
        this.onDataOutdated.execute(breadth === 'Subtree' ? resourceKeyList(this.getNestedChildren(navNodeId)) : navNodeId);

        if (outcome._tag === 'Uncertain') {
          return yield* new NavigationCommandAcknowledgementUnknown({ operation: breadth === 'Subtree' ? 'RefreshSubtree' : 'RefreshNode' });
        }

        yield* Effect.tryPromise({ try: () => this.onNodeRefresh.execute(navNodeId), catch: error => error });
      }),
    );
  }

  markTreeOutdated(navNodeId: ResourceKeySimple<string>): void {
    const roots = ResourceKeyUtils.toArray(navNodeId);
    const descendants = new Set(this.getNestedChildren(navNodeId));
    const matches = (uri: string) => descendants.has(uri) || roots.some(root => root === ROOT_NODE_PATH || uri.startsWith(`${root}/`));
    const session = this.effects.application.current;
    const navigation = session?.active ? session.registry.get(navigationBindings) : null;

    if (navigation) {
      Effect.runSync(navigation.state.invalidatePaths(matches));
    }

    this.onDataOutdated.execute(resourceKeyList([...new Set([...descendants, ...(navigation?.listings.paths() ?? [])].filter(matches))]));
  }

  setDetails(keyObject: ResourceKeySimple<string>, state: boolean): void {
    const directory = this.listingDirectory;

    if (!directory) {
      return;
    }

    const selections = this.detailSelections.get(directory) ?? new Set<string>();
    this.detailSelections.set(directory, selections);
    const list = resourceKeyList(ResourceKeyUtils.mapArray(keyObject, key => this.getNestedChildren(key)).flat());

    for (const path of list) {
      if (state) {
        selections.add(path);
      } else {
        selections.delete(path);
      }
    }
  }

  async deleteNode(key: ResourceKeySimple<string>): Promise<void> {
    const nodePaths = ResourceKeyUtils.toArray(key);

    await this.performCommand(key, ({ navigation, checkCurrent }) =>
      Effect.gen({ self: this }, function* deleteNodes() {
        const subjects = yield* Effect.forEach(nodePaths, navigation.state.resolveSubject);
        const affectedPaths = new Map(nodePaths.map(path => [path, this.getNestedChildren(path)]));
        const outcomes: NavigationDeleteOutcome[] = [];
        const publish = Effect.matchEffect(checkCurrent, {
          onFailure: () => Effect.void,
          onSuccess: () =>
            Effect.sync(() => {
              this.publishDeletion(
                outcomes.flatMap(outcome =>
                  outcome._tag === 'Acknowledged' ? (affectedPaths.get(outcome.subject.node.uri) ?? [outcome.subject.node.uri]) : [],
                ),
              );

              const parents = outcomes.flatMap(({ subject }) => (subject.parent ? [subject.parent.uri] : []));
              this.onDataOutdated.execute(resourceKeyList([...new Set([...nodePaths, ...parents])]));
            }),
        });

        const result = yield* navigation.commands
          .deleteSequentially(subjects, outcome => {
            outcomes.push(outcome);
          })
          .pipe(Effect.ensuring(publish));

        if (result._tag === 'Uncertain') {
          return yield* new NavigationCommandAcknowledgementUnknown({ operation: 'Delete' });
        }
      }),
    );
  }

  async moveTo(key: ResourceKeySimple<string>, target: string): Promise<void> {
    await this.performCommand(ResourceKeyUtils.join(key, target), ({ navigation, checkCurrent }) =>
      Effect.gen({ self: this }, function* moveNodes() {
        const subjects = yield* Effect.forEach(ResourceKeyUtils.toArray(key), navigation.state.resolveSubject);
        const destination = yield* resolveCommandNode(navigation, target);
        const refs = [...subjects.flatMap(({ node, parent }) => (parent ? [node, parent] : [node])), destination];
        yield* navigation.commands.move({ subjects, target: destination });
        yield* checkCurrent;
        const affected = resourceKeyList([...new Set(refs.map(ref => ref.uri))]);
        this.onDataOutdated.execute(affected);
        this.onItemUpdate.execute(ResourceKeyUtils.join(target, key));
        yield* Effect.tryPromise({ try: () => this.onNodeMove.execute({ key, target }), catch: error => error });
      }),
    );
  }

  captureFilter(nodePath: string): NavigationFilterEditor {
    const session = this.effects.application.current;
    const navigation = session?.active ? session.registry.get(navigationBindings) : null;

    if (!session || !navigation) {
      throw new NavigationStateError({ reason: 'Superseded', nodePath });
    }

    const originalNode = session.registry.get(navigation.state.entityByUri(nodePath))?.ref;
    const isCurrent = () => session.active && (!originalNode || navigation.state.canOperate(originalNode));
    const assertCurrent = () => {
      if (!isCurrent()) {
        throw new NavigationStateError({ reason: 'Superseded', nodePath });
      }
    };

    return {
      read: async signal => {
        assertCurrent();
        const filter = await Effect.runPromise(navigation.readFilterFresh(nodePath), { signal });
        assertCurrent();

        return filter == null ? undefined : { include: filter.include?.slice(), exclude: filter.exclude?.slice() };
      },
      prepare: (include, exclude) =>
        new NavigationFilterSubmission(
          nodePath,
          navigation,
          isCurrent,
          async () => {
            this.markOutdated(nodePath);
            assertCurrent();
            await this.onNodeRefresh.execute(nodePath);
          },
          include?.slice(),
          exclude?.slice(),
        ),
    };
  }

  async setFilter(nodePath: string, include?: string[], exclude?: string[]): Promise<void> {
    await this.captureFilter(nodePath).prepare(include, exclude).submit();
  }

  async changeName(node: NavNode, name: string): Promise<string> {
    const parentId = node.parentId;

    if (isUndefined(parentId)) {
      throw new Error("Root node can't be renamed");
    }

    const newNodeId = await this.performCommand(ResourceKeyUtils.join(node.uri, parentId), ({ navigation, checkCurrent }) =>
      Effect.gen({ self: this }, function* renameNode() {
        const subject = yield* navigation.state.resolveSubject(node.uri);

        if (subject.parent?.uri !== parentId) {
          return yield* new NavigationStateError({ reason: 'Superseded', nodePath: node.uri });
        }

        const outcome = yield* navigation.commands.rename({ subject, newName: name });
        yield* checkCurrent;
        this.onDataOutdated.execute(resourceKeyList([parentId, node.uri]));

        if (outcome._tag === 'Uncertain') {
          return yield* new NavigationCommandAcknowledgementUnknown({ operation: 'Rename' });
        }

        yield* Effect.tryPromise({
          try: () => this.onNodeRename.execute({ projectId: node.projectId, nodeId: node.uri, newNodeId: outcome.acknowledgement }),
          catch: error => error,
        });

        return outcome.acknowledgement;
      }),
    );

    return newNodeId ?? node.uri;
  }

  moveSync(from: string, to: string): void {
    const toParent = getPathParent(to);
    const fromParent = getPathParent(from);

    this.deleteInNode(fromParent, [from]);

    this.markOutdated(resourceKeyList([toParent, fromParent]));
  }

  deleteInNode(key: string, value: string[]): void;
  deleteInNode(key: ResourceKeyList<string>, value: string[][]): void;
  deleteInNode(keyObject: ResourceKeySimple<string>, valueObject: string[] | string[][]): void;
  deleteInNode(keyObject: ResourceKeySimple<string>, valueObject: string[] | string[][]): void {
    const deletedKeys: string[] = [];

    ResourceKeyUtils.forEach(keyObject, (_key, i) => {
      const values = i === -1 ? (valueObject as string[]) : (valueObject as string[][])[i]!;
      deletedKeys.push(...values);
    });

    this.publishDeletion(this.getNestedChildren(resourceKeyList(deletedKeys)));
    this.markOutdated(keyObject);
    this.onItemUpdate.execute(keyObject);
  }

  delete(key: ResourceKeySimple<string>): void {
    const items = resourceKeyList(this.getNestedChildren(key));
    this.evictBranches(items);
    this.onDataOutdated.execute(items);
  }

  private publishDeletion(paths: readonly string[]): void {
    const items = resourceKeyList([...new Set(paths)]);

    if (!items.length) {
      return;
    }

    this.evictBranches(items);
    this.onNodesDeleted.execute(items);
  }

  private evictBranches(items: ResourceKeyList<string>): void {
    if (items.length === 0) {
      return;
    }

    const directory = this.listingDirectory;
    const selections = directory && this.detailSelections.get(directory);

    for (const path of items) {
      directory?.release(path);
      selections?.delete(path);
    }

    this.onItemDelete.execute(items);
  }

  getNestedChildren(navNode: ResourceKeySimple<string>): string[] {
    const links = new Map<string, string[]>();

    const session = this.effects.applicationIfInitialized?.current;
    const state = session?.active ? session.registry.get(navigationBindings)?.state : undefined;
    const entities = state && session?.registry.get(state.snapshot).entities;

    for (const entity of Object.values(entities ?? {})) {
      const parent = entity.parent?.value?.uri;

      if (parent !== undefined) {
        const children = links.get(parent) ?? [];
        children.push(entity.ref.uri);
        links.set(parent, children);
      }
    }

    const paths = new Set(ResourceKeyUtils.toArray(navNode));

    for (const path of paths) {
      for (const child of links.get(path) ?? []) {
        paths.add(child);
      }
    }

    return [...paths];
  }
}

function resolveCommandNode(navigation: NavigationBindings, uri: string) {
  const exactRoot = uri === navigation.root?.uri ? navigation.root : navigation.providerRootFor(uri);

  return exactRoot?.uri === uri ? Effect.succeed(exactRoot) : navigation.state.resolveUri(uri, { withDetails: false, withFilters: false });
}
