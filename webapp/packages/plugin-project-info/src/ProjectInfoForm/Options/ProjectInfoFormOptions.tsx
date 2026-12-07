/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import { ColoredContainer, Container, Group, GroupTitle, InputField, Textarea, useTranslate } from '@cloudbeaver/core-blocks';
import { useProjectDirectory } from '@cloudbeaver/core-projects';
import type { TabContainerPanelComponent } from '@cloudbeaver/core-ui';

import type { IProjectInfoFormProps } from '../IProjectInfoFormProps.js';

export const ProjectInfoFormOptions: TabContainerPanelComponent<IProjectInfoFormProps> = observer(function ProjectInfoFormOptions({ formState }) {
  const translate = useTranslate();
  const { projectId } = formState.state;
  const { displayProjects } = useProjectDirectory({ active: !!projectId, silent: true });
  const project = displayProjects.find(project => project.id === projectId);

  return (
    <ColoredContainer wrap overflow parent gap>
      <Container medium gap>
        <Group form gap>
          <GroupTitle>{translate('plugin_project_info_form_options_info')}</GroupTitle>
          <InputField name="name" value={project?.name ?? ''} readOnly>
            {translate('plugin_project_info_form_options_field_name')}
          </InputField>
          <InputField name="id" value={project?.id ?? ''} readOnly>
            {translate('plugin_project_info_form_options_field_id')}
          </InputField>
          {project?.description && (
            <Textarea name="description" value={project.description} readOnly>
              {translate('plugin_project_info_form_options_field_description')}
            </Textarea>
          )}
        </Group>
      </Container>
    </ColoredContainer>
  );
});
