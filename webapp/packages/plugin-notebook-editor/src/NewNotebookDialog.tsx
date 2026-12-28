/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { observable } from 'mobx';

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
  Translate,
  useFocus,
  useObservableRef,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import type { DialogComponent } from '@cloudbeaver/core-dialogs';
import { ProjectSelect } from '@cloudbeaver/plugin-projects';
import { RESOURCE_NAME_REGEX } from '@cloudbeaver/plugin-resource-manager';

import { NotebookEditorService } from './NotebookEditorService.js';

interface IResult {
  projectId: string;
  name: string;
}

export const NewNotebookDialog: DialogComponent<{ projectId: string }, IResult> = observer(function NewNotebookDialog({
  payload,
  resolveDialog,
  rejectDialog,
  className,
}) {
  const translate = useTranslate();
  const notebookEditorService = useService(NotebookEditorService);
  const [ref] = useFocus<HTMLFormElement>({ focusFirstChild: true });

  const state = useObservableRef(
    () => ({ name: '', projectId: payload.projectId as string | null }),
    { name: observable.ref, projectId: observable.ref },
    false,
  );

  const name = state.name.trim();
  const valid = RESOURCE_NAME_REGEX.test(name) && !name.endsWith('.');

  function submit() {
    if (valid && state.projectId) {
      resolveDialog({ name, projectId: state.projectId });
    }
  }

  return (
    <CommonDialogWrapper size="small" className={className} fixedWidth>
      <CommonDialogHeader title={translate('plugin_notebook_new')} onReject={rejectDialog} />
      <CommonDialogBody>
        <Form ref={ref} onSubmit={submit}>
          <Container center gap>
            <ProjectSelect
              value={state.projectId}
              filter={project => notebookEditorService.canEdit(project)}
              autoHide
              onChange={id => {
                state.projectId = id;
              }}
            />
            <InputField
              name="name"
              state={state}
              error={!!name && !valid}
              description={name && !valid ? translate('ui_rename_taken_or_invalid') : undefined}
            >
              {translate('ui_name')}
            </InputField>
          </Container>
        </Form>
      </CommonDialogBody>
      <CommonDialogFooter>
        <Button type="button" variant="secondary" onClick={() => rejectDialog()}>
          <Translate token="ui_processing_cancel" />
        </Button>
        <Fill />
        <Button type="button" disabled={!valid || !state.projectId} onClick={submit}>
          <Translate token="ui_processing_create" />
        </Button>
      </CommonDialogFooter>
    </CommonDialogWrapper>
  );
});
