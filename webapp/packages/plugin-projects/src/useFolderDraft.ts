/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { DirectoryProject, IProjectDirectoryView } from '@cloudbeaver/core-projects';
import { throttleAsync } from '@cloudbeaver/core-utils';

import type { FolderDialogPayload, IFolderDialogResult } from './FolderDialog.js';

interface IFolderDraft {
  readonly value: string;
  readonly projectId: string;
  readonly folder?: string;
  readonly valid: boolean;
  readonly message?: string;
  readonly validationInProgress: boolean;
  readonly setValue: (value: string) => void;
  readonly setProjectId: (projectId: string) => void;
  readonly submit: () => Promise<void>;
  readonly cancel: () => void;
}

export function useFolderDraft(
  payload: FolderDialogPayload,
  directory: IProjectDirectoryView,
  resolve: (result: IFolderDialogResult) => void,
): IFolderDraft {
  const [owner] = useState(() => directory.isCurrent);
  const [draft, setDraft] = useState(() => ({
    name: payload.value,
    projectId: payload.projectId,
    folder: payload.folder,
    project: directory.captureProject(payload.projectId),
  }));

  const [validation, setValidation] = useState<{ valid: boolean; message?: string; pending: boolean }>({ valid: true, pending: false });
  const mounted = useRef(false);
  const finished = useRef(false);
  const revision = useRef(0);
  const submitting = useRef<number | null>(null);
  const [schedule] = useState(() => throttleAsync((check: () => Promise<void>) => check(), 300));
  const { validation: validate, filterProject } = payload;

  useLayoutEffect(() => {
    ++revision.current;
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  function change(next: typeof draft) {
    if (!mounted.current || finished.current || !owner()) {
      return;
    }

    ++revision.current;
    submitting.current = null;
    setDraft(next);
    setValidation({ valid: true, pending: true });
  }

  const check = useCallback(
    async (submit: boolean) => {
      const canEdit = (project: DirectoryProject) => (filterProject ? filterProject(project) : project.canEditDataSources);

      if (submitting.current !== null || !mounted.current || finished.current || !owner()) {
        return;
      }

      const request = ++revision.current;
      const current = () => mounted.current && !finished.current && request === revision.current && owner();

      if (submit) {
        submitting.current = request;
      }

      const { name, folder, projectId } = draft;
      const run = async () => {
        if (!current()) {
          return;
        }

        const project = draft.project();
        let message: string | undefined;
        let valid = false;

        try {
          if (project && canEdit(project)) {
            valid =
              (await validate?.({ name, folder, projectId }, text => {
                message = text;
              })) ?? true;
          }
        } catch (error) {
          message = error instanceof Error ? error.message : undefined;
        }

        if (!current()) {
          return;
        }

        const latest = draft.project();
        valid = valid && !!latest && canEdit(latest);
        setValidation({ valid, message, pending: false });

        if (submit && valid) {
          finished.current = true;
          resolve({ name, folder, projectId });
        }
      };

      try {
        if (submit) {
          setValidation({ valid: true, pending: true });
          await run();
        } else {
          await schedule(run);
        }
      } finally {
        if (submitting.current === request) {
          submitting.current = null;
        }
      }
    },
    [draft, filterProject, owner, resolve, schedule, validate],
  );

  useEffect(() => {
    void check(false).catch(() => {});
  }, [check]);

  return {
    value: draft.name,
    projectId: draft.projectId,
    folder: draft.folder,
    valid: validation.valid,
    message: validation.message,
    validationInProgress: validation.pending,
    setValue: name => change({ ...draft, name }),
    setProjectId: projectId => change({ ...draft, projectId, folder: undefined, project: directory.captureProject(projectId) }),
    submit: () => check(true),
    cancel: () => {
      finished.current = true;
    },
  };
}
