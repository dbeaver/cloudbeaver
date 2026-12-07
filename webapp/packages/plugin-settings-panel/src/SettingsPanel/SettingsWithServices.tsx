/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useService } from '@cloudbeaver/core-di';
import { SessionExpireService } from '@cloudbeaver/core-root';
import { SettingsManagerService, SettingsProviderService } from '@cloudbeaver/core-settings';

import { BoundSettings, type ISettingsProps } from './Settings.js';

export function SettingsWithServices({ accessor, ...props }: ISettingsProps): React.JSX.Element {
  const settingsManagerService = useService(SettingsManagerService);
  const settingsProviderService = useService(SettingsProviderService);
  const sessionExpireService = useService(SessionExpireService);
  const binding = { loaderSource: settingsManagerService, schemaSource: settingsProviderService, sessionExpiry: sessionExpireService };

  return <BoundSettings {...props} catalog={{ binding, accessor }} />;
}
