/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observable, runInAction } from 'mobx';
import React, { useCallback, useRef } from 'react';
import { type DropTargetMonitor, useDrop } from 'react-dnd';

import { useObjectRef, useObservableRef } from '@cloudbeaver/core-blocks';
import type { IDataContextProvider } from '@cloudbeaver/core-data-context';

import { DND_ELEMENT_TYPE } from './DND_ELEMENT_TYPE.js';
import type { DNDAcceptType } from './DNDAcceptType.js';

interface IState {
  isOver: boolean;
  isOverCurrent: boolean;
  canDrop: boolean;
  context: IDataContextProvider | null;
}

interface IMousePosition {
  x: number;
  y: number;
}

interface IOptions {
  type?: DNDAcceptType;
  onHover?: (context: IDataContextProvider, pos: IMousePosition | null, isOver: boolean) => void;
  onDrop?: (context: IDataContextProvider, pos: IMousePosition | null) => void;
  canDrop?: (context: IDataContextProvider, isOver: boolean) => boolean;
}

export interface IDNDBox {
  ref: React.MutableRefObject<React.ReactElement | Element | null>;
  state: IState;
  setRef: (element: React.ReactElement | Element | null) => void;
}

type DropBoxFlags = Readonly<Pick<IState, 'isOver' | 'canDrop'>>;
type DropBoxCollector<T> = (monitor: DropTargetMonitor<IDataContextProvider, void>) => T;

export interface IDNDBoxSnapshot<T = DropBoxFlags> {
  readonly state: T;
  readonly setRef: IDNDBox['setRef'];
}

export function useDNDBox(options: IOptions): IDNDBox {
  const ref = useRef<React.ReactElement | Element | null>(null);

  const state = useObservableRef<IState>(
    () => ({
      isOver: false,
      isOverCurrent: false,
      canDrop: false,
      context: null,
    }),
    {
      isOver: observable.ref,
      isOverCurrent: observable.ref,
      canDrop: observable.ref,
      context: observable.ref,
    },
    false,
  );

  const [, setTargetRef] = useDNDBoxTarget(options, monitor => {
    runInAction(() => {
      state.isOver = monitor.isOver();
      state.isOverCurrent = monitor.isOver({ shallow: true });
      state.canDrop = monitor.canDrop();
      state.context = monitor.getItem();
    });
  });

  return useObjectRef(
    () => ({
      ref,
      state,
      setRef(element: React.ReactElement | Element | null) {
        this.setTargetRef(element);
        ref.current = element;
      },
    }),
    { setTargetRef },
    ['setRef'],
  );
}

export function useDNDBoxSnapshot(options: IOptions): IDNDBoxSnapshot;
export function useDNDBoxSnapshot<T>(options: IOptions, collect: DropBoxCollector<T>): IDNDBoxSnapshot<T>;

export function useDNDBoxSnapshot<T>(options: IOptions, collect?: DropBoxCollector<T>): IDNDBoxSnapshot<DropBoxFlags | T> {
  const [state, setTargetRef] = useDNDBoxTarget<DropBoxFlags | T>(
    options,
    collect ?? (monitor => ({ isOver: monitor.isOver(), canDrop: monitor.canDrop() })),
  );

  const setRef = useCallback<IDNDBoxSnapshot['setRef']>(
    element => {
      setTargetRef(element);
    },
    [setTargetRef],
  );

  return { state, setRef };
}

function useDNDBoxTarget<T>(options: IOptions, collect: DropBoxCollector<T>) {
  const targetOptions = useObjectRef({
    type: DND_ELEMENT_TYPE,
    ...options,
  });

  return useDrop<IDataContextProvider, void, T>(
    () => ({
      accept: targetOptions.type as string | string[],
      drop: (item, monitor) => {
        if (monitor.didDrop() || !monitor.isOver({ shallow: true })) {
          return;
        }

        targetOptions.onDrop?.(item, monitor.getClientOffset());
      },
      hover: (item, monitor) => {
        if (monitor.canDrop()) {
          targetOptions.onHover?.(item, monitor.getClientOffset(), monitor.isOver());
        }
      },
      canDrop: (context, monitor) => targetOptions.canDrop?.(context, monitor.isOver({ shallow: true })) ?? true,
      collect,
    }),
    [targetOptions],
  );
}
