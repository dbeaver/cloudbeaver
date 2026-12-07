/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useEffect, useState } from 'react';

import type { NavigationFilterEditor } from '@cloudbeaver/core-navigation-tree';

type FilterDraft = { include: string[]; exclude: string[] };
type FilterLoad = { readonly editor: NavigationFilterEditor } & ({ readonly draft: FilterDraft } | { readonly error: Error });

type FilterEditorState = {
  readonly filters: FilterDraft | undefined;
  readonly edit: (kind: keyof FilterDraft, value: string, remove: boolean) => void;
  readonly loader: {
    readonly isLoading: () => boolean;
    readonly isLoaded: () => boolean;
    readonly isError: () => boolean;
    readonly exception: Error | null;
    readonly load: () => void;
    readonly reload: () => void;
  };
};

export function useFilters(editor: NavigationFilterEditor): FilterEditorState {
  const [result, setResult] = useState<FilterLoad>();
  const [attempt, retry] = useState(0);
  const current = result?.editor === editor ? result : undefined;
  const filters = current && 'draft' in current ? current.draft : undefined;
  const error = current && 'error' in current ? current.error : null;

  useEffect(() => {
    const controller = new AbortController();
    void editor.read(controller.signal).then(
      filter => {
        if (!controller.signal.aborted) {
          setResult({ editor, draft: { include: filter?.include ?? [], exclude: filter?.exclude ?? [] } });
        }
      },
      cause => {
        if (!controller.signal.aborted) {
          setResult({ editor, error: cause instanceof Error ? cause : new Error(String(cause)) });
        }
      },
    );

    return () => controller.abort();
  }, [editor, attempt]);

  function edit(kind: keyof FilterDraft, value: string, remove: boolean) {
    setResult(previous => {
      if (previous?.editor !== editor || !('draft' in previous)) {
        return previous;
      }

      const values = previous.draft[kind];

      if (!remove && values.includes(value)) {
        return previous;
      }

      const next = remove ? values.filter(filter => filter !== value) : [value, ...values];

      return { editor, draft: { ...previous.draft, [kind]: next } };
    });
  }

  function reload() {
    setResult(undefined);
    retry(attempt => attempt + 1);
  }

  return {
    filters,
    edit,
    loader: { isLoading: () => !current, isLoaded: () => !!filters, isError: () => !!error, exception: error, load: reload, reload },
  };
}
