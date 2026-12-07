/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { RefObject } from 'react';

import { Form, InputField, Placeholder, Textarea } from '@cloudbeaver/core-blocks';
import type { TranslateFn } from '@cloudbeaver/core-localization';
import { FormMode } from '@cloudbeaver/core-ui';
import { ProjectSelect } from '@cloudbeaver/plugin-projects';

import type { ConnectionSelectTranslationSource } from '../../PublicConnectionForm/DATA_CONTEXT_PUBLIC_CONNECTION_FORM_RENDER_BINDING.js';
import type { ConnectionFormService } from '../ConnectionFormService.js';
import type { IConnectionFormProps } from '../IConnectionFormState.js';
import { ConnectionSectionWrapper } from '../ConnectionSectionWrapper.js';
import type { ConnectionFormOptionsPart } from '../Options/ConnectionFormOptionsPart.js';
import { ConnectionTypeForm } from '../Options/ConnectionTypeForm.js';

export interface IConnectionDetailsFormInputs {
  formState: IConnectionFormProps['formState'];
  translate: TranslateFn;
  connectionContainer: ConnectionFormService['connectionContainer'];
  connectionTypeTranslation?: ConnectionSelectTranslationSource;
}

export function renderConnectionDetailsForm(
  { formState, translate, connectionContainer, connectionTypeTranslation }: IConnectionDetailsFormInputs,
  formRef: RefObject<HTMLFormElement | null>,
  optionsPart: ConnectionFormOptionsPart,
  readonly: boolean,
): React.ReactElement {
  function setProject(projectId: string) {
    formState.state.projectId = projectId;
  }

  return (
    <Form ref={formRef} className="tw:flex tw:flex-1 tw:overflow-auto">
      <ConnectionSectionWrapper>
        <section className="tw:flex tw:min-w-0 tw:flex-col tw:gap-4">
          <div className="tw:grid tw:grid-cols-1 tw:gap-4">
            <InputField type="text" name="name" minLength={1} state={optionsPart.state} readOnly={readonly} required fill>
              {translate('connections_connection_name')}
            </InputField>
            <ProjectSelect
              value={formState.state.projectId}
              readOnly={readonly || formState.mode === FormMode.Edit}
              disabled={formState.isDisabled}
              autoHide
              onChange={setProject}
            />
            <InputField type="text" name="folder" state={optionsPart.state} autoHide readOnly fill>
              {translate('plugin_connections_connection_form_part_main_folder')}
            </InputField>
          </div>
          <Textarea name="description" rows={3} state={optionsPart.state} readOnly={readonly}>
            {translate('connections_connection_description')}
          </Textarea>
        </section>

        <section className="theme-border-color-background tw:flex tw:min-w-0 tw:flex-col tw:gap-4 tw:border-t tw:pt-6">
          <ConnectionTypeForm config={optionsPart.state} translationSource={connectionTypeTranslation} />
          <Placeholder container={connectionContainer} formState={formState} />
        </section>
      </ConnectionSectionWrapper>
    </Form>
  );
}
