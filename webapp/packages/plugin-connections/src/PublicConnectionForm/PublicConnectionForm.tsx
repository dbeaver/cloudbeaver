/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useCallback } from 'react';

import { ColoredContainer, Loader, s, useS } from '@cloudbeaver/core-blocks';
import { useCurrentServiceProvider } from '@cloudbeaver/core-di';

import { BoundConnectionForm } from '../ConnectionForm/BoundConnectionForm.js';
import { ConnectionForm } from '../ConnectionForm/ConnectionForm.js';
import { DATA_CONTEXT_PUBLIC_CONNECTION_FORM_RENDER_BINDING } from './DATA_CONTEXT_PUBLIC_CONNECTION_FORM_RENDER_BINDING.js';
import styles from './PublicConnectionForm.module.css';
import type { PublicConnectionFormService } from './PublicConnectionFormService.js';
import type { ConnectionConfigInput } from '@cloudbeaver/core-sdk';

interface IPublicConnectionFormProps {
  publicConnectionFormService: Pick<PublicConnectionFormService, 'formState' | 'close' | 'save'>;
}

export const PublicConnectionForm: React.FC<IPublicConnectionFormProps> = observer(function PublicConnectionForm({ publicConnectionFormService }) {
  const style = useS(styles);
  const formState = publicConnectionFormService.formState;
  const provider = useCurrentServiceProvider();
  const binding = formState?.dataContext.get(DATA_CONTEXT_PUBLIC_CONNECTION_FORM_RENDER_BINDING);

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
        {formState &&
          (binding && binding.provider === provider ? (
            <BoundConnectionForm formState={formState} services={binding.services} onSave={save} onCancel={close} />
          ) : (
            <ConnectionForm formState={formState} onSave={save} onCancel={close} />
          ))}
      </Loader>
    </ColoredContainer>
  );
});
