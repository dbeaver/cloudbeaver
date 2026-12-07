/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ClientActivityService } from '@cloudbeaver/core-client-activity';
import { Effect, type Scope } from 'effect';

export const SESSION_TOUCH_TIME_PERIOD = 1000 * 60;

export function retainSessionActivity(
  activity: ClientActivityService,
  ping: (isRetained: () => boolean) => void,
): Effect.Effect<void, never, Scope.Scope> {
  return Effect.acquireRelease(
    Effect.sync(() => {
      let retained = true;
      let touchTimer: ReturnType<typeof setTimeout> | undefined;
      const isRetained = () => retained;
      const onActivity = () => {
        if (!retained || touchTimer !== undefined || !activity.isActive) {
          return;
        }

        ping(isRetained);
        touchTimer = setTimeout(() => {
          touchTimer = undefined;
        }, SESSION_TOUCH_TIME_PERIOD);
      };

      activity.onActiveStateChange.addHandler(onActivity);

      return () => {
        retained = false;
        activity.onActiveStateChange.removeHandler(onActivity);
        clearTimeout(touchTimer);
      };
    }),
    release => Effect.sync(release),
  ).pipe(Effect.asVoid);
}
