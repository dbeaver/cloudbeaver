/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationFormLoading, AdministrationFormSkeleton } from '@cloudbeaver/core-administration/loading';
import { useTabsState } from '@cloudbeaver/core-ui';

import type { ServerConfigurationFormPart } from './ServerConfigurationFormPart.js';
import { ServerConfigurationInfoSkeleton } from './ServerConfigurationInfoSkeleton.js';
import { ServerConfigurationPanelList } from './ServerConfigurationPanelList.js';

export function ServerConfigurationPanels({ part }: { part: ServerConfigurationFormPart }): React.JSX.Element {
  const selected = useTabsState('selectedId');
  const fallback = !selected || selected === 'info' ? <ServerConfigurationInfoSkeleton /> : <AdministrationFormSkeleton />;

  return (
    <AdministrationFormLoading fallback={fallback}>
      <ServerConfigurationPanelList fallback={fallback} part={part} />
    </AdministrationFormLoading>
  );
}
