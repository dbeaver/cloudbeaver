/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { expect, test } from 'vitest';

import { App } from '../../App.js';
import { TestBootstrap } from './TestBootstrap.js';
import { TestService } from './TestService.js';
import testModule from './module.js';

test('App Initialization', async () => {
  const app = new App([testModule]);

  const container = app.ensureContainer();

  const service = container.getUnsafe(TestService);
  const bootstrap = container.getUnsafe(TestBootstrap);

  expect(service).toBeInstanceOf(TestService);
  expect(service.sum(1, 2)).toBe(3);

  expect(bootstrap.loaded).toBe(false);
  expect(bootstrap.sum).toBe(0);
  expect(bootstrap.registered).toBe(false);

  container.registerSync();
  expect(bootstrap.loaded).toBe(false);
  expect(bootstrap.registered).toBe(true);

  await app.start();
  expect(bootstrap.loaded).toBe(true);
  expect(bootstrap.sum).toBe(3);

  app.unload();
});
