/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IProperty } from '@cloudbeaver/core-blocks';
import { getObjectPropertyDefaultValue } from '@cloudbeaver/core-sdk';

import type { TransferProcessor } from './useTransferProcessors.js';

export function getTransferProcessorProperties(processor: TransferProcessor): IProperty[] {
  return (processor.properties ?? []).flatMap(property => {
    if (!property?.id) {
      return [];
    }

    const defaultValue = getObjectPropertyDefaultValue(property);

    return [
      {
        id: property.id,
        key: property.id,
        displayName: property.displayName,
        description: property.description,
        validValues: property.validValues?.slice(),
        defaultValue,
        valuePlaceholder: defaultValue,
      },
    ];
  });
}
