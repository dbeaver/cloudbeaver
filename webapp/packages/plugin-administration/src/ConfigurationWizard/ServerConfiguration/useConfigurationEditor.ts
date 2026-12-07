/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomValue } from '@effect/atom-react';
import type { ConfigurationEditor } from './ConfigurationEditor.js';

export function useConfigurationEditor(editor: ConfigurationEditor) {
  return useAtomValue(editor.snapshot);
}
