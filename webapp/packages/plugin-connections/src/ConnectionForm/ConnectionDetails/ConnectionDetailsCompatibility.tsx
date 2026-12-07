/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useService } from '@cloudbeaver/core-di';
import type { TranslateFn } from '@cloudbeaver/core-localization';

import { ConnectionFormService } from '../ConnectionFormService.js';
import type { IConnectionFormProps } from '../IConnectionFormState.js';
import { ConnectionDetailsView } from './ConnectionDetailsView.js';

interface IConnectionDetailsCompatibilityProps {
  formState: IConnectionFormProps['formState'];
  translate: TranslateFn;
}

export function ConnectionDetailsCompatibility({ formState, translate }: IConnectionDetailsCompatibilityProps): React.ReactElement {
  const connectionFormService = useService(ConnectionFormService);

  return <ConnectionDetailsView formState={formState} translate={translate} connectionContainer={connectionFormService.connectionContainer} />;
}
