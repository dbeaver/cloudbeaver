/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { action, makeObservable, observable } from 'mobx';

@injectable()
export class BaseFeatures {
  private features = new Set<string>();

  constructor() {
    makeObservable<this, 'features'>(this, { features: observable.ref, set: action });
  }

  has(id: string): boolean {
    return this.features.has(id);
  }

  set(ids: readonly string[]): void {
    this.features = new Set(ids);
  }
}
