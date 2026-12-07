/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Schema } from 'effect';

import { ConditionType, DriverConfigurationType, ObjectPropertyLength } from '@cloudbeaver/core-sdk';
import { DatabaseDriver, type DriverPropertyInfo } from '@cloudbeaver/core-sdk/effect/connections';

import type { DBDriverCompatibility, DriverPropertyCompatibility } from './types/DriverCompatibility.js';

const encodeDriver = Schema.encodeSync(DatabaseDriver);
type DriverWireProperty = NonNullable<ReturnType<typeof encodeDriver>['mainProperties']>[number];

const configurationTypes: Readonly<Record<string, DriverConfigurationType>> = {
  MANUAL: DriverConfigurationType.Manual,
  URL: DriverConfigurationType.Url,
} satisfies Record<NonNullable<DatabaseDriver['configurationTypes'][number]>, DriverConfigurationType>;

const propertyLengths: Readonly<Record<string, ObjectPropertyLength>> = {
  LONG: ObjectPropertyLength.Long,
  MEDIUM: ObjectPropertyLength.Medium,
  MULTILINE: ObjectPropertyLength.Multiline,
  SHORT: ObjectPropertyLength.Short,
  TINY: ObjectPropertyLength.Tiny,
} satisfies Record<DriverPropertyInfo['length'], ObjectPropertyLength>;

const conditionTypes: Readonly<Record<string, ConditionType>> = {
  HIDE: ConditionType.Hide,
  READ_ONLY: ConditionType.ReadOnly,
} satisfies Record<NonNullable<DriverPropertyInfo['conditions']>[number]['conditionType'], ConditionType>;

export function toCompatibleDriver(driver: DatabaseDriver): DBDriverCompatibility {
  const wire = structuredClone(encodeDriver(driver));
  const { mainProperties, providerProperties, driverProperties, ...base } = wire;

  const compatible: DBDriverCompatibility = {
    ...base,
    applicableAuthModels: [...wire.applicableAuthModels],
    applicableNetworkHandlers: [...wire.applicableNetworkHandlers],
    configurationTypes: wire.configurationTypes.map(type => (type === null ? null : getEnumValue(configurationTypes, type))),
  };

  if ('mainProperties' in wire) {
    compatible.mainProperties = mainProperties?.map(toCompatibleProperty);
  }

  if ('providerProperties' in wire) {
    compatible.providerProperties = providerProperties?.map(toCompatibleProperty);
  }

  if ('driverProperties' in wire) {
    compatible.driverProperties = driverProperties?.map(toCompatibleProperty);
  }

  return compatible;
}

export function toCompatibleProperty(property: DriverWireProperty): DriverPropertyCompatibility {
  return {
    ...property,
    length: getEnumValue(propertyLengths, property.length),
    features: [...property.features],
    validValues: property.validValues === null ? null : [...property.validValues],
    supportedConfigurationTypes: property.supportedConfigurationTypes === null ? null : [...property.supportedConfigurationTypes],
    conditions:
      property.conditions === null
        ? null
        : property.conditions.map(condition => ({ ...condition, conditionType: getEnumValue(conditionTypes, condition.conditionType) })),
  };
}

function getEnumValue<T>(values: Readonly<Record<string, T>>, value: string): T {
  const result = Object.hasOwn(values, value) ? values[value] : undefined;

  if (result === undefined) {
    throw new TypeError(`Unknown enum value: ${value}`);
  }

  return result;
}
