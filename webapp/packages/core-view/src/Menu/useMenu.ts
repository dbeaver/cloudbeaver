/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { computed, observable } from 'mobx';
import { createContext, useContext, useMemo, useSyncExternalStore } from 'react';

import { useObservableRef } from '@cloudbeaver/core-blocks';
import type { IDataContext } from '@cloudbeaver/core-data-context';
import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { flat, type ILoadableState } from '@cloudbeaver/core-utils';

import type { IMenu } from './IMenu.js';
import type { IMenuHandler, IMenuObservation } from './IMenuHandler.js';
import type { MenuCreatorItem } from './IMenuItemsCreator.js';
import type { IMenuItem } from './MenuItem/IMenuItem.js';
import type { MenuService } from './MenuService.js';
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
  readonly binding: IMenuBinding;
}

interface IMenuOptions {
  menu: IMenu;
  context?: IDataContext;
  filterAction?: IMenuActionItem;
  observation?: MenuObservation;
}

export type MenuReader = Pick<
  MenuService,
  'getObservations' | 'getHandler' | 'getMenuItemCreators' | 'getMenu' | 'getMenuItemLoaders' | 'createActionItem'
>;

export interface IMenuBinding {
  readonly application: NonNullable<ReturnType<typeof useEffectApplicationSessionOwner>>;
  readonly reader: MenuReader;
  readonly loaderExpiry?: { readonly expired: boolean };
}

export const MenuBindingContext = createContext<IMenuBinding | null>(null);

export function useMenu(options: IMenuOptions): IMenuData {
  const binding = useContext(MenuBindingContext);

  if (!binding) {
    throw new Error('Menu presentation is unavailable');
  }

  return useBoundMenu(binding, options);
}

export function useBoundMenu(binding: IMenuBinding, options: IMenuOptions): IMenuData {
  const application = useEffectApplicationSessionOwner();

  if (binding.application !== application) {
    throw new Error('The menu belongs to another application');
  }

  const context = useMenuContext(options.menu, options.context);

  const { menu, filterAction, observation } = options;
  const inputs = useObservableRef({ menu, context, filterAction }, { menu: observable.ref, context: observable.ref, filterAction: observable.ref });
  const source = useMemo(() => observeMenu(binding, menu, inputs, observation), [menu, inputs, observation, binding]);

  return useSyncExternalStore(source.subscribe, source.getSnapshot, source.getSnapshot);
}

type MenuInputs = Pick<IMenuData, 'menu' | 'context' | 'filterAction'>;

function observeMenu(binding: IMenuBinding, menu: IMenu, inputs: MenuInputs, observation?: MenuObservation) {
  const local = observation && 'subscribe' in observation ? [observation] : (observation ?? []);
  const observations = [...new Set([...binding.reader.getObservations(menu), ...local])];
  let snapshot: readonly unknown[] = [];
  let data = createMenuData(binding, inputs, observation);

  return {
    getSnapshot: () => {
      const current = observations.map(source => source.getSnapshot());

      if (snapshot.length !== current.length || current.some((value, index) => !Object.is(value, snapshot[index]))) {
        snapshot = current;
        data = createMenuData(binding, inputs, observation);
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

function createMenuData(binding: IMenuBinding, inputs: MenuInputs, observation?: MenuObservation): IMenuData {
  const menuService = binding.reader;
  const handler = computed(() => menuService.getHandler(inputs.context));
  const itemCreators = computed(() => menuService.getMenuItemCreators(inputs.context));
  const items = computed(() => menuService.getMenu(inputs.context, itemCreators.get()).filter(item => item !== inputs.filterAction));
  const loaders = computed(() =>
    [
      ...menuService.getMenuItemLoaders(inputs.context, itemCreators.get()),
      ...flat([handler.get()?.getLoader?.(inputs.context, inputs.menu)]),
    ].filter((item): item is ILoadableState => !!item),
  );

  return {
    binding,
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
}
