/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observable } from 'mobx';
import { useCallback } from 'react';
import { useDrag } from 'react-dnd';

import { useObjectRef, useObservableRef } from '@cloudbeaver/core-blocks';
import type { IDataContextProvider } from '@cloudbeaver/core-data-context';

import { DND_ELEMENT_TYPE } from './DND_ELEMENT_TYPE.js';

interface IState {
  isDragging: boolean;
}

export interface IDNDData {
  context: IDataContextProvider;
  state: IState;
  setTargetRef: (element: React.ReactElement | Element | null) => void;
  setPreviewRef: (element: React.ReactElement | Element | null) => void;
}

export interface IDNDDataSnapshot extends Omit<IDNDData, 'state'> {
  readonly state: Readonly<IState>;
}

interface IDNDDataPrivate extends IDNDData {
  setTarget: (element: React.ReactElement | Element | null) => void;
  setPreview: (element: React.ReactElement | Element | null) => void;
}

interface IOptions {
  canDrag?: () => boolean;
  onDragStart?: () => void;
  onDragEnd?: () => void;
}

export function useDNDData(context: IDataContextProvider, options: IOptions = {}): IDNDData {
  const state = useObservableRef<IState>(
    () => ({
      isDragging: false,
    }),
    {
      isDragging: observable.ref,
    },
    false,
  );

  const [, setTarget, setPreview] = useDNDSource(context, options, (dragging, sourceOptions) => {
    updateDragState(state, dragging, sourceOptions);
  });

  return useObservableRef<IDNDDataPrivate>(
    () => ({
      state,
      context,
      setTargetRef(element) {
        this.setTarget(element);
      },
      setPreviewRef(element) {
        this.setPreview(element);
      },
    }),
    { context: observable.ref },
    { context, setTarget, setPreview },
    ['setTargetRef', 'setPreviewRef'],
  );
}

export function useDNDDataSnapshot(context: IDataContextProvider, options: IOptions = {}): IDNDDataSnapshot {
  const transition = useObjectRef(() => ({ isDragging: false }), false);
  const [state, setTarget, setPreview] = useDNDSource(context, options, (dragging, sourceOptions) => {
    updateDragState(transition, dragging, sourceOptions);

    return { isDragging: dragging };
  });

  const setTargetRef = useCallback<IDNDData['setTargetRef']>(
    element => {
      setTarget(element);
    },
    [setTarget],
  );

  const setPreviewRef = useCallback<IDNDData['setPreviewRef']>(
    element => {
      setPreview(element);
    },
    [setPreview],
  );

  return { context, state, setTargetRef, setPreviewRef };
}

function useDNDSource<T>(context: IDataContextProvider, options: IOptions, collect: (dragging: boolean, sourceOptions: IOptions) => T) {
  const sourceOptions = useObjectRef(options);

  return useDrag<IDataContextProvider, void, T>(() => ({
    type: DND_ELEMENT_TYPE,
    item: context,
    canDrag() {
      if (sourceOptions.canDrag) {
        return sourceOptions.canDrag();
      }

      return true;
    },
    collect: monitor => collect(monitor.isDragging(), sourceOptions),
  }));
}

function updateDragState(state: IState, dragging: boolean, options: IOptions): void {
  if (dragging !== state.isDragging) {
    if (dragging) {
      options.onDragStart?.();
    } else {
      options.onDragEnd?.();
    }
  }

  state.isDragging = dragging;
}
