/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { ConditionType, IObjectPropertyInfo, ObjectPropertyLength } from '@cloudbeaver/core-sdk';
import type { getConnectionDriverProperties } from '@cloudbeaver/core-sdk/effect/connections';

import { readConnectionConfiguration } from './runConnectionCommand.js';

export async function readEffectiveDriverProperties(
  session: EffectSession,
  variables: getConnectionDriverProperties.Variables,
): Promise<IObjectPropertyInfo[]> {
  const { properties } = await readConnectionConfiguration(
    session,
    () => {
      if (!session.active) {
        throw new Error('The connection driver properties session is no longer active');
      }
    },
    api => api.getConnectionDriverProperties(variables),
  );

  return properties.map((property): IObjectPropertyInfo => ({
    ...property,
    length: property.length as ObjectPropertyLength,
    features: [...property.features],
    validValues: property.validValues && [...property.validValues],
    conditions: property.conditions?.map(condition => ({ ...condition, conditionType: condition.conditionType as ConditionType })),
  }));
}
