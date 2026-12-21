/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomValue } from '@effect/atom-react';
import { Effect } from 'effect';
import { Atom } from 'effect/reactivity';
import { useContext, useEffect, useRef } from 'react';

import { ErrorContext } from '@cloudbeaver/core-blocks';
import { resourceProjectRoots } from '@cloudbeaver/core-resource-manager';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';

const empty = Atom.make(null);

export function useResourceProjectRoots(paths: readonly string[]): void {
  const session = useEffectSession();
  const errors = useContext(ErrorContext);
  const reported = useRef<Error | undefined>(undefined);
  const key = JSON.stringify([...new Set(paths)].sort());
  const state = useAtomValue(session?.active ? resourceProjectRoots(session)(key) : empty);

  useEffect(() => {
    if (!state?.current() || state.loading) {
      return;
    }

    if (state.error) {
      if (reported.current !== state.error) {
        reported.current = state.error;
        errors?.catch(
          new LoadingError(
            () => {
              if (state.current()) {
                Effect.runFork(Effect.ignore(state.load(true)));
              }
            },
            undefined,
            { cause: state.error },
          ),
        );
      }
    } else if (!state.fresh) {
      reported.current = undefined;
      Effect.runFork(Effect.ignore(state.load(false)));
    }
  }, [state, errors]);
}
