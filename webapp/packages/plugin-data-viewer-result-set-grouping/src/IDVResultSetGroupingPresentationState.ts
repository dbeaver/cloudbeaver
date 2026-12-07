/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IGroupingQueryState } from './IGroupingQueryState.js';

export interface IGroupingPresentationSnapshot {
  readonly query: IGroupingQueryState;
  readonly presentationId: string;
  readonly valuePresentationId: string | null;
}

export interface IDVResultSetGroupingPresentationState {
  modelId: string;
  getSnapshot(): IGroupingPresentationSnapshot;
  subscribe(listener: () => void): () => void;
  getQuerySnapshot(): IGroupingQueryState;
  updateQuery(changes: Partial<IGroupingQueryState>): void;
  subscribeQuery(listener: () => void): () => void;
  clearQuery(): void;
  setPresentationId(id: string): void;
  setValuePresentationId(id: string | null): void;
}
