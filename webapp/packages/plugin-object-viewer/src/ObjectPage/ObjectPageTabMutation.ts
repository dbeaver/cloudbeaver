/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { runInAction } from 'mobx';

import type { ITab } from '@cloudbeaver/plugin-navigation-tabs';

import type { IObjectViewerTabState } from '../IObjectViewerTabState.js';

export type ObjectPageTabMutation = (tab: ITab<IObjectViewerTabState>, mutate: (current: ITab<IObjectViewerTabState>) => void) => boolean;

export const mutateStandaloneObjectPageTab: ObjectPageTabMutation = (tab, mutate) => {
  runInAction(() => mutate(tab));

  return true;
};
