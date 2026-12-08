/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IAdministrationItem, IAdministrationItemSubItem } from './IAdministrationItem.js';
import type { IAdministrationItemRoute } from './IAdministrationItemRoute.js';

export type AdministrationActivationData = {
  screen: IAdministrationItemRoute;
  configurationWizard: boolean;
  outside: boolean;
  outsideAdminPage: boolean;
};

export type AdministrationVetoData = Omit<AdministrationActivationData, 'outsideAdminPage'>;

type AdministrationActivationSelection = {
  getActiveItems(configurationWizard: boolean): IAdministrationItem[];
  getItem(name: string, configurationWizard: boolean): IAdministrationItem | null;
  getItemSub(item: IAdministrationItem, subItem: string): IAdministrationItemSubItem | null;
};

export function getAdministrationSubItem(item: IAdministrationItem, subItem: string): IAdministrationItemSubItem | null {
  return item.sub.find(sub => sub.name === subItem) ?? null;
}

export async function activateAdministrationItem(
  selection: AdministrationActivationSelection,
  { screen, configurationWizard, outside, outsideAdminPage }: AdministrationActivationData,
  isCurrent: () => boolean,
): Promise<void> {
  let lastItem = 0;

  while (isCurrent()) {
    const items = selection.getActiveItems(configurationWizard);

    if (lastItem >= items.length || !isCurrent()) {
      break;
    }

    await items[lastItem]?.onLoad?.(configurationWizard, outside, outsideAdminPage);
    lastItem++;
  }

  if (configurationWizard) {
    let index = 0;

    while (isCurrent()) {
      const items = selection.getActiveItems(configurationWizard);

      if (index >= items.length || !isCurrent()) {
        break;
      }

      await items[index]?.configurationWizardOptions?.onLoad?.();
      index++;
    }
  }

  if (!isCurrent()) {
    return;
  }

  const item = selection.getItem(screen.item, configurationWizard);

  if (!item || !isCurrent()) {
    return;
  }

  await item.onActivate?.(configurationWizard, outside, outsideAdminPage);

  if (isCurrent() && screen.sub) {
    await selection.getItemSub(item, screen.sub)?.onActivate?.(screen.param, configurationWizard, outside);
  }
}

export async function deactivateAdministrationItem(
  selection: AdministrationActivationSelection,
  { screen, configurationWizard, outside, outsideAdminPage }: AdministrationActivationData,
  isCurrent: () => boolean,
): Promise<void> {
  const item = selection.getItem(screen.item, configurationWizard);

  if (!item || !isCurrent()) {
    return;
  }

  await item.onDeActivate?.(configurationWizard, outside, outsideAdminPage);

  if (isCurrent() && screen.sub) {
    await selection.getItemSub(item, screen.sub)?.onDeActivate?.(screen.param, configurationWizard, outside);
  }
}

export async function canActivateAdministrationItem(
  selection: AdministrationActivationSelection,
  { screen, configurationWizard, outside }: AdministrationVetoData,
  isCurrent: () => boolean,
): Promise<boolean> {
  const item = selection.getItem(screen.item, configurationWizard);

  if (!item || !isCurrent()) {
    return false;
  }

  if (item.canActivate && !(await item.canActivate(configurationWizard, outside))) {
    return false;
  }

  if (!isCurrent()) {
    return false;
  }

  if (screen.sub) {
    const sub = selection.getItemSub(item, screen.sub);

    if (sub?.canActivate && !(await sub.canActivate(screen.param, configurationWizard))) {
      return false;
    }
  }

  return isCurrent();
}

export async function canDeactivateAdministrationItem(
  selection: AdministrationActivationSelection,
  { screen, configurationWizard, outside }: AdministrationVetoData,
  toScreen: IAdministrationItemRoute | null,
  isCurrent: () => boolean,
): Promise<boolean> {
  const item = selection.getItem(screen.item, configurationWizard);
  const nextItem = toScreen ? selection.getItem(toScreen.item, configurationWizard) : null;

  if (!isCurrent()) {
    return false;
  }

  if (!item) {
    return true;
  }

  if (item.canDeActivate && !(await item.canDeActivate(configurationWizard, outside, nextItem))) {
    return false;
  }

  if (!isCurrent()) {
    return false;
  }

  if (screen.sub) {
    const sub = selection.getItemSub(item, screen.sub);

    if (sub?.canDeActivate && !(await sub.canDeActivate(screen.param, configurationWizard))) {
      return false;
    }
  }

  return isCurrent();
}
