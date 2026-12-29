/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';

import type { IDataOrderingHandler, IOrderingContext } from './IDataOrderingHandler.js';

@injectable()
export class ServerOrderingHandler implements IDataOrderingHandler {
  readonly strategy = 'server';

  apply({ source, change }: IOrderingContext): Promise<void> {
    return source.requestData(change);
  }
}
