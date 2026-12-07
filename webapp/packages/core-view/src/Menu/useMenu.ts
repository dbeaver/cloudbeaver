/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { computed, observable } from 'mobx';
import { useMemo, useSyncExternalStore } from 'react';

import { useObservableRef } from '@cloudbeaver/core-blocks';
import type { IDataContext } from '@cloudbeaver/core-data-context';
import { type IServiceProvider, useService } from '@cloudbeaver/core-di';
import { flat, type ILoadableState } from '@cloudbeaver/core-utils';

import type { IMenu } from './IMenu.js';
import type { IMenuHandler, IMenuObservation } from './IMenuHandler.js';
import type { MenuCreatorItem } from './IMenuItemsCreator.js';
import type { IMenuItem } from './MenuItem/IMenuItem.js';
import { MenuService } from './MenuService.js';
import { useMenuContext } from './useMenuContext.js';
import type { IMenuActionItem } from './MenuItem/IMenuActionItem.js';

type MenuObservation = IMenuObservation | readonly IMenuObservation[];

export interface IMenuData {
  menu: IMenu;
  handler: IMenuHandler | null;
  context: IDataContext;
  loaders: ILoadableState[];
  itemCreators: MenuCreatorItem[];
  items: IMenuItem[];
  filterAction: IMenuActionItem | undefined;
  readonly observation?: MenuObservation;
  readonly binding?: IMenuBinding;
}

interface IMenuOptions {
  menu: IMenu;
  context?: IDataContext;
  filterAction?: IMenuActionItem;
  observation?: MenuObservation;
}

export function useMenu(options: IMenuOptions): IMenuData {
  const menuService = useService(MenuService);

  return useMenuWith(menuService, options);
}

export type MenuReader = Pick<MenuService, 'getObservations' | 'getHandler' | 'getMenuItemCreators' | 'getMenu' | 'getMenuItemLoaders'>;

export interface IMenuBinding {
  readonly provider: IServiceProvider;
  readonly reader: MenuReader & Pick<MenuService, 'createActionItem'>;
  readonly loaderExpiry?: { readonly expired: boolean };
}

export function useMenuWith(menuService: MenuReader, options: IMenuOptions): IMenuData {
  return useMenuFrom(menuService, options);
}

export function useBoundMenu(binding: IMenuBinding, options: IMenuOptions): IMenuData {
  return useMenuFrom(binding.reader, options, binding);
}

function useMenuFrom(menuService: MenuReader, options: IMenuOptions, binding?: IMenuBinding): IMenuData {
  const context = useMenuContext(options.menu, options.context);

  const { menu, filterAction, observation } = options;
  const inputs = useObservableRef({ menu, context, filterAction }, { menu: observable.ref, context: observable.ref, filterAction: observable.ref });
  const source = useMemo(() => observeMenu(menuService, menu, inputs, observation, binding), [menuService, menu, inputs, observation, binding]);

  return useSyncExternalStore(source.subscribe, source.getSnapshot, source.getSnapshot);
}

type MenuInputs = Pick<IMenuData, 'menu' | 'context' | 'filterAction'>;

function observeMenu(menuService: MenuReader, menu: IMenu, inputs: MenuInputs, observation?: MenuObservation, binding?: IMenuBinding) {
  const local = observation && 'subscribe' in observation ? [observation] : (observation ?? []);
  const observations = [...new Set([...menuService.getObservations(menu), ...local])];
  let snapshot: readonly unknown[] = [];
  let data = createMenuData(menuService, inputs, observation, binding);

  return {
    getSnapshot: () => {
      const current = observations.map(source => source.getSnapshot());

      if (snapshot.length !== current.length || current.some((value, index) => !Object.is(value, snapshot[index]))) {
        snapshot = current;
        data = createMenuData(menuService, inputs, observation, binding);
      }

      return data;
    },
    subscribe: (listener: () => void) => {
      const releases = observations.map(source => source.subscribe(listener));

      return () => {
        for (const release of releases) {
          release();
        }
      };
    },
  };
}

function createMenuData(menuService: MenuReader, inputs: MenuInputs, observation?: MenuObservation, binding?: IMenuBinding): IMenuData {
  const handler = computed(() => menuService.getHandler(inputs.context));
  const itemCreators = computed(() => menuService.getMenuItemCreators(inputs.context));
  const items = computed(() => menuService.getMenu(inputs.context, itemCreators.get()).filter(item => item !== inputs.filterAction));
  const loaders = computed(() =>
    [
      ...menuService.getMenuItemLoaders(inputs.context, itemCreators.get()),
      ...flat([handler.get()?.getLoader?.(inputs.context, inputs.menu)]),
    ].filter((item): item is ILoadableState => !!item),
  );

  const data: IMenuData = {
    observation,
    get menu() {
      return inputs.menu;
    },
    get context() {
      return inputs.context;
    },
    get filterAction() {
      return inputs.filterAction;
    },
    get loaders() {
      return loaders.get();
    },
    get itemCreators() {
      return itemCreators.get();
    },
    get items() {
      return items.get();
    },
    get handler() {
      return handler.get();
    },
  };

  if (binding) {
    Object.assign(data, { binding });
  }

  return data;
}
