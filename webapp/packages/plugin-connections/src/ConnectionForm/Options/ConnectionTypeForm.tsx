/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import { BoundSelect, Select, useTranslate } from '@cloudbeaver/core-blocks';
import { ColorIndicator } from '@dbeaver/ui-kit';
import {
  connectionTypeColor,
  DEFAULT_TYPE_ID,
  MAPPED_PREDEFINED_UNSET_COLOR,
  useConnectionTypes,
  useConnectionTypeTheme,
} from '@cloudbeaver/core-connections';
import type { ConnectionConfigInput } from '@cloudbeaver/core-sdk';

import type { ConnectionSelectTranslationSource } from '../../PublicConnectionForm/DATA_CONTEXT_PUBLIC_CONNECTION_FORM_RENDER_BINDING.js';

interface Props {
  config: ConnectionConfigInput;
  translationSource?: ConnectionSelectTranslationSource;
}

export const ConnectionTypeForm = observer<Props>(function ConnectionTypeForm({ config, translationSource }) {
  const translate = useTranslate();
  const types = Array.from(useConnectionTypes().values());
  const theme = useConnectionTypeTheme();

  const props: React.ComponentProps<typeof Select<(typeof types)[number], 'connectionType', ConnectionConfigInput>> = {
    items: types,
    name: 'connectionType',
    state: config,
    keySelector: t => t.id,
    valueSelector: t => (t.id === DEFAULT_TYPE_ID ? `${t.name} (${translate('ui_default')})` : t.name),
    iconSelector: t => {
      const color = connectionTypeColor(t, theme);
      return <ColorIndicator className="tw:w-3.5! tw:h-3.5!" color={color ?? MAPPED_PREDEFINED_UNSET_COLOR} />;
    },
    children: translate('plugin_connections_connection_type_label'),
  };

  return translationSource ? <BoundSelect {...props} translationSource={translationSource} /> : <Select {...props} />;
});
