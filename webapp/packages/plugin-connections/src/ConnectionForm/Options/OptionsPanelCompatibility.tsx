/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useService } from '@cloudbeaver/core-di';

import { ConnectionFormService } from '../ConnectionFormService.js';
import { type OptionsPanelProps, OptionsPanelView } from './OptionsPanelView.js';

export function OptionsPanelCompatibility({ panelProps }: { panelProps: OptionsPanelProps }): React.ReactElement {
  const connectionFormService = useService(ConnectionFormService);

  return <OptionsPanelView panelProps={panelProps} optionsPresentationContainer={connectionFormService.optionsPresentationContainer} />;
}
