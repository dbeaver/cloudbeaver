/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { ConditionType, IObjectPropertyInfo, ObjectPropertyLength } from '@cloudbeaver/core-sdk';
import { type getConnectionDriverProperties, requestConnectionConfiguration } from '@cloudbeaver/core-sdk/effect/connections';
import { Effect } from 'effect';

export function readEffectiveDriverProperties(
  session: EffectSession,
  variables: getConnectionDriverProperties.Variables,
  current: () => boolean,
): Effect.Effect<IObjectPropertyInfo[], unknown> {
  const enter = () => {
    if (!session.active || !current()) {
      throw new Error('The connection driver properties session is no longer active');
    }
  };

  return session.run(
    Effect.gen(function* effectiveDriverProperties() {
      const { properties } = yield* requestConnectionConfiguration(enter, api => api.getConnectionDriverProperties(variables));
      yield* Effect.try(enter);

      return properties.map((property): IObjectPropertyInfo => ({
        ...property,
        length: property.length as ObjectPropertyLength,
        features: [...property.features],
        validValues: property.validValues && [...property.validValues],
        conditions: property.conditions?.map(condition => ({ ...condition, conditionType: condition.conditionType as ConditionType })),
      }));
    }),
  );
}
