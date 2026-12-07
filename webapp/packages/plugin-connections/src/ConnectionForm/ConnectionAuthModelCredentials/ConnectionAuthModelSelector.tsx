/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { BoundSelect, Select, usePermission, useTranslate } from '@cloudbeaver/core-blocks';
import { useDatabaseAuthModels } from '@cloudbeaver/core-connections';
import { EAdminPermission } from '@cloudbeaver/core-root';

import type { ConnectionSelectTranslationSource } from '../../PublicConnectionForm/DATA_CONTEXT_PUBLIC_CONNECTION_FORM_RENDER_BINDING.js';

interface Props {
  authModelCredentialsState: { authModelId?: string };
  applicableAuthModels: string[];
  readonlyAuthModelId?: boolean;
  readonly?: boolean;
  disabled?: boolean;
  onAuthModelChange?: (authModelId: string | undefined) => void;
  translationSource?: ConnectionSelectTranslationSource;
}

export const ConnectionAuthModelSelector = observer<Props>(function ConnectionAuthModelSelector({
  authModelCredentialsState,
  applicableAuthModels,
  onAuthModelChange,
  readonlyAuthModelId,
  readonly,
  disabled,
  translationSource,
}) {
  const adminPermission = usePermission(EAdminPermission.admin);
  const t = useTranslate();

  const availableAuthModels = useDatabaseAuthModels(applicableAuthModels).filter(model => adminPermission || !model.requiresLocalConfiguration);

  if (availableAuthModels.length <= 1) {
    return null;
  }

  const props: React.ComponentProps<typeof Select<string, (typeof availableAuthModels)[number]>> = {
    value: authModelCredentialsState.authModelId,
    items: availableAuthModels,
    keySelector: model => model.id,
    valueSelector: model => model.displayName,
    titleSelector: model => model.description,
    readOnly: readonly || readonlyAuthModelId,
    disabled,
    'aria-label': t('plugin_connections_connection_form_part_main_auth_model'),
    tiny: true,
    fill: true,
    onSelect: onAuthModelChange,
    children: t('plugin_connections_connection_form_part_main_auth_model'),
  };

  return translationSource ? <BoundSelect {...props} translationSource={translationSource} /> : <Select {...props} />;
});
