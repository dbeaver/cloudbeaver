/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AtomRef } from 'effect/reactivity';
import { action, extendObservable, isObservable, makeObservable, observable, remove, runInAction, toJS } from 'mobx';

import { AdministrationScreenService } from '@cloudbeaver/core-administration';
import { AppAuthService, UserInfoResource } from '@cloudbeaver/core-authentication';
import { NotificationService } from '@cloudbeaver/core-events';
import { type ISyncExecutor, SyncExecutor } from '@cloudbeaver/core-executor';
import { ProjectsService } from '@cloudbeaver/core-projects';
import { resourceKeyList, type ResourceKeySimple, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { StorageService } from '@cloudbeaver/core-storage';
import { MetadataMap, TempMap } from '@cloudbeaver/core-utils';
import { ACTION_OPEN_IN_TAB, type IActiveView, View } from '@cloudbeaver/core-view';
import { PlaceholderContainer } from '@cloudbeaver/core-blocks';
import { reorderArray } from '@dbeaver/js-helpers';

import type { ITab, ITabMetadata } from './ITab.js';
import { TabHandler, type TabHandlerEvent, type TabHandlerOptions, type TabSyncHandlerEvent } from './TabHandler.js';
import { type ITabNavigationContext, TabNavigationContext } from './TabNavigationContext.js';

interface INavigatorHistory {
  history: string[];
  currentId: string | null;
}

interface TabsState {
  tabs: string[];
}

interface IActiveTabHandler {
  readonly tab: ITab;
  readonly handler: TabHandler | undefined;
}

interface ITabRestoreEntry {
  readonly tab: ITab | undefined;
  readonly metadata: ITabMetadata;
}

const MULTI_PROJECTS = '@://multi_projects//';

const NAVIGATION_TABS_BASE_KEY = 'navigation_tabs';
const NAVIGATION_TAB_MAP_KEY = `${NAVIGATION_TABS_BASE_KEY}_tab_map`;

export class NavigationTabsService extends View<ITab> {
  get usesExplicitPersistence(): boolean {
    return this.retainOwnedSettings !== undefined;
  }

  get currentTab(): ITab | undefined {
    if (this.currentTabId) {
      return this.getTab(this.currentTabId);
    }

    return undefined;
  }

  get currentTabId(): string | null {
    if (this.history.currentId !== null && this.tabIdList.includes(this.history.currentId)) {
      return this.history.currentId;
    }

    return null;
  }

  get tabIdList(): string[] {
    return this.userTabsState.tabs.filter(tabId => {
      const tab = this.tabsMap.get(tabId);
      return (
        tab &&
        this.getTabMetadata(tab.id).restored &&
        tab.userId === this.userInfoResource.getId() &&
        (tab.projectId === null || this.projectsService.activeProjects.some(project => project.id === tab.projectId))
      );
    });
  }

  get history(): INavigatorHistory {
    const projectId = this.historyKey();

    if (this.tempHistoryState) {
      if (!this.tempHistoryState.has(projectId)) {
        this.tempHistoryState.set(projectId, observable({ history: [], currentId: null }));
      }

      return this.tempHistoryState.get(projectId)!;
    }

    return this.getNativeHistory(projectId);
  }

  get userTabsState(): TabsState {
    const userId = this.userInfoResource.getId();

    if (!this.state.has(userId)) {
      this.state.set(userId, {
        tabs: [],
      });

      this.orderChanges.update(revision => revision + 1);
    }

    return this.state.get(userId)!;
  }

  readonly navigationTabContext: () => ITabNavigationContext;
  readonly onTabSelect: ISyncExecutor<ITab>;
  readonly onTabClose: ISyncExecutor<ITab | undefined>;
  readonly onInit: ISyncExecutor<boolean>;
  readonly onStateUpdate: ISyncExecutor;
  readonly welcomeContainer: PlaceholderContainer;

  private readonly handlers = AtomRef.make<ReadonlyMap<string, TabHandler>>(new Map());
  private activeTabHandler: IActiveTabHandler | null = null;
  private readonly tabChanges = AtomRef.make(0);
  private readonly tabRecordRevisions = new WeakMap<ITab, number>();
  private readonly historyChanges = AtomRef.make(0);
  private readonly orderChanges = AtomRef.make(0);
  private readonly viewChanges = AtomRef.make(0);
  private readonly retiredHandlers = new Set<string>();
  private readonly tabsMap: Map<string, ITab>;
  private readonly state: Map<string, TabsState>;
  private readonly historyState: Map<string, INavigatorHistory>;
  private readonly tempHistoryState?: TempMap<string, INavigatorHistory>;
  private readonly pendingHistory = new Map<string, INavigatorHistory>();
  private historyTimer?: ReturnType<typeof setTimeout>;
  private readonly metadata?: MetadataMap<string, ITabMetadata>;
  private readonly restoreEntries = new Map<string, ITabRestoreEntry>();
  private readonly releaseRegistrations: Array<() => void | Promise<void>> = [];
  private retirement?: Promise<void>;

  constructor(
    private readonly notificationService: NotificationService,
    private readonly storageService: StorageService,
    private readonly userInfoResource: UserInfoResource,
    private readonly projectsService: ProjectsService,
    private readonly administrationScreenService: AdministrationScreenService,
    private readonly appAuthService: AppAuthService,
    private readonly retainOwnedSettings?: StorageService['retainObservedSettings'],
  ) {
    super();

    this.tabsMap = retainOwnedSettings ? new Map() : observable.map();
    this.state = retainOwnedSettings ? new Map() : observable.map();
    this.historyState = retainOwnedSettings ? new Map() : observable.map();
    this.welcomeContainer = new PlaceholderContainer();

    this.onTabSelect = new SyncExecutor();
    this.onTabClose = new SyncExecutor();
    this.onInit = new SyncExecutor();
    this.onStateUpdate = new SyncExecutor();

    if (!retainOwnedSettings) {
      this.metadata = new MetadataMap<string, ITabMetadata>(() => ({ restored: false }));
      this.tempHistoryState = new TempMap(this.historyState, () => this.historyChanges.update(revision => revision + 1));
    }

    this.navigationTabContext = (): ITabNavigationContext => new TabNavigationContext(this, this.userInfoResource);
    this.registerAction(ACTION_OPEN_IN_TAB);

    makeObservable<NavigationTabsService, 'unloadTabs'>(this, {
      openTab: action,
      selectTab: action,
      closeTab: action,
      reorderTab: action,
      registerTabHandler: action,
      retireTabHandler: action,
      updateHandlerState: action,
      unloadTabs: action,
      closeTabSilent: action,
    });

    try {
      this.registerPersistence();
      const onUserChange = this.unloadTabs.bind(this);

      this.releaseRegistrations.push(() => this.userInfoResource.onUserChange.removeHandler(onUserChange));
      this.userInfoResource.onUserChange.addHandler(onUserChange);
      this.releaseRegistrations.push(() => this.storageService.onStorageChange.removeNext(this.onStateUpdate));
      this.storageService.onStorageChange.next(
        this.onStateUpdate,
        () => {},
        () => !this.retirement,
      );
    } catch (error) {
      void this.retire().catch(cleanupError => this.notificationService.logException(cleanupError, 'Navigation tabs cleanup failed'));
      throw error;
    }
  }

  retire(): Promise<void> {
    if (this.retirement) {
      return this.retirement;
    }

    const { promise, resolve, reject } = Promise.withResolvers<void>();
    this.retirement = promise;
    clearTimeout(this.historyTimer);
    this.historyTimer = undefined;
    this.pendingHistory.clear();

    const pending = this.releaseRegistrations
      .splice(0)
      .reverse()
      .map(release => {
        try {
          return release();
        } catch (error) {
          return Promise.reject(error);
        }
      });

    void Promise.allSettled(pending).then(results => {
      const failures = results.flatMap(result => (result.status === 'rejected' ? [result.reason] : []));

      if (failures.length > 0) {
        reject(new AggregateError(failures, 'Navigation tabs cleanup failed'));
      } else {
        resolve();
      }
    });

    return promise;
  }

  private registerPersistence(): void {
    const retain: StorageService['retainObservedSettings'] =
      this.retainOwnedSettings ?? ((id, store, _subscribe, defaults, remap) => this.storageService.retainSettings(id, store, defaults, remap));

    const releaseTabMap = retain(
      NAVIGATION_TAB_MAP_KEY,
      this.tabsMap,
      listener => this.tabChanges.subscribe(listener),
      () => new Map(),
      map => {
        for (const [key, value] of Array.from(map.entries())) {
          if (
            typeof value.id !== 'string' ||
            typeof value.handlerId !== 'string' ||
            typeof value.userId !== 'string' ||
            !['object', 'string'].includes(typeof value.projectId)
          ) {
            map.delete(key);
          } else if (this.retainOwnedSettings) {
            map.set(key, this.createTabRecord(value));
          }
        }

        return map;
      },
      {
        snapshot: () => snapshotMap(this.tabsMap, snapshotTab),
        onApplied: () => {
          for (const [id, entry] of this.restoreEntries) {
            if (this.tabsMap.get(id) !== entry.tab) {
              this.restoreEntries.delete(id);
            }
          }
        },
      },
    );

    this.releaseRegistrations.push(releaseTabMap);

    const releaseHistory = retain(
      `${NAVIGATION_TABS_BASE_KEY}_history`,
      this.historyState,
      listener => this.historyChanges.subscribe(listener),
      () => new Map(),
      map => {
        for (const [key, value] of Array.from(map.entries())) {
          if (!['object', 'string'].includes(typeof value.currentId) || !Array.isArray(value.history)) {
            map.delete(key);
          }
        }

        return map;
      },
      {
        snapshot: () => snapshotMap(this.historyState, history => ({ ...history, history: history.history.slice() })),
      },
    );

    this.releaseRegistrations.push(releaseHistory);

    const releaseState = retain(
      NAVIGATION_TABS_BASE_KEY,
      this.state,
      listener => this.orderChanges.subscribe(listener),
      () => new Map(),
      map => {
        for (const [key, value] of Array.from(map.entries())) {
          if (!Array.isArray(value.tabs)) {
            map.delete(key);
          }
        }

        return map;
      },
      {
        snapshot: () => snapshotMap(this.state, state => ({ ...state, tabs: state.tabs.slice() })),
      },
    );

    this.releaseRegistrations.push(releaseState);
  }

  getTabMetadata(tabId: string): ITabMetadata {
    if (this.metadata) {
      return this.metadata.get(tabId);
    }

    const tab = this.tabsMap.get(tabId);
    let entry = this.restoreEntries.get(tabId);

    if (!entry || entry.tab !== tab) {
      let restored = false;
      const changed = () => {
        if (this.restoreEntries.get(tabId)?.metadata === metadata && this.tabsMap.get(tabId) === tab) {
          this.markViewChanged();
        }
      };

      const metadata: ITabMetadata = {
        get restored() {
          return restored;
        },
        set restored(value) {
          if (restored !== value) {
            restored = value;
            changed();
          }
        },
      };

      entry = { tab, metadata };
      this.restoreEntries.set(tabId, entry);
    }

    return entry.metadata;
  }

  readonly subscribeTabView = (listener: () => void): (() => void) => {
    const tabSources = [this.tabChanges, this.orderChanges, this.historyChanges, this.viewChanges];
    const releases = tabSources.map(source => source.subscribe(listener));
    releases.push(this.projectsService.subscribeActiveProjects(listener));

    const sources = [
      this.storageService.onSettingsHydrated,
      this.userInfoResource.onSessionRetired,
      this.userInfoResource.onUserChange,
      this.userInfoResource.onDataUpdate,
    ];

    for (const source of sources) {
      source.addHandler(listener);
    }

    return () => {
      for (const source of sources) {
        source.removeHandler(listener);
      }

      for (const release of releases) {
        release();
      }
    };
  };

  readonly subscribeTabRecords = (listener: () => void): (() => void) => {
    const release = this.tabChanges.subscribe(listener);
    const { onSettingsHydrated } = this.storageService;
    const onHydrated = (key: string) => {
      if (key === NAVIGATION_TAB_MAP_KEY) {
        listener();
      }
    };

    onSettingsHydrated.addHandler(onHydrated);

    return () => {
      onSettingsHydrated.removeHandler(onHydrated);
      release();
    };
  };

  createTabRecord<T>(tab: ITab<T>): ITab<T> {
    if (this.usesExplicitPersistence && this.getTabHandlerSnapshot(tab.handlerId)?.draftObservation === 'explicit') {
      return observable(tab, { handlerState: observable.ref });
    }

    return observable(tab);
  }

  openTab(tab: ITab, isSelected?: boolean): void {
    this.tabsMap.set(tab.id, tab);
    this.tabChanges.update(revision => revision + 1);
    this.userTabsState.tabs.push(tab.id);
    this.orderChanges.update(revision => revision + 1);
    const metadata = this.getTabMetadata(tab.id);
    metadata.restored = true;

    if (isSelected) {
      this.selectTab(tab.id);
    }
  }

  selectTab(tabId: string | null, skipHandlers?: boolean): void {
    if (tabId === null) {
      const history = this.history;

      if (history.currentId !== null) {
        history.currentId = null;
        this.markHistoryChanged(history);
      }

      return;
    }

    if (!this.userTabsState.tabs.includes(tabId) || !this.tabIdList.includes(tabId)) {
      return;
    }

    const tab = this.tabsMap.get(tabId);

    if (!tab) {
      return;
    }

    const history = this.history;

    if (history.currentId !== tabId) {
      history.history = history.history.filter(id => id !== tabId);
      history.history.unshift(tabId);
      history.currentId = tabId;
      this.markHistoryChanged(history);
      this.onTabSelect.execute(tab);
    }

    if (!skipHandlers) {
      this.callHandlerCallback(tab, handler => handler.onSelect);
    }
  }

  async closeTab(tabId: string, skipHandlers?: boolean): Promise<void> {
    if (this.retirement || !this.userTabsState.tabs.includes(tabId)) {
      return;
    }

    const tab = this.tabsMap.get(tabId);

    if (tab && !skipHandlers) {
      const handler = this.getTabHandlerSnapshot(tab.handlerId);
      const current = () => this.isCurrentTabHandler(tab, handler) && this.userTabsState.tabs.includes(tabId);

      if (!current()) {
        return;
      }

      if (handler) {
        const state = await handler.canClose?.(tab);

        if (state === false || !current()) {
          return;
        }
      }

      await this.callHandlerCallback(tab, entry => entry.onClose);

      if (!current()) {
        return;
      }

      await this.callHandlerCallback(tab, entry => entry.onUnload);

      if (!current()) {
        return;
      }
    }

    this.closeTabSilent(tabId, skipHandlers);
  }

  closeTabSilent(key: ResourceKeySimple<string>, skipHandlers?: boolean): void {
    ResourceKeyUtils.forEach(key, tabId => {
      if (!this.userTabsState.tabs.includes(tabId)) {
        return;
      }

      const tab = this.tabsMap.get(tabId);

      if (tab) {
        this.onTabClose.execute(tab);

        const history = this.history;
        history.history = history.history.filter(id => id !== tabId);
        this.markHistoryChanged(history);
        this.tabsMap.delete(tabId);
        this.tabChanges.update(revision => revision + 1);
        this.metadata?.delete(tabId);
        this.restoreEntries.delete(tabId);
        this.userTabsState.tabs = this.userTabsState.tabs.filter(id => id !== tabId);
        this.orderChanges.update(revision => revision + 1);
        this.callHandlerSyncCallback(tab, handler => handler.onCloseSilent);
      }
    });

    const history = this.history;

    if (ResourceKeyUtils.isIntersect(key, history.currentId)) {
      let next: string | undefined;

      if (history.history.length > 0) {
        next = history.history.shift();
        this.markHistoryChanged(history);
      }

      this.selectTab(next ?? '', skipHandlers);
    }
  }

  reorderTab(tabId: string, target: { tabId: string; position: 'before' | 'after' }): void {
    const tabs = this.userTabsState.tabs;
    const result = reorderArray(tabs, tabId, { item: target.tabId, position: target.position });

    if (tabs === result) {
      return;
    }

    this.userTabsState.tabs = result;
    this.orderChanges.update(revision => revision + 1);
    this.onStateUpdate.execute();
  }

  getTabPosition(tabId: string): number {
    return this.userTabsState.tabs.indexOf(tabId);
  }

  private historyKey(): string {
    const projects = this.projectsService.activeProjects;

    return projects.length === 1 ? projects[0]!.id : MULTI_PROJECTS;
  }

  private markHistoryChanged(history: INavigatorHistory): void {
    if (this.historyState.get(this.historyKey()) === history) {
      this.historyChanges.update(revision => revision + 1);
    } else {
      this.viewChanges.update(revision => revision + 1);
    }
  }

  private getNativeHistory(projectId: string): INavigatorHistory {
    const current = this.pendingHistory.get(projectId) ?? this.historyState.get(projectId);

    if (current) {
      return current;
    }

    const history: INavigatorHistory = { history: [], currentId: null };

    if (!this.retirement) {
      this.pendingHistory.set(projectId, history);
      this.historyTimer ??= setTimeout(() => {
        this.historyTimer = undefined;

        for (const [id, pending] of this.pendingHistory) {
          this.historyState.set(id, pending);
        }

        this.pendingHistory.clear();
        this.historyChanges.update(revision => revision + 1);
      }, 0);
    }

    return history;
  }

  private markViewChanged(): void {
    this.viewChanges.update(revision => revision + 1);
  }

  registerTabHandler<TState>(options: TabHandlerOptions<TState>): TabHandler<TState> {
    const tabHandler = new TabHandler(options);
    this.retiredHandlers.delete(options.key);
    const handlers = new Map(this.handlers.value);
    handlers.set(options.key, tabHandler);
    this.handlers.set(handlers);

    return tabHandler;
  }

  retireTabHandler(handler: TabHandler): void {
    if (this.getTabHandlerSnapshot(handler.key) === handler) {
      this.retiredHandlers.add(handler.key);
      const handlers = new Map(this.handlers.value);
      handlers.delete(handler.key);
      this.handlers.set(handlers);
    }
  }

  batchTabUpdates(update: () => void): void {
    runInAction(update);
  }

  ownsTab(tab: ITab): boolean {
    return !this.retirement && this.tabsMap.get(tab.id) === tab;
  }

  getTabRecordRevision(tab: ITab): number | undefined {
    return this.ownsTab(tab) ? (this.tabRecordRevisions.get(tab) ?? 0) : undefined;
  }

  mutateTab<T>(tab: ITab<T>, mutate: (current: ITab<T>) => void): boolean {
    if (!this.ownsTab(tab)) {
      return false;
    }

    this.batchTabUpdates(() => {
      try {
        mutate(tab);
      } finally {
        if (this.ownsTab(tab)) {
          this.tabRecordRevisions.set(tab, (this.tabRecordRevisions.get(tab) ?? 0) + 1);
          this.tabChanges.update(revision => revision + 1);
        }
      }
    });

    return true;
  }

  updateHandlerState<T>(tabId: string, state: T): void {
    const tab = this.tabsMap.get(tabId);

    if (tab) {
      this.mutateTab(tab, current => {
        current.handlerState = state;
      });
    }
  }

  getView = (): IActiveView<ITab> | null => {
    const active = this.getActiveTabHandlerSnapshot();

    return active?.handler ? { context: active.tab, extensions: active.handler.extensions ?? [] } : null;
  };

  getTabHandler(handlerId: string): TabHandler | undefined {
    return this.getTabHandlerSnapshot(handlerId);
  }

  readonly getTabHandlerSnapshot = (handlerId: string): TabHandler | undefined => this.handlers.value.get(handlerId);

  readonly subscribeTabHandlers = (listener: () => void): (() => void) => this.handlers.subscribe(listener);

  readonly getActiveTabHandlerSnapshot = (): IActiveTabHandler | null => {
    const tab = this.currentTab;

    if (!tab) {
      this.activeTabHandler = null;
    } else {
      const handler = this.getTabHandlerSnapshot(tab.handlerId);

      if (this.activeTabHandler?.tab !== tab || this.activeTabHandler.handler !== handler) {
        this.activeTabHandler = { tab, handler };
      }
    }

    return this.activeTabHandler;
  };

  readonly subscribeActiveTabHandler = (listener: () => void): (() => void) => {
    let active = true;
    let queued = false;
    let previous = this.getActiveTabHandlerSnapshot();
    const invalidate = () => {
      if (!active || queued) {
        return;
      }

      queued = true;
      queueMicrotask(() => {
        queued = false;

        if (active) {
          const next = this.getActiveTabHandlerSnapshot();

          if (previous !== next) {
            previous = next;
            listener();
          }
        }
      });
    };

    const releaseTabs = this.subscribeTabView(invalidate);
    const releaseHandlers = this.subscribeTabHandlers(invalidate);

    return () => {
      active = false;
      releaseHandlers();
      releaseTabs();
    };
  };

  private isCurrentTabHandler(tab: ITab, handler: TabHandler | undefined): boolean {
    return (
      !this.retirement &&
      this.tabsMap.get(tab.id) === tab &&
      this.getTabHandlerSnapshot(tab.handlerId) === handler &&
      !this.retiredHandlers.has(tab.handlerId)
    );
  }

  getHandlerState<T>(tabId: string): T | undefined {
    const tab = this.getTab(tabId);

    if (!tab) {
      return;
    }

    return tab.handlerState;
  }

  getTab(tabId: string): ITab | undefined {
    return this.tabsMap.get(tabId);
  }

  findTab<S extends ITab>(predicate: (tab: ITab) => tab is S): S | null;
  findTab(predicate: (tab: ITab) => boolean): ITab | null;
  findTab(predicate: (tab: ITab) => boolean): ITab | null {
    for (const tab of this.tabsMap.values()) {
      if (this.getTabMetadata(tab.id).restored && tab.userId === this.userInfoResource.getId() && predicate(tab)) {
        return tab;
      }
    }

    return null;
  }

  findTabs(predicate: (tab: ITab) => boolean): Generator<ITab>;
  findTabs<S>(predicate: (tab: ITab) => tab is ITab<S>): Generator<ITab<S>>;
  *findTabs(predicate: (tab: ITab) => boolean): Generator<ITab> {
    for (const tab of this.tabsMap.values()) {
      if (this.getTabMetadata(tab.id).restored && tab.userId === this.userInfoResource.getId() && predicate(tab)) {
        yield tab;
      }
    }
  }

  async unloadTabs(): Promise<void> {
    if (this.retirement) {
      return;
    }

    const unloadHandlers: Promise<void>[] = [];

    runInAction(() => {
      this.onInit.execute(false);

      for (const tab of this.tabsMap.values()) {
        if (tab.userId !== this.userInfoResource.getId()) {
          const metadata = this.getTabMetadata(tab.id);

          if (metadata.restored) {
            metadata.restored = false;

            if (this.metadata) {
              this.markViewChanged();
            }

            unloadHandlers.push(this.callHandlerCallback(tab, handler => handler.onUnload));
          }
        }
      }
    });

    await Promise.all(unloadHandlers);
  }

  // must be executed with low priority, because this call runs many requests to backend and blocks others
  async restoreTabs(): Promise<void> {
    if (this.retirement || this.administrationScreenService.publicDisabled) {
      return;
    }

    if (!this.appAuthService.authenticated) {
      return;
    }

    const userTabsState = this.userTabsState;
    const failures = new Map<string, () => boolean>();

    for (const tabId of userTabsState.tabs) {
      if (this.retirement || this.userTabsState !== userTabsState) {
        return;
      }

      const tab = this.tabsMap.get(tabId);

      if (!tab) {
        failures.set(tabId, () => !this.tabsMap.has(tabId));
        continue;
      }

      await this.restoreTab(tab, userTabsState, failures);
    }

    if (this.retirement || this.userTabsState !== userTabsState) {
      return;
    }

    const invalidTabs = () =>
      Array.from(failures)
        .filter(([id, current]) => userTabsState.tabs.includes(id) && current())
        .map(([id]) => id);

    if (invalidTabs().length > 0) {
      this.notificationService.logError({ title: 'Some tabs cannot be restored properly', isSilent: true });
    }

    runInAction(() => {
      if (this.retirement || this.userTabsState !== userTabsState) {
        return;
      }

      this.closeTabSilent(resourceKeyList(invalidTabs()), true);

      if (this.history.currentId) {
        const tab = this.tabsMap.get(this.history.currentId);

        if (tab && !this.retiredHandlers.has(tab.handlerId)) {
          this.selectTab(this.history.currentId);
          this.onTabSelect.execute(tab);
        }
      }

      this.onInit.execute(true);
    });
  }

  private callHandlerSyncCallback(tab: ITab, selector: (handler: TabHandler) => TabSyncHandlerEvent | undefined) {
    const handler = this.getTabHandlerSnapshot(tab.handlerId);

    if (!handler) {
      return;
    }

    const callback = selector(handler);

    if (callback) {
      callback.call(handler, tab);
    }
  }

  private async callHandlerCallback(tab: ITab, selector: (handler: TabHandler) => TabHandlerEvent | undefined) {
    const handler = this.getTabHandlerSnapshot(tab.handlerId);

    if (!handler) {
      return;
    }

    const callback = selector(handler);

    if (callback) {
      await callback.call(handler, tab);
    }
  }

  private async restoreTab(tab: ITab, userTabsState: TabsState, failures: Map<string, () => boolean>): Promise<void> {
    if (this.retiredHandlers.has(tab.handlerId)) {
      return;
    }

    const metadata = this.getTabMetadata(tab.id);

    if (metadata.restored) {
      return;
    }

    let restoreFail = false;
    const handler = this.getTabHandlerSnapshot(tab.handlerId);
    const current = () => this.isCurrentTabHandler(tab, handler) && !metadata.restored;

    try {
      if (this.usesExplicitPersistence && handler?.draftObservation === 'explicit' && isObservable(tab.handlerState)) {
        if (!current()) {
          return;
        }

        this.mutateTab(tab, owned => {
          const draft = toJS(owned.handlerState);
          remove(owned, 'handlerState');
          extendObservable(owned, { handlerState: draft }, { handlerState: observable.ref });
        });

        if (!current() || this.userTabsState !== userTabsState) {
          return;
        }
      }

      if (!handler || (handler.onRestore && !(await handler.onRestore(tab)))) {
        restoreFail = true;
      }
    } catch {
      restoreFail = true;
    }

    if (this.userTabsState !== userTabsState || !current()) {
      return;
    }

    if (restoreFail) {
      failures.set(tab.id, current);
    } else {
      metadata.restored = true;

      if (this.metadata) {
        this.markViewChanged();
      }
    }
  }
}

function snapshotMap<T>(source: Map<string, T>, copy: (value: T) => T): Map<string, T> {
  return new Map(Array.from(source, ([key, value]) => [key, copy(value)]));
}

function snapshotTab(tab: ITab): ITab {
  const snapshot = toJS(observable(tab));
  const draft = snapshot.handlerState;

  if (draft && typeof draft === 'object' && draft === tab.handlerState) {
    snapshot.handlerState = toJS(observable(draft));
  } else if (draft && typeof draft === 'object' && !Array.isArray(draft)) {
    for (const [key, value] of Object.entries(draft)) {
      if (value === tab.handlerState?.[key] && (Array.isArray(value) || (value && Object.getPrototypeOf(value) === Object.prototype))) {
        draft[key] = toJS(observable(value));
      }
    }
  }

  return snapshot;
}
