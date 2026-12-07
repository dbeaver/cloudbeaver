/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ErrorContext } from '@cloudbeaver/core-blocks';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { NetworkHandlerDescriptor } from '@cloudbeaver/core-sdk';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomValue } from '@effect/atom-react';
import { useContext, useEffect } from 'react';

import {
  captureNetworkHandlerCatalog,
  emptyNetworkHandlerCatalog,
  networkHandlerCatalogAdmission,
  networkHandlerCatalogSnapshot,
} from '../state/networkHandlerCatalogState.js';

export function useNetworkHandlerCatalog(active: boolean): readonly NetworkHandlerDescriptor[] {
  const session = useEffectSession();
  const admission = useAtomValue(networkHandlerCatalogAdmission);
  const snapshot = useAtomValue(networkHandlerCatalogSnapshot);
  const errors = useContext(ErrorContext);

  useEffect(() => {
    if (session?.active && active && admission && !snapshot.fresh && !snapshot.loading && !snapshot.exception) {
      void captureNetworkHandlerCatalog(session)
        .load()
        .catch(() => {});
    }
  }, [active, admission, session, snapshot]);

  useEffect(() => {
    if (active && session?.active && snapshot.exception && errors) {
      const read = captureNetworkHandlerCatalog(session);
      errors.catch(new LoadingError(() => read.load(true), undefined, { cause: snapshot.exception }));
    }
  }, [active, errors, session, snapshot.exception]);

  return session?.active ? snapshot.rows : emptyNetworkHandlerCatalog.rows;
}
