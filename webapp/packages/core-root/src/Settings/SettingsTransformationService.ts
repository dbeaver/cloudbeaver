/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { SyncExecutor } from '@cloudbeaver/core-executor';
import {
  getObjectPropertyOptionName,
  getObjectPropertyOptionValue,
  getObjectPropertyType,
  type IObjectPropertyInfo,
  type ObjectPropertyControlInfo,
} from '@cloudbeaver/core-sdk';
import {
  ESettingsValueType,
  type ISettingDescription,
  ROOT_SETTINGS_GROUP,
  type SettingDescriptionTransformer,
  type SettingsGroup,
} from '@cloudbeaver/core-settings';

@injectable()
export class SettingsTransformationService {
  readonly onChange = new SyncExecutor<void>();
  private revision = 0;
  private overrideGroups: Map<string, { readonly value: SettingsGroup; released: boolean }>;
  private settingTransformers: Map<string, SettingDescriptionTransformer>;

  constructor() {
    this.overrideGroups = new Map();
    this.settingTransformers = new Map();
  }

  get contributionRevision(): number {
    return this.revision;
  }

  setGroupOverride(group: string, override: SettingsGroup): () => void {
    const previous = this.overrideGroups.get(group);
    const entry = { value: override, released: false };
    this.overrideGroups.set(group, entry);

    if (previous?.value !== override) {
      this.revision++;

      try {
        this.onChange.execute();
      } catch (error) {
        if (this.overrideGroups.get(group) === entry) {
          if (previous && !previous.released) {
            this.overrideGroups.set(group, previous);
          } else {
            this.overrideGroups.delete(group);
          }

          this.revision++;
        }

        throw error;
      }
    }

    return () => {
      entry.released = true;

      if (this.overrideGroups.get(group) !== entry) {
        return;
      }

      this.overrideGroups.delete(group);
      this.revision++;
      this.onChange.execute();
    };
  }

  setSettingTransformer(key: string, transformer: SettingDescriptionTransformer): () => void {
    if (this.settingTransformers.has(key)) {
      throw new Error('Setting transformer already exists');
    }

    const entry = (setting: ISettingDescription<any>) => transformer(setting);
    this.settingTransformers.set(key, entry);
    this.revision++;

    const remove = () => {
      if (this.settingTransformers.get(key) !== entry) {
        return false;
      }

      this.settingTransformers.delete(key);
      this.revision++;

      return true;
    };

    try {
      this.onChange.execute();
    } catch (error) {
      if (remove()) {
        try {
          this.onChange.execute();
        } catch (rollbackError) {
          throw new AggregateError([error, rollbackError], 'Setting transformer registration and rollback notification failed', { cause: error });
        }
      }

      throw error;
    }

    return () => {
      if (remove()) {
        this.onChange.execute();
      }
    };
  }

  mapSetting(
    groups: Map<string, SettingsGroup>,
    property: Omit<IObjectPropertyInfo, 'scopes'> & { scopes?: string[] | null },
  ): ISettingDescription<any> | null {
    const key = property.id!;
    const transformer = this.settingTransformers.get(key);

    const setting: ISettingDescription<any> = {
      key,
      access: {
        scope: this.mapSettingScope(property.scopes || []),
      },
      group: this.getSettingGroup(groups, property.category),
      type: convertObjectPropertyInfoType(property),

      name: property.displayName!,
      description: property.description!,
      options:
        property.validValues?.map(value => ({ value: String(getObjectPropertyOptionValue(value)), name: getObjectPropertyOptionName(value) })) || [],
    };

    if (transformer) {
      return transformer(setting);
    }

    return setting;
  }

  private getSettingGroup(groups: Map<string, SettingsGroup>, group?: string | null): SettingsGroup {
    if (!group) {
      return ROOT_SETTINGS_GROUP;
    }

    const overrideGroup = this.overrideGroups.get(group)?.value;

    if (overrideGroup) {
      return overrideGroup;
    }

    return groups.get(group) || ROOT_SETTINGS_GROUP;
  }

  private mapSettingScope(scopes: string[]): string[] {
    if (scopes.length === 0) {
      return ['server'];
    }

    return scopes.map(scope => {
      switch (scope) {
        case 'global':
          return 'server';
        case 'user':
          return 'client';
        default:
          return scope;
      }
    });
  }
}

function convertObjectPropertyInfoType(property: ObjectPropertyControlInfo): ESettingsValueType {
  switch (getObjectPropertyType(property)) {
    case 'selector':
      return ESettingsValueType.Select;
    case 'checkbox':
      return ESettingsValueType.Checkbox;
    case 'textarea':
      return ESettingsValueType.Textarea;
    case 'input':
    default:
      return ESettingsValueType.Input;
  }
}
