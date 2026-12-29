/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { Translate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import type { IAIChatConversationMenuProps } from '@cloudbeaver/plugin-ai-chat';
import { MenuItem } from '@dbeaver/ui-kit';

import { NotebookTabService } from './NotebookTabService.js';

export const ConversationNotebookMenuItem = observer(function ConversationNotebookMenuItem({ conversation }: IAIChatConversationMenuProps) {
  const notebookTabService = useService(NotebookTabService);

  return (
    <MenuItem onClick={() => notebookTabService.openConversation(conversation.id)}>
      <Translate token="plugin_notebook_open_chat" />
    </MenuItem>
  );
});
