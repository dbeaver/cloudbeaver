/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useSyncExternalStore } from 'react';

import type { IDatabaseDataSource } from '../DatabaseDataModel/IDatabaseDataSource.js';

const subscribeEmpty = () => () => {};
const getEmptySnapshot = () => undefined;

export function useDatabaseCanCancel(source: Pick<IDatabaseDataSource, 'taskStatusObservation' | 'canCancel'> | undefined): boolean {
  const observation = source?.taskStatusObservation;
  const subscribe = observation?.subscribe ?? subscribeEmpty;
  const getSnapshot = observation?.getSnapshot ?? getEmptySnapshot;

  const status = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  return status?.canCancel ?? source?.canCancel ?? false;
}
