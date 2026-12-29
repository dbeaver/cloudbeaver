/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable, IServiceProvider } from '@cloudbeaver/core-di';

import { DataViewerSettingsService, type OrderingMode } from '../../DataViewerSettingsService.js';
import { IDataOrderingHandler, type IOrderingContext, type IOrderingRequestContext, type OrderingStrategy } from './IDataOrderingHandler.js';

const strategies: Record<OrderingMode, (result: IOrderingContext['result'] | null) => OrderingStrategy> = {
  CLIENT_SIDE: () => 'client',
  SERVER_SIDE: () => 'server',
};

@injectable(() => [DataViewerSettingsService, IServiceProvider])
export class DataOrderingService {
  private readonly handlers: Map<OrderingStrategy, IDataOrderingHandler>;

  constructor(
    private readonly dataViewerSettingsService: Pick<DataViewerSettingsService, 'orderingMode'>,
    serviceProvider: Pick<IServiceProvider, 'getServices'>,
  ) {
    this.handlers = new Map(serviceProvider.getServices(IDataOrderingHandler).map(handler => [handler.strategy, handler]));
  }

  apply(context: IOrderingContext): Promise<void> {
    return this.getHandler(context.result).apply(context);
  }

  prepareRequest(context: IOrderingRequestContext): void {
    this.getHandler(null).prepareRequest?.(context);
  }

  private getHandler(result: IOrderingContext['result'] | null): IDataOrderingHandler {
    const strategy = strategies[this.dataViewerSettingsService.orderingMode](result);
    const handler = this.handlers.get(strategy);

    if (!handler) {
      throw new Error(`Missing ordering handler for ${strategy}`);
    }

    return handler;
  }
}
