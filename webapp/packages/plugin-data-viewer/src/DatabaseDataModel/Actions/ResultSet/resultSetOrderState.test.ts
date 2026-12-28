/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { expect, test } from 'vitest';

import { EOrder } from '../../Order.js';
import { splitStoredConstraints } from './resultSetOrderState.js';

test('restores a saved multi-column order without sending it back with the filters', () => {
  const filter = { attributeName: 'a', attributePosition: 0, operator: '>', value: 2 };
  const plainFilter = { attributeName: 'b', attributePosition: 1, operator: 'IS_NULL' };
  const constraints = [
    { ...filter, orderAsc: true, orderPosition: 1 },
    plainFilter,
    { attributeName: 'c', attributePosition: 2, orderAsc: false, orderPosition: 0 },
  ];

  expect(splitStoredConstraints(constraints)).toEqual({
    filters: [filter, plainFilter],
    orders: [
      { name: 'c', position: 2, order: EOrder.desc },
      { name: 'a', position: 0, order: EOrder.asc },
    ],
  });

  expect(constraints[0]).toEqual({ ...filter, orderAsc: true, orderPosition: 1 });
});
