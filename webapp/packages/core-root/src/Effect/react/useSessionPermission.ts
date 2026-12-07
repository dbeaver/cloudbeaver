/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomSuspense, useAtomValue } from '@effect/atom-react';

import { sessionPermissionPresentation } from '../state/sessionPermissionPresentation.js';

export function useSessionPermission(key: string): boolean {
  const presentation = useAtomValue(sessionPermissionPresentation);

  if (!presentation) {
    throw new Error('Session permission bindings are not initialized');
  }

  useAtomSuspense(presentation.result);
  const snapshot = useAtomValue(presentation.permissions.snapshot);

  return snapshot.grants.includes(key);
}
