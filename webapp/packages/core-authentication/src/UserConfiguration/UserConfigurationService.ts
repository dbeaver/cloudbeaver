/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { Atom } from 'effect/reactivity';

import { activeUserSnapshot } from '../Effect/state/activeUserState.js';
import { captureUserConfiguration } from '../Effect/state/userConfiguration.js';
import { UserDataService } from '../UserDataService.js';
import { UserConfigurationStorage } from './UserConfigurationStorage.js';
import type { IUserDataStorage } from '../IUserDataStorage.js';

type Preferences = <T extends Record<string, any>>(key: string, initial: () => T, validate?: (value: T) => boolean, storage?: IUserDataStorage) => T;
export const userPreferences = Atom.make<Preferences | null>(null).pipe(Atom.keepAlive);

@injectable(() => [EffectCompatibilityBootstrap, UserDataService, UserConfigurationStorage])
export class UserConfigurationService {
  private release?: () => void;

  constructor(
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly userDataService: UserDataService,
    private readonly userConfigurationStorage: UserConfigurationStorage,
  ) {}

  register(): void {
    if (this.release) {
      return;
    }

    const application = this.effects.application;
    const store = this.userDataService.registerStorage(this.userConfigurationStorage);
    let detach: (() => void) | undefined;
    const stop = application.registry.subscribe(
      application.session,
      result => {
        detach?.();
        detach = undefined;

        if (result._tag !== 'Success' || !result.value.active) {
          return;
        }

        const session = result.value;
        const { registry } = session;
        let principal: string | null = null;
        const read: Preferences = (key, initial, validate, storage) => {
          if (!session.active || registry.get(userPreferences) !== read) {
            throw new Error('The preference session has been retired');
          }

          const source = storage ? this.userDataService.withStorage(storage) : this.userDataService;

          return source.getUserData(key, initial, validate);
        };

        registry.set(userPreferences, read);
        const unsubscribe = registry.subscribe(
          activeUserSnapshot,
          snapshot => {
            if (!session.active || !snapshot.fresh) {
              return;
            }

            const id = snapshot.user?.isAnonymous === false ? snapshot.user.userId : null;

            if (principal === id) {
              return;
            }

            principal = id;

            if (id === null) {
              store.stop();
            } else {
              void store.load(captureUserConfiguration(session, id)).catch(console.error);
            }
          },
          { immediate: true },
        );

        const retire = session.subscribeRetirement(() => store.stop());
        detach = () => {
          retire();
          unsubscribe();
          store.stop();

          if (session.active && registry.get(userPreferences) === read) {
            registry.set(userPreferences, null);
          }
        };
      },
      { immediate: true },
    );

    this.release = () => {
      stop();
      detach?.();
    };
  }

  dispose(): void {
    this.release?.();
    this.release = undefined;
  }
}
