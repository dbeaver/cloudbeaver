/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement, Fragment } from 'react';

import { Button, GroupItem, Textarea, UploadArea, useTranslate } from '@cloudbeaver/core-blocks';
import type { NetworkHandlerConfigInput } from '@cloudbeaver/core-sdk';
import { getTextFileReadingProcess } from '@cloudbeaver/core-utils';

interface Props {
  state: NetworkHandlerConfigInput;
  saved?: boolean;
  disabled?: boolean;
  readonly?: boolean;
}

// @TODO take it as a foundation for the core component TextUploader
export const SSHKeyUploader = observer<Props>(function SSHKeyUploader({ state, saved, disabled, readonly }) {
  const translate = useTranslate();

  async function handleKeyUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    if (!file) {
      throw new Error('File is not found');
    }

    const process = getTextFileReadingProcess(file);
    const key = await process.promise;

    if (key) {
      state.key = key;
    }
  }

  return createElement(
    Fragment,
    null,
    createElement(
      Textarea<'key', NetworkHandlerConfigInput>,
      {
        name: 'key',
        state,
        disabled,
        readOnly: readonly,
        description: saved ? translate('ui_processing_saved') : undefined,
        required: state.savePassword && !saved,
        medium: true,
      },
      translate('plugin_network_handlers_ssh_tunnel_private_key'),
    ),
    createElement(
      GroupItem,
      null,
      createElement(
        UploadArea,
        { disabled: disabled || readonly, reset: true, onChange: handleKeyUpload },
        createElement(Button, { className: 'tw:w-max', tag: 'div', disabled: disabled || readonly, variant: 'secondary' }, translate('ui_file')),
      ),
    ),
  );
});
