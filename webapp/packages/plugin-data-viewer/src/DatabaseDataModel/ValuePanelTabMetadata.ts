/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IMetadataStore, MetadataValueGetter, schema } from '@cloudbeaver/core-utils';

export class ValuePanelTabMetadata extends Map<string, unknown> implements IMetadataStore<string, unknown> {
  override get(key: string, defaultValue?: MetadataValueGetter<string, unknown>, validator?: schema.ZodObject): unknown {
    const value = super.get(key);

    if (this.has(key) && (!validator || validator.safeParse(value).success)) {
      return value;
    }

    if (!defaultValue) {
      throw new Error('MetadataMap: defaultValue should be provided if defaultValueGetter not set');
    }

    const initial = defaultValue(key, this);
    this.set(key, initial);

    return initial;
  }
}
