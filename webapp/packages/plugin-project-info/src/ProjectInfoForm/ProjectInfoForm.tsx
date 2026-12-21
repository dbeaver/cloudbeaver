/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { useSyncExternalStore } from 'react';

import { ColoredContainer, Loader } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';

import { ProjectInfoFormService } from './ProjectInfoFormService.js';
import { ProjectInfoFormPanel } from './ProjectInfoFormPanel.js';

export function ProjectInfoForm(): React.JSX.Element {
  const projectInfoFormService = useService(ProjectInfoFormService);
  const formState = useSyncExternalStore(projectInfoFormService.subscribe, projectInfoFormService.getSnapshot);

  return (
    <ColoredContainer>
      <Loader suspense>{formState && <ProjectInfoFormPanel formState={formState} />}</Loader>
    </ColoredContainer>
  );
}
