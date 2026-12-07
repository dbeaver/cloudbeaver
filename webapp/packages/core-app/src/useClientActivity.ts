/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useEffect } from 'react';

import type { ClientActivityService } from '@cloudbeaver/core-client-activity';
import { throttle } from '@cloudbeaver/core-utils';

const UPDATE_THROTTLE = 300;
const ACTIVITY_EVENTS = ['mousemove', 'click', 'keydown', 'scroll', 'touchstart'] as const;

export function useClientActivity(clientActivity: Pick<ClientActivityService, 'updateActivity'>): void {
  useEffect(() => {
    let active = true;
    const updateActivity = throttle(() => {
      if (active) {
        clientActivity.updateActivity();
      }
    }, UPDATE_THROTTLE);

    for (const event of ACTIVITY_EVENTS) {
      document.addEventListener(event, updateActivity);
    }

    return () => {
      active = false;

      for (const event of ACTIVITY_EVENTS) {
        document.removeEventListener(event, updateActivity);
      }
    };
  }, [clientActivity]);
}
