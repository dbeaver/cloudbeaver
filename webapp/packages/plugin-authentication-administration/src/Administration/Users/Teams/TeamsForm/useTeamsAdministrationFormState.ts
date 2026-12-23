/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useEffect, useMemo } from 'react';

import { useService, useContainer } from '@cloudbeaver/core-di';

import { TeamsAdministrationFormService } from './TeamsAdministrationFormService.js';
import { TeamsAdministrationFormState } from './TeamsAdministrationFormState.js';

export function useTeamsAdministrationFormState(id: string | null, configure?: (state: TeamsAdministrationFormState) => any) {
  const teamsAdministrationFormService = useService(TeamsAdministrationFormService);
  const serviceProvider = useContainer();
  const formState = useMemo(() => {
    const state = new TeamsAdministrationFormState(serviceProvider, teamsAdministrationFormService, {
      teamId: id,
    });
    configure?.(state);
    return state;
  }, [serviceProvider, teamsAdministrationFormService, id]);

  useEffect(() => () => void formState.dispose(), [formState]);

  return formState;
}
