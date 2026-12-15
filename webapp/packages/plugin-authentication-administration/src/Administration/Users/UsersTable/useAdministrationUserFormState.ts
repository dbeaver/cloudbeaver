/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { useEffect, useMemo } from 'react';

import { useService, useContainer } from '@cloudbeaver/core-di';

import { AdministrationUserFormService } from '../UserForm/AdministrationUserFormService.js';
import { AdministrationUserFormState } from '../UserForm/AdministrationUserFormState.js';

export function useAdministrationUserFormState(id: string | null, configure?: (state: AdministrationUserFormState) => any) {
  const administrationUserFormService = useService(AdministrationUserFormService);
  const serviceProvider = useContainer();
  const formState = useMemo(() => {
    const state = new AdministrationUserFormState(serviceProvider, administrationUserFormService, {
      userId: id,
    });
    configure?.(state);
    return state;
  }, [serviceProvider, administrationUserFormService, id]);

  useEffect(() => () => void formState.dispose(), [formState]);

  return formState;
}
