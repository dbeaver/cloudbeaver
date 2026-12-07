/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { makeObservable, observable } from 'mobx';
import { HashMap, Option } from 'effect';

import { injectable } from '@cloudbeaver/core-di';
import { SettingsSource } from '@cloudbeaver/core-settings';

@injectable()
export class ServerDefaultSettingsService extends SettingsSource {
  private settings = HashMap.empty<string, unknown>();
  private projection: HashMap.HashMap<string, unknown> | undefined;
  private keys: readonly string[] = [];

  constructor() {
    super();
    makeObservable<this, 'settings'>(this, {
      settings: observable.ref,
    });
  }

  override has(key: string): boolean {
    return HashMap.has(this.settings, key);
  }

  getValue(key: string): any {
    return HashMap.get(this.settings, key).pipe(Option.getOrUndefined);
  }

  protected getSnapshot(): any {
    return Object.fromEntries(this.keys.map(key => [key, this.getValue(key)]));
  }

  acceptDefaults(defaults: HashMap.HashMap<string, unknown>, keys: readonly string[]): void {
    if (this.projection === defaults) {
      return;
    }

    this.update(() => {
      this.projection = defaults;
      this.keys = keys;
      this.settings = HashMap.map(defaults, value => structuredClone(value));
    });
  }
}
