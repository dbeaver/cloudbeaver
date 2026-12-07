/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useCallback, useMemo } from 'react';

import { usePermission } from '@cloudbeaver/core-blocks';
import { compareDrivers, type ConnectionsManagerService, useDriverCatalogList } from '@cloudbeaver/core-connections';
import type { NotificationService } from '@cloudbeaver/core-events';
import { EAdminPermission } from '@cloudbeaver/core-root';
import type { PublicConnectionFormService } from '@cloudbeaver/plugin-connections';

import type { IDriver } from './Driver.js';

interface State {
  readonly drivers: IDriver[];
  select(driverId: string): Promise<void>;
}

export interface IDriverSelectorDialogDependencies {
  readonly notificationService: Pick<NotificationService, 'logError'>;
  readonly connectionsManagerService: Pick<ConnectionsManagerService, 'createConnectionProjects'>;
  readonly publicConnectionFormService: Pick<PublicConnectionFormService, 'open'>;
}

interface DriverSelectorDialogArgs {
  onSelect?: () => void;
  projectId: string | undefined;
  folderPath: string | undefined;
  dependencies: IDriverSelectorDialogDependencies;
}

export function useDriverSelectorDialog({ onSelect, projectId, folderPath, dependencies }: DriverSelectorDialogArgs): State {
  const isAdmin = usePermission(EAdminPermission.admin);
  const { notificationService, connectionsManagerService, publicConnectionFormService } = dependencies;
  const catalog = useDriverCatalogList();
  const drivers = useMemo(
    () => catalog.filter(driver => driver.enabled && (isAdmin || driver.driverInstalled)).sort(compareDrivers),
    [catalog, isAdmin],
  );

  const select = useCallback(
    async (driverId: string) => {
      const projects = connectionsManagerService.createConnectionProjects;

      if (projects.length === 0) {
        notificationService.logError({ title: 'core_projects_no_default_project' });
        return;
      }

      if (!drivers.some(driver => driver.id === driverId)) {
        return;
      }

      const selectedProjectId = projects.find(project => project.id === projectId)?.id || projects[0]!.id;
      const state = await publicConnectionFormService.open(
        selectedProjectId,
        { driverId, folder: folderPath },
        drivers.map(driver => driver.id),
      );

      if (state) {
        onSelect?.();
      }
    },
    [connectionsManagerService, drivers, folderPath, notificationService, onSelect, projectId, publicConnectionFormService],
  );

  return { drivers, select };
}
