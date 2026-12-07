/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useService } from '@cloudbeaver/core-di';
import { OptionsPanelService } from '@cloudbeaver/core-ui';
import type { ComponentProps, ReactElement } from 'react';

import { LegacyShellTheme } from './LegacyShellTheme.js';
import { RightArea } from './RightArea.js';

export function LegacyRightArea(props: Omit<ComponentProps<typeof RightArea>, 'bindOptionsPanel' | 'theme'>): ReactElement {
  const optionsPanelService = useService(OptionsPanelService);

  return <LegacyShellTheme render={theme => <RightArea {...props} theme={theme} bindOptionsPanel={() => optionsPanelService} />} />;
}
