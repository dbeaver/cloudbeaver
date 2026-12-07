/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { RegistryContext, useAtomValue } from '@effect/atom-react';
import type { ISettingDescription } from '@cloudbeaver/core-settings';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Cause, Option } from 'effect';
import { useContext, useMemo } from 'react';

import { serverSettingsCatalogState } from '../state/settingsCatalogBinding.js';

export function useSettingsDefinitions(): readonly ISettingDescription<any>[] {
  const state = useAtomValue(serverSettingsCatalogState);

  if (!state) {
    throw new Error('Settings catalog bindings are not initialized');
  }

  const registry = useContext(RegistryContext);
  const snapshot = useAtomValue(state.snapshot);
  const presentation = useAtomValue(state.presentation);
  const failure = useAtomValue(state.definitionFailure);
  const definitions = useAtomValue(state.definitions);
  let problem = failure;

  if (Option.isNone(problem) && !snapshot.result.waiting) {
    if (snapshot.result._tag === 'Failure') {
      problem = Option.some(Cause.squash(snapshot.result.cause));
    } else if (presentation._tag === 'Failure') {
      problem = Option.some(Cause.squash(presentation.cause));
    }
  }

  const cause = Option.getOrUndefined(problem);
  const error = useMemo(
    () => new LoadingError(() => state.retry(registry), 'Application is unable to load resource', { cause }),
    [state, registry, cause],
  );

  if (Option.isSome(problem)) {
    throw error;
  }

  return definitions;
}
