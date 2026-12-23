/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * You may obtain a copy of the License at the project root.
 */
import { Suspense } from 'react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { AppScreenService, SkipNavService } from '@cloudbeaver/core-app';
import { DialogsPortal, Placeholder } from '@cloudbeaver/core-blocks';
import { mock, renderInApp } from '@cloudbeaver/core-di/testing';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { SessionExpireService } from '@cloudbeaver/core-root';
import { ActionService, KeyBindingService } from '@cloudbeaver/core-view';

import { registerHelpAction } from './actions/registerHelpAction.js';

// Keep the cost of transforming the lazy dialog's dependency graph outside the interaction timeout.
beforeAll(async () => {
  await import('./Shortcuts/ShortcutsDialog.js');
});

afterEach(() => vi.unstubAllGlobals());

async function renderHelp() {
  vi.stubGlobal('_ROOT_URI_', '/');
  vi.stubGlobal('_ICON_SPRITE_URI_', '/icons.svg');
  const screen = new AppScreenService();
  const navigation = new SkipNavService(screen);
  const actions = new ActionService(new KeyBindingService());
  const dialogs = new CommonDialogService();
  const locale = new LocalizationService();
  locale.addProvider(() => [['shortcuts_title', 'Keyboard shortcuts']]);
  await locale.load();

  navigation.registerLinks();
  registerHelpAction(actions, navigation, dialogs);

  return renderInApp(
    <Suspense>
      <Placeholder container={screen.placeholder} />
      <DialogsPortal />
    </Suspense>,
    mock(SessionExpireService, { expired: false }),
    mock(SkipNavService, navigation),
    mock(ActionService, actions),
    mock(CommonDialogService, dialogs),
    mock(LocalizationService, locale),
  );
}

it('opens keyboard shortcuts after the two panel skip buttons', async () => {
  const { user, findByRole } = await renderHelp();
  const button = await findByRole('button', { name: 'Keyboard shortcuts' });
  expect(button.getAttribute('type')).toBe('button');

  await user.tab();
  await user.tab();
  await user.tab();
  expect(document.activeElement).toBe(button);
  await user.tab({ shift: true });
  expect(document.activeElement).not.toBe(button);
  await user.tab();
  await user.keyboard('{Enter}');

  const dialog = await findByRole('dialog', { name: 'Keyboard shortcuts' }, { timeout: 3000 });
  await vi.waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
  await user.keyboard('{Escape}');
  await vi.waitFor(() => expect(document.activeElement).toBe(button));
});

it('opens keyboard shortcuts on click', async () => {
  const { user, findByRole } = await renderHelp();
  await user.click(await findByRole('button', { name: 'Keyboard shortcuts' }));

  expect(await findByRole('dialog', { name: 'Keyboard shortcuts' }, { timeout: 3000 })).toBeDefined();
});
