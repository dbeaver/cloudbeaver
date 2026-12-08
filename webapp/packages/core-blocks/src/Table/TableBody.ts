/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement } from 'react';

export const TableBody: React.FC<React.ComponentProps<'tbody'>> = function TableBody(props) {
  return createElement('tbody', { ...props });
};
