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

import { AdministrationUserFormService } from '../UserForm/AdministrationUserFormService.js';
import { AdministrationUserFormState } from '../UserForm/AdministrationUserFormState.js';

export function useAdministrationUserFormState(
  id: string | null,
  configure?: (state: AdministrationUserFormState) => void,
): AdministrationUserFormState {
  const administrationUserFormService = useService(AdministrationUserFormService);
  const commands = useAuthenticationAdministration();
  const create = () => {
    const form = new AdministrationUserFormState(administrationUserFormService, { userId: id });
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

  if (form.state.userId !== id || form.commands !== commands) {
    const replacement = create();
    setForm(replacement);

    return replacement;
  }

  return form;
}
