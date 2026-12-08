/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { type ButtonHTMLAttributes, createElement, type ReactNode } from 'react';

import { Icon } from './Icon.js';
import { s } from './s.js';
import classes from './TimerIcon.module.css';
import { useS } from './useS.js';

interface Props {
  state: 'play' | 'stop';
  interval: ReactNode;
}

export const TimerIcon = observer<Props & ButtonHTMLAttributes<HTMLDivElement>>(function TimerIcon({ state, interval, ...rest }) {
  const styles = useS(classes);

  return createElement(
    'div',
    { className: s(styles, { timer: true }), ...rest },
    createElement(Icon, { className: s(styles, { icon: true }), name: '/icons/timer_m.svg#root', viewBox: '0 0 24 24' }),
    createElement(
      'div',
      { className: s(styles, { state: true }) },
      createElement(Icon, { className: s(styles, { icon: true }), name: `/icons/timer-${state}_m.svg#root`, viewBox: '0 0 12 12' }),
    ),
    createElement('div', { className: s(styles, { interval: true }) }, interval),
  );
});
