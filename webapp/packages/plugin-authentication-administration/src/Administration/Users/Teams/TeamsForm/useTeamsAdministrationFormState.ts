/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAuthenticationAdministration } from '@cloudbeaver/core-blocks';
import { useEffect, useState } from 'react';

import { useService } from '@cloudbeaver/core-di';

import { TeamsAdministrationFormService } from './TeamsAdministrationFormService.js';
import { TeamsAdministrationFormState } from './TeamsAdministrationFormState.js';

export function useTeamsAdministrationFormState(
  id: string | null,
  configure?: (state: TeamsAdministrationFormState) => void,
): TeamsAdministrationFormState {
  const teamsAdministrationFormService = useService(TeamsAdministrationFormService);
  const commands = useAuthenticationAdministration();
  const create = () => {
    const form = new TeamsAdministrationFormState(teamsAdministrationFormService, { teamId: id });
    configure?.(form);

    return form;
  };

  const [form, setForm] = useState(create);
  useEffect(
    () => () => {
      void form.dispose();
    },
    [form],
  );

  if (form.state.teamId !== id || form.commands !== commands) {
    const replacement = create();
    setForm(replacement);

    return replacement;
  }

  return form;
}
