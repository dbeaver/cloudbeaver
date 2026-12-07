/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useService } from '@cloudbeaver/core-di';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { NetworkHandlerConfigInput } from '@cloudbeaver/core-sdk';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';

import { NetworkHandlerTest } from '../NetworkHandlerTest.js';

export function useSSHConnectionTest(
  state: NetworkHandlerConfigInput,
  projectId?: string,
  connectionId?: string,
): {
  readonly testLoading: boolean;
  readonly testTunnel: () => Promise<void>;
} {
  const command = useService(NetworkHandlerTest);
  const session = useEffectSession();
  const request = useRef<AbortController | null>(null);
  const target = useMemo(() => ({ state, projectId, connectionId, session }), [state, projectId, connectionId, session]);
  const [loadingTarget, setLoadingTarget] = useState<typeof target>();

  useLayoutEffect(
    () => () => {
      request.current?.abort();
      request.current = null;
    },
    [target],
  );

  return {
    testLoading: loadingTarget === target,
    async testTunnel() {
      if (request.current || !session?.active) {
        return;
      }

      const controller = new AbortController();
      request.current = controller;
      setLoadingTarget(target);

      try {
        await command.test(state, projectId, connectionId, controller.signal);
      } finally {
        if (request.current === controller) {
          request.current = null;
          setLoadingTarget(undefined);
        }
      }
    },
  };
}
