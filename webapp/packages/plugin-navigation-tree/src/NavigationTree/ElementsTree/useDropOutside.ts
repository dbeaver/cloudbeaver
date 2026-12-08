/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useLayoutEffect, useRef, useState } from 'react';

import { useMouse, useStateDelay } from '@cloudbeaver/core-blocks';

import type { useNavTreeDropBox } from '../useNavTreeDropBox.js';

const EDGE_OFFSET = 24;
const DROP_DELAY = 100;

export function useDropOutside(dndBox: ReturnType<typeof useNavTreeDropBox>) {
  const nestedRef = useRef<HTMLDivElement>(null);
  const mouse = useMouse();
  const y = mouse.state.position?.y;

  const previous = useRef({ visible: false, bottom: false });
  const [target, setTarget] = useState(() => ({ visible: dndBox.state.hasItem && dndBox.state.canDrop, bottom: false }));
  const showDropOutside = useStateDelay(target.visible, DROP_DELAY);
  const bottom = useStateDelay(target.bottom, DROP_DELAY);

  useLayoutEffect(() => {
    const height = nestedRef.current?.getBoundingClientRect().height;
    const eligible = dndBox.state.hasItem && dndBox.state.canDrop;
    const next = getDropTarget(eligible, y, height, previous.current);
    previous.current = { visible: showDropOutside, bottom: next.bottom };

    if (next.visible !== target.visible || next.bottom !== target.bottom) {
      setTarget(next);
    }
  }, [dndBox, showDropOutside, target, y]);

  const zoneActive = dndBox.state.hasItem && showDropOutside && dndBox.state.isOverCurrent;

  return {
    mouse,
    showDropOutside,
    zoneActive,
    bottom,
    nestedRef,
  };
}

function getDropTarget(eligible: boolean, y: number | undefined, height: number | undefined, previous: { visible: boolean; bottom: boolean }) {
  if (y === undefined || height === undefined) {
    return { visible: eligible, bottom: false };
  }

  if (y > height - EDGE_OFFSET) {
    return { visible: eligible, bottom: true };
  }

  if (y < EDGE_OFFSET) {
    return { visible: eligible, bottom: false };
  }

  return { visible: eligible && previous.visible, bottom: previous.visible && previous.bottom };
}
