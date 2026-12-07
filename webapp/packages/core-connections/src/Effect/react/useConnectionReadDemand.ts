/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useService } from '@cloudbeaver/core-di';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { Effect } from 'effect';
import { useEffect } from 'react';

import { ConnectionReadDemand } from '../compatibility/ConnectionReadDemand.js';

export function useConnectionReadDemand(active: boolean): void {
  const session = useEffectSession();
  const connectionReadDemand = useService(ConnectionReadDemand);

  useEffect(() => {
    if (!active || !session?.active) {
      return;
    }

    const controller = new AbortController();
    const retained = Effect.scoped(Effect.andThen(connectionReadDemand.retain(session), Effect.never));
    void Effect.runPromiseExit(session.run(retained), { signal: controller.signal });

    return () => controller.abort();
  }, [active, connectionReadDemand, session]);
}
