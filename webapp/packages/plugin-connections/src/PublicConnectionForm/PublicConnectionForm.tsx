/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useCallback, useSyncExternalStore } from 'react';

import { ColoredContainer, Loader, s, useS } from '@cloudbeaver/core-blocks';

import { ConnectionForm } from '../ConnectionForm/ConnectionForm.js';
import styles from './PublicConnectionForm.module.css';
import type { PublicConnectionFormService } from './PublicConnectionFormService.js';
import type { ConnectionConfigInput } from '@cloudbeaver/core-sdk';

interface IPublicConnectionFormProps {
  publicConnectionFormService: Pick<PublicConnectionFormService, 'getSnapshot' | 'subscribe' | 'close' | 'save'>;
}

export const PublicConnectionForm: React.FC<IPublicConnectionFormProps> = function PublicConnectionForm({ publicConnectionFormService }) {
  const style = useS(styles);
  const formState = useSyncExternalStore(publicConnectionFormService.subscribe, publicConnectionFormService.getSnapshot);
  const close = useCallback(() => publicConnectionFormService.close(true), [publicConnectionFormService]);
  const save = useCallback(
    async (state: ConnectionConfigInput, isCreate?: boolean) => {
      if (isCreate) {
        await publicConnectionFormService.close(true);
      }

      await publicConnectionFormService.save();
    },
    [publicConnectionFormService],
  );

  return (
    <ColoredContainer className={s(style, { loader: true })}>
      <Loader className={s(style, { loader: true })} loading={!formState}>
        {formState && <ConnectionForm key={formState.id} formState={formState} onSave={save} onCancel={close} />}
      </Loader>
    </ColoredContainer>
  );
};
