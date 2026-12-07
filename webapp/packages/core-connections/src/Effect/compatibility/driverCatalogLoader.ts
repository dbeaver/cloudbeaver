/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ILoadableState } from '@cloudbeaver/core-utils';
import { Cause } from 'effect';

import type { DriverCatalogListRequest } from '../domain/DriverCatalog.js';
import { DriverCatalogNotFound } from '../domain/errors/DriverCatalogNotFound.js';
import type { DriverCatalogBootstrap } from './DriverCatalogBootstrap.js';

export function driverCatalogLoader(
  catalog: Pick<DriverCatalogBootstrap, 'query' | 'captureRead'>,
  getDriverId: () => string | null | undefined,
  selection: Omit<DriverCatalogListRequest, 'driverId'> = {},
): ILoadableState {
  const request = () => {
    const driverId = getDriverId();

    return driverId ? { ...selection, driverId } : null;
  };

  const view = () => {
    const target = request();

    return target ? catalog.query(target) : undefined;
  };

  const load = async (force: boolean) => {
    const target = request();

    if (!target) {
      return;
    }

    const snapshot = catalog.query(target);

    if (!force && snapshot?.absent && !snapshot.missing) {
      return;
    }

    await catalog.captureRead(target, force).run();
  };

  return {
    get exception() {
      const snapshot = view();
      const result = snapshot?.result;

      if ((snapshot?.absent && !snapshot.missing) || result?._tag !== 'Failure' || result.waiting) {
        return null;
      }

      const cause = Cause.squash(result.cause);

      if (cause instanceof DriverCatalogNotFound && !snapshot?.missing) {
        return null;
      }

      return cause instanceof Error ? cause : new Error(String(cause));
    },
    isError() {
      return this.exception !== null;
    },
    isLoading: () => view()?.result.waiting === true,
    isLoaded: () => {
      const snapshot = view();

      return !getDriverId() || snapshot?.complete === true || (snapshot?.absent === true && !snapshot.missing);
    },
    isOutdated: () => {
      const snapshot = view();

      return !!getDriverId() && !snapshot?.fresh && (!snapshot?.absent || snapshot.missing);
    },
    load: () => load(false),
    reload: () => load(true),
  };
}
