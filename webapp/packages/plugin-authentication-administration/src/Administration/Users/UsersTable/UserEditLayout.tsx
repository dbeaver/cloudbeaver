/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { PropsWithChildren } from 'react';

import { ColoredContainer, GroupBack, GroupTitle, Text, useTranslate } from '@cloudbeaver/core-blocks';

interface Props extends PropsWithChildren {
  userId: string;
  onClose: () => void;
}

export function UserEditLayout({ userId, onClose, children }: Props): React.JSX.Element {
  const translate = useTranslate();

  return (
    <ColoredContainer aria-label={translate('plugin_authentication_administration_user_form_edit_label')} vertical parent noWrap surface gap compact>
      <GroupTitle header keepSize>
        <GroupBack onClick={onClose}>
          <Text truncate>
            {translate('ui_edit')}
            {userId ? ` "${userId}"` : ''}
          </Text>
        </GroupBack>
      </GroupTitle>
      {children}
    </ColoredContainer>
  );
}
