/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useContext } from 'react';

import { Container, Group } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { EditorLoader } from '@cloudbeaver/plugin-codemirror6';

import type { ISqlEditorTabState } from '../../ISqlEditorTabState.js';
import { SqlResultRecordsContext } from '../SqlResultRecordsContext.js';
import { OutputLogsService } from './OutputLogsService.js';
import { OutputLogsToolbar } from './OutputLogsToolbar.js';
import { useOutputLogs } from './useOutputLogs.js';
import { useOutputLogsPanelState } from './useOutputLogsPanelState.js';

interface Props {
  sqlEditorTabState: ISqlEditorTabState;
}

export const OutputLogsPanel = observer<Props>(function OutputLogsPanel({ sqlEditorTabState }) {
  useContext(SqlResultRecordsContext);
  const outputLogsService = useService(OutputLogsService);
  const outputLogs = useOutputLogs(sqlEditorTabState);

  const state = useOutputLogsPanelState(outputLogs, sqlEditorTabState);

  return (
    <Container className="theme-background-secondary" overflow vertical noWrap dense parent gap>
      <OutputLogsToolbar state={state} sqlEditorTabState={sqlEditorTabState} />
      <Group box overflow>
        <EditorLoader
          value={state.resultValue}
          foldGutter={false}
          lineWrapping={outputLogsService.settings.wrapMode}
          highlightActiveLine={false}
          readonly
        />
      </Group>
    </Container>
  );
});
