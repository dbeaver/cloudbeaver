/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { filterConfigurationWizard } from './filterConfigurationWizard.js';
import { AdministrationItemType, type IAdministrationItem, type IAdministrationItemOptions } from './IAdministrationItem.js';
import { orderAdministrationItems } from './orderAdministrationItems.js';

type AdministrationSelection = {
  getUniqueItems(configurationWizard: boolean): IAdministrationItem[];
  getActiveItems(configurationWizard: boolean): IAdministrationItem[];
  getDefaultItem(configurationWizard: boolean): string | null;
  getItem(name: string, configurationWizard: boolean): IAdministrationItem | null;
};

export function createAdministrationSelection(readRows: () => readonly IAdministrationItem[]): AdministrationSelection {
  function getUniqueItems(configurationWizard: boolean): IAdministrationItem[] {
    const items: IAdministrationItem[] = [];

    const orderedByPriority = readRows()
      .slice()
      .sort((a, b) => {
        if (a.name !== b.name) {
          return a.name.localeCompare(b.name);
        }

        if (a.replace && b.replace) {
          return (b.replace.priority ?? Number.MIN_SAFE_INTEGER) - (a.replace.priority ?? Number.MIN_SAFE_INTEGER);
        }

        return 0;
      })
      .filter(item => !item.replace?.condition || item.replace.condition(configurationWizard));

    let lastItem: IAdministrationItem | null = null;

    for (const item of orderedByPriority) {
      if (lastItem?.name === item.name) {
        continue;
      }

      items.push(item);
      lastItem = item;
    }

    return items;
  }

  function getActiveItems(configurationWizard: boolean): IAdministrationItem[] {
    return getUniqueItems(configurationWizard)
      .filter(item => filterHiddenAdministrationItem(configurationWizard)(item) && filterConfigurationWizard(configurationWizard)(item))
      .sort(orderAdministrationItems(configurationWizard));
  }

  function getDefaultItem(configurationWizard: boolean): string | null {
    const items = getActiveItems(configurationWizard);

    if (items.length === 0) {
      return null;
    }

    const onlyActive = items.find(filterOnlyActive(configurationWizard));

    if (onlyActive) {
      return onlyActive.name;
    }

    return items[0]?.name || null;
  }

  return {
    getUniqueItems,
    getActiveItems,
    getDefaultItem,
    getItem: (name: string, configurationWizard: boolean) => getActiveItems(configurationWizard).find(item => item.name === name) ?? null,
  };
}

export function prepareAdministrationItem(items: readonly IAdministrationItem[], options: IAdministrationItemOptions): IAdministrationItem {
  const type = options.type ?? AdministrationItemType.Administration;

  const existedIndex = items.findIndex(
    item =>
      item.name === options.name && (item.type === type || item.type === AdministrationItemType.Default || type === AdministrationItemType.Default),
  );

  if (!options.replace && existedIndex !== -1) {
    throw new Error(`Administration item "${options.name}" already exists in the same visibility scope`);
  }

  return {
    ...options,
    type,
    sub: options.sub ?? [],
    order: options.order ?? Number.MAX_SAFE_INTEGER,
  };
}

export function filterHiddenAdministrationItem(configurationWizard: boolean): (item: IAdministrationItem) => boolean {
  return function filterHiddenAdministrationItem(item: IAdministrationItem) {
    if (typeof item.isHidden === 'function') {
      return !item.isHidden(configurationWizard);
    }

    return !item.isHidden;
  };
}

export function filterOnlyActive(configurationWizard: boolean): (item: IAdministrationItem) => boolean {
  return function filterOnlyActive(item: IAdministrationItem) {
    if (typeof item.isOnlyActive === 'function') {
      return item.isOnlyActive(configurationWizard);
    }

    return item.isOnlyActive === true;
  };
}
