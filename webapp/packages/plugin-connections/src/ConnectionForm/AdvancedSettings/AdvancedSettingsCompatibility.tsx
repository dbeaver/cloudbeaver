/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useService } from '@cloudbeaver/core-di';

import { ConnectionFormService } from '../ConnectionFormService.js';
import type { IConnectionFormProps } from '../IConnectionFormState.js';
import { AdvancedSettingsView } from './AdvancedSettingsView.js';

export function AdvancedSettingsCompatibility({ formState }: IConnectionFormProps): React.ReactElement {
  const connectionFormService = useService(ConnectionFormService);

  return <AdvancedSettingsView formState={formState} providerPropertiesContainer={connectionFormService.providerPropertiesContainer} />;
}
