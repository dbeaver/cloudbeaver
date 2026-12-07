/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect } from 'effect';

import type { EffectApplicationOwner } from './EffectCompatibilityBootstrap.js';

export function retainSessionTopic(
  application: EffectApplicationOwner['application'],
  acquire: (isCurrent: () => boolean) => () => void,
): () => void {
  let controller: AbortController | undefined;
  const stop = application.registry.subscribe(
    application.session,
    result => {
      controller?.abort();
      controller = undefined;

      if (result._tag !== 'Success' || !result.value.active || application.current !== result.value) {
        return;
      }

      const target = result.value;
      const lease = new AbortController();
      controller = lease;
      const current = () => !lease.signal.aborted && target.active && application.current === target;
      const retain = Effect.acquireRelease(
        Effect.sync(() => (current() ? acquire(current) : undefined)),
        release => Effect.sync(() => release?.()),
      );

      void Effect.runPromise(target.run(Effect.scoped(Effect.andThen(retain, Effect.never))), { signal: lease.signal }).catch(error => {
        if (current()) {
          console.error(error);
        }
      });
    },
    { immediate: true },
  );

  return () => {
    stop();
    controller?.abort();
  };
}
