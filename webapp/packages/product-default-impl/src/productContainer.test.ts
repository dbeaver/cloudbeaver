/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { describe, expect, it } from 'vitest';

import { App } from '@cloudbeaver/core-di';
import pluginDataEditorPublicSettings from '@cloudbeaver/plugin-data-editor-public-settings/module';
import { commonSet } from '@cloudbeaver/plugin-set-common';

import productDefault from './module.js';

describe('default product container', () => {
  it('constructs every eager service without missing providers or cycles', () => {
    Object.assign(globalThis, { _ROOT_URI_: '/', _VERSION_: '00.0.0', _DEV_: false, _ICON_SPRITE_URI_: '/icons.svg' });

    const app = new App([...commonSet, pluginDataEditorPublicSettings, productDefault]);

    expect(() => app.ensureContainer()).not.toThrow();
    expect(app.getContainer()!.inspect().services.length).toBeGreaterThan(0);

    app.unload();
  });
});
