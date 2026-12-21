/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import {
  authenticationAdministration,
  type AdministrationCommands,
} from '@cloudbeaver/core-authentication/Effect/composition/AuthenticationAdministration.js';
import { activeUserSnapshot } from '@cloudbeaver/core-authentication/Effect/state/activeUserState.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { useAtomValue } from '@effect/atom-react';

export function useAuthenticationAdministration(): AdministrationCommands {
  const session = useEffectSession();
  useAtomValue(activeUserSnapshot);

  return authenticationAdministration(session);
}
