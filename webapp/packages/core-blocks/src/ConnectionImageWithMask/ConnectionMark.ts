/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement } from 'react';

import { s } from '../s.js';
import { useS } from '../useS.js';
import style from './ConnectionMark.module.css';

interface Props {
  connected: boolean;
  className?: string;
}

export const ConnectionMark = observer<Props>(function ConnectionMark({ connected, className }) {
  const styles = useS(style);

  return createElement('div', { className: s(styles, { status: true, connected }, className) });
});
