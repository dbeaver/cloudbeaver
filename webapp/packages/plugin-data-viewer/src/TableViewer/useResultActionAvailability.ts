/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useCallback, useSyncExternalStore } from 'react';

import type { IResultActionLifetimes } from '../DatabaseDataModel/IDatabaseDataActions.js';

const unsubscribeEmpty = () => {};

export function useResultActionAvailability(lifetimes: IResultActionLifetimes | undefined, resultId: string | undefined): boolean {
  const subscribe = useCallback(
    (listener: () => void) => (lifetimes && resultId !== undefined ? lifetimes.subscribe(resultId, listener) : unsubscribeEmpty),
    [lifetimes, resultId],
  );

  const getSnapshot = useCallback(() => (resultId !== undefined ? lifetimes?.getSnapshot(resultId) : undefined), [lifetimes, resultId]);

  const lifetime = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  return lifetimes === undefined || resultId === undefined || lifetime !== undefined;
}
