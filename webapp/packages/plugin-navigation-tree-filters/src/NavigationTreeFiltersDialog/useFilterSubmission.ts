/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useLayoutEffect, useRef, useState } from 'react';

import {
  NavigationCommandRejected,
  NavigationInvalidCommand,
  type NavigationFilterEditor,
  type NavigationFilterSubmission,
} from '@cloudbeaver/core-navigation-tree';

type SubmissionState = 'Editing' | 'Saving' | 'Synchronizing' | 'RetryRefresh' | 'Unconfirmed';
type FilterValues = { readonly include: readonly string[]; readonly exclude: readonly string[] };

export function useFilterSubmission(
  editor: NavigationFilterEditor,
  onSuccess: () => void,
  onFailure: (cause: Error) => void,
): { readonly state: SubmissionState; readonly apply: (filters: FilterValues) => Promise<void> } {
  const [state, setState] = useState<SubmissionState>('Editing');
  const submission = useRef<NavigationFilterSubmission>(null);
  const lifetime = useRef<AbortController>(null);
  const executing = useRef(false);

  useLayoutEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;

    return () => controller.abort();
  }, [editor]);

  async function apply(filters: FilterValues) {
    const signal = lifetime.current?.signal;

    if (!signal || signal.aborted || executing.current || state === 'Unconfirmed') {
      return;
    }

    const attempt = (submission.current ??= editor.prepare(filters.include, filters.exclude));
    executing.current = true;
    setState(attempt.acknowledged ? 'Synchronizing' : 'Saving');

    try {
      await attempt.submit();
    } catch (cause) {
      if (!signal.aborted) {
        if (attempt.acknowledged) {
          setState('RetryRefresh');
        } else if (!attempt.attemptedWrite || cause instanceof NavigationCommandRejected || cause instanceof NavigationInvalidCommand) {
          submission.current = null;
          setState('Editing');
        } else {
          setState('Unconfirmed');
        }

        onFailure(cause instanceof Error ? cause : new Error(String(cause)));
      }

      return;
    } finally {
      executing.current = false;
    }

    if (!signal.aborted) {
      onSuccess();
    }
  }

  return { apply, state };
}
