/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ISqlEditorTabState } from '../ISqlEditorTabState.js';

type UpdateResultTabs = (state: ISqlEditorTabState) => void;

export type SqlResultTabMutation = ((update: UpdateResultTabs) => boolean) & {
  isCurrent?: () => boolean;
  subscribeSelection?: (listener: () => void) => () => void;
  observeRecords?: {
    subscribe: (listener: () => void) => () => void;
    getSnapshot: () => number | undefined;
  };
};

export function canMutateSqlResultTabs(mutate?: SqlResultTabMutation): boolean {
  return !mutate || (mutate.isCurrent?.() ?? mutate(() => {}));
}

export function mutateSqlResultTabs(state: ISqlEditorTabState, mutate: SqlResultTabMutation | undefined, update: UpdateResultTabs): boolean {
  if (mutate) {
    return mutate(update);
  }

  update(state);

  return true;
}
