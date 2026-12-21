/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { readSessionReadiness, sessionReadinessRevision } from '@cloudbeaver/core-root';
import { SessionProjectionSuperseded } from '@cloudbeaver/core-root/Effect/compatibility/errors/SessionProjectionSuperseded.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { sessionPermissionPresentation } from '@cloudbeaver/core-root/Effect/state/sessionPermissionPresentation.js';
import { Cause, Effect } from 'effect';
import { useContext, useEffect } from 'react';

import { ErrorContext } from './ErrorContext.js';

export function useSessionPermissionPreload(): void {
  const session = useEffectSession();
  const errors = useContext(ErrorContext);

  useEffect(() => {
    const presentation = session?.active ? session.registry.get(sessionPermissionPresentation) : null;

    if (!session || !presentation) {
      return;
    }

    let reported: unknown;
    const loadReadiness = () => {
      if (session.active) {
        void Effect.runPromise(readSessionReadiness(session)).catch(error => {
          if (session.active && !(error instanceof SessionProjectionSuperseded)) {
            console.error(error);
          }
        });
      }
    };

    const stopReadiness = session.registry.subscribe(sessionReadinessRevision, loadReadiness);
    loadReadiness();

    const unsubscribe = session.registry.subscribe(
      presentation.result,
      result => {
        if (!session.active || result._tag !== 'Failure' || result.waiting || Cause.hasInterruptsOnly(result.cause)) {
          return;
        }

        const error = Cause.squash(result.cause);

        if (error instanceof Error && error !== reported) {
          reported = error;
          errors?.catch(error);
        }
      },
      { immediate: true },
    );

    return () => {
      unsubscribe();
      stopReadiness();
    };
  }, [errors, session]);
}
