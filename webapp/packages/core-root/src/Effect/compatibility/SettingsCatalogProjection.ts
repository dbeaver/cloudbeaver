/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ConditionType, type IObjectPropertyInfo, ObjectPropertyLength } from '@cloudbeaver/core-sdk';
import { getProductSettings } from '@cloudbeaver/core-sdk/effect/root';
import { type ISettingDescription, ROOT_SETTINGS_GROUP, type SettingsGroup } from '@cloudbeaver/core-settings';
import { getPathParent } from '@cloudbeaver/core-utils';
import { Schema } from 'effect';
import { runInAction } from 'mobx';

import type { SettingsTransformationService } from '../../Settings/SettingsTransformationService.js';
import type { SettingsCatalogPreparedProjection, SettingsCatalogValue } from '../state/SettingsCatalogState.js';

export type SettingsCatalogProperty = Omit<IObjectPropertyInfo, 'scopes'> & { scopes: string[] | null };

export type CompatibleSettingsCatalog = {
  groups: { id: string; displayName: string }[];
  settings: SettingsCatalogProperty[];
};

const lengths: Readonly<Record<string, ObjectPropertyLength>> = {
  LONG: ObjectPropertyLength.Long,
  MEDIUM: ObjectPropertyLength.Medium,
  MULTILINE: ObjectPropertyLength.Multiline,
  SHORT: ObjectPropertyLength.Short,
  TINY: ObjectPropertyLength.Tiny,
} satisfies Record<SettingsCatalogValue['settings'][number]['length'], ObjectPropertyLength>;

const conditions: Readonly<Record<string, ConditionType>> = { HIDE: ConditionType.Hide, READ_ONLY: ConditionType.ReadOnly } satisfies Record<
  NonNullable<SettingsCatalogValue['settings'][number]['conditions']>[number]['conditionType'],
  ConditionType
>;

export class SettingsCatalogProjection {
  private catalog: SettingsCatalogValue | undefined;
  private groups = new Map<string, SettingsGroup>();

  constructor(private readonly transformations: SettingsTransformationService) {}

  static clone(catalog: SettingsCatalogValue): CompatibleSettingsCatalog {
    const wire = structuredClone(Schema.encodeSync(getProductSettings.result)({ settings: catalog }).settings);
    return {
      groups: wire.groups.map(group => ({ ...group })),
      settings: wire.settings.map(property => ({
        ...property,
        length: SettingsCatalogProjection.enumValue(lengths, property.length),
        features: [...property.features],
        validValues: property.validValues === null ? null : [...property.validValues],
        scopes: property.scopes === null ? null : [...property.scopes],
        conditions:
          property.conditions === null
            ? null
            : property.conditions.map(condition => ({
                ...condition,
                conditionType: SettingsCatalogProjection.enumValue(conditions, condition.conditionType),
              })),
      })),
    };
  }

  project(catalog: SettingsCatalogValue): SettingsCatalogPreparedProjection {
    return runInAction(() => {
      const changed = this.catalog !== catalog;
      const groups = changed ? new Map<string, SettingsGroup>() : this.groups;

      try {
        if (changed) {
          for (const group of [...catalog.groups].sort((a, b) => a.id.localeCompare(b.id))) {
            const parent = groups.get(getPathParent(group.id));
            const owner = parent && ROOT_SETTINGS_GROUP.has(parent.id) ? parent : ROOT_SETTINGS_GROUP;
            groups.set(group.id, owner.createSubGroup(group.displayName));
          }
        }

        const settings = SettingsCatalogProjection.clone(catalog)
          .settings.map(property => this.transformations.mapSetting(groups, property))
          .filter((setting): setting is ISettingDescription<any> => setting !== null);

        let accepted = false;

        return {
          descriptors: settings,
          accept: () =>
            runInAction(() => {
              if (accepted) {
                return;
              }

              accepted = true;

              if (changed) {
                this.release(this.groups);
                this.groups = groups;
                this.catalog = catalog;
              }
            }),
          discard: () =>
            runInAction(() => {
              if (!accepted && changed) {
                this.release(groups);
              }
            }),
        };
      } catch (cause) {
        if (changed) {
          this.release(groups);
        }

        throw cause;
      }
    });
  }

  dispose(): void {
    runInAction(() => {
      this.release(this.groups);
      this.groups = new Map();
      this.catalog = undefined;
    });
  }

  private release(groups: Map<string, SettingsGroup>): void {
    for (const group of [...groups.values()].reverse()) {
      group.parent?.deleteSubGroup(group.id);
    }
  }

  private static enumValue<T>(values: Readonly<Record<string, T>>, key: string): T {
    const value = Object.hasOwn(values, key) ? values[key] : undefined;

    if (value === undefined) {
      throw new TypeError(`Unknown settings property enum value: ${key}`);
    }

    return value;
  }
}
