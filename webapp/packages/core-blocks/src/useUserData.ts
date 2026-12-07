/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useEffect, useRef } from 'react';

import { type IUserDataStorage, UserDataService } from '@cloudbeaver/core-authentication';
import { useService } from '@cloudbeaver/core-di';

import { type ActiveUserLoad, useActiveUser, useActiveUserWith } from './Authentication/useActiveUser.js';
import { useObjectRef } from './useObjectRef.js';

type UserDataAccess = Pick<UserDataService, 'getUserData' | 'withStorage'>;

export interface IUserDataBinding {
  readonly bindActiveUser: () => ActiveUserLoad;
  readonly bindUserData: () => UserDataAccess;
}

export function useUserData<T extends Record<any, any>>(
  key: string,
  defaultValue: () => T,
  onUpdate?: (data: T) => void,
  validate?: (data: T) => boolean,
  storage?: IUserDataStorage,
): T {
  const optionsRef = useObjectRef({ defaultValue, onUpdate, validate });
  useActiveUser();
  const userDataService = useService(UserDataService);

  return useUserDataStore(userDataService, optionsRef, key, defaultValue, validate, storage);
}

export function useUserDataWith<T extends Record<any, any>>(
  binding: IUserDataBinding,
  key: string,
  defaultValue: () => T,
  onUpdate?: (data: T) => void,
  validate?: (data: T) => boolean,
  storage?: IUserDataStorage,
): T {
  const optionsRef = useObjectRef({ defaultValue, onUpdate, validate });
  useActiveUserWith(binding.bindActiveUser);
  const userDataService = binding.bindUserData();

  return useUserDataStore(userDataService, optionsRef, key, defaultValue, validate, storage);
}

function useUserDataStore<T extends Record<any, any>>(
  userDataService: UserDataAccess,
  optionsRef: { onUpdate?: (data: T) => void },
  key: string,
  defaultValue: () => T,
  validate?: (data: T) => boolean,
  storage?: IUserDataStorage,
): T {
  const ref = useRef<T | null>(null);
  const source = storage ? userDataService.withStorage(storage) : userDataService;
  const data = source.getUserData(key, defaultValue, validate);

  useEffect(() => {
    if (ref.current !== data) {
      ref.current = data;
      optionsRef.onUpdate?.(data);
    }
  }, [data, optionsRef]);

  return data;
}
