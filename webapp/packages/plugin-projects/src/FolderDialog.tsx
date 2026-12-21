/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useRef } from 'react';

import {
  Button,
  CommonDialogBody,
  CommonDialogFooter,
  CommonDialogHeader,
  CommonDialogWrapper,
  Container,
  Fill,
  Form,
  InputField,
  s,
  Translate,
  useS,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import type { DialogComponent } from '@cloudbeaver/core-dialogs';
import { type DirectoryProject, useProjectDirectory } from '@cloudbeaver/core-projects';
import { createPath } from '@cloudbeaver/core-utils';

import style from './FolderDialog.module.css';
import { ProjectSelect } from './ProjectSelect.js';

import { useFolderDraft } from './useFolderDraft.js';

export interface IFolderDialogResult {
  folder?: string;
  name: string;
  projectId: string;
}

export type FolderDialogPayload = {
  value: string;
  projectId: string;
  folder?: string;

  selectProject: boolean;
  objectName?: string;
  icon?: string;
  bigIcon?: boolean;
  viewBox?: string;
  confirmActionText?: string;
  create?: boolean;
  title?: string;
  validation?: (result: IFolderDialogResult, setMessage: (message: string) => void) => Promise<boolean> | boolean;
  filterProject?: (project: DirectoryProject) => boolean;
};

export const FolderDialog: DialogComponent<FolderDialogPayload, IFolderDialogResult> = function FolderDialog({
  payload,
  resolveDialog,
  rejectDialog,
  className,
}) {
  const styles = useS(style);
  const translate = useTranslate();
  const inputRef = useRef<HTMLInputElement>(null);

  const { icon, bigIcon, viewBox, selectProject, objectName, create, confirmActionText, filterProject } = payload;
  let { title } = payload;

  if (!title) {
    title = create ? 'ui_create' : 'ui_rename';
  }

  title = translate(title);

  if (objectName) {
    title += ` ${translate(objectName)}`;
  }

  const projects = useProjectDirectory();
  const rows = projects.readDisplayProjects();
  const state = useFolderDraft(payload, projects, resolveDialog);

  function cancel() {
    state.cancel();
    rejectDialog();
  }

  const errorMessage = state.valid ? ' ' : translate(state.message ?? 'ui_rename_taken_or_invalid');
  const project = rows.find(project => project.id === state.projectId);
  const subTitle = createPath(project?.name ?? state.projectId, state.folder);

  return (
    <CommonDialogWrapper initialFocus={inputRef} size="small" className={className} fixedWidth>
      <CommonDialogHeader subTitle={subTitle} title={title} icon={icon} viewBox={viewBox} bigIcon={bigIcon} onReject={cancel} />
      <CommonDialogBody>
        <Form onSubmit={state.submit}>
          <Container center gap>
            <InputField
              ref={inputRef}
              name="value"
              value={state.value}
              aria-invalid={!state.valid}
              error={!state.valid}
              description={errorMessage}
              loading={state.validationInProgress}
              onChange={state.setValue}
            >
              {translate('ui_name')}
            </InputField>
            {selectProject && <ProjectSelect value={state.projectId} filter={filterProject} onChange={state.setProjectId} />}
          </Container>
        </Form>
      </CommonDialogBody>
      <CommonDialogFooter className={s(styles, { footer: true })}>
        <Button type="button" variant="secondary" onClick={cancel}>
          <Translate token="ui_processing_cancel" />
        </Button>
        <Fill />
        <Button type="button" disabled={!state.valid || !project} onClick={state.submit}>
          <Translate token={confirmActionText || (create ? 'ui_create' : 'ui_rename')} />
        </Button>
      </CommonDialogFooter>
    </CommonDialogWrapper>
  );
};
