/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * You may obtain a copy of the License at the project root.
 */
import { onTestFinished } from 'vitest';
import type { TestModule } from '@cloudbeaver/core-di/testing';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { LocalizationService } from '@cloudbeaver/core-localization';

import { DialogsPortal } from '../CommonDialog/DialogsPortal.js';

/** Unknown tokens fall back to their keys. Each render gets its own catalog. */
export function withLocalization(messages: Record<string, string> = {}): TestModule {
  return services => {
    const localization = new LocalizationService();
    localization.i18n.loadAndActivate({ locale: localization.currentLanguage, messages: { ...messages } });
    services.addSingleton(LocalizationService, localization);
  };
}

/** Render the real dialog stack alongside the subject, using the same DI container. */
export function withDialogs(): TestModule {
  return (services, mount) => {
    services.addSingleton(CommonDialogService);

    if (!mount) {
      return;
    }

    mount(<DialogsPortal key="dialogs" />);

    // Product builds provide these URLs for icons and links. Preserve any test overrides.
    for (const [key, url] of Object.entries({ _ROOT_URI_: '/', _ICON_SPRITE_URI_: '/icons.svg' })) {
      if (!(key in globalThis)) {
        Object.defineProperty(globalThis, key, { configurable: true, value: url });
        onTestFinished(() => {
          Reflect.deleteProperty(globalThis, key);
        });
      }
    }
  };
}
