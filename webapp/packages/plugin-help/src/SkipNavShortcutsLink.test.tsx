/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { DialogsPortal } from '@cloudbeaver/core-blocks';
import { mock, renderInApp } from '@cloudbeaver/core-di/testing';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { LocalizationService } from '@cloudbeaver/core-localization';

import { SkipNavShortcutsLink } from './SkipNavShortcutsLink.js';

vi.mock('@cloudbeaver/core-app', () => ({ skipNavStyles: { skipNavLink: 'skip-nav-link' } }));

beforeAll(async () => {
  await import('./Shortcuts/ShortcutsDialog.js');
});

afterEach(() => vi.unstubAllGlobals());

async function setup() {
  vi.stubGlobal('_ROOT_URI_', '/');
  vi.stubGlobal('_ICON_SPRITE_URI_', '/icons.svg');
  const localization = new LocalizationService();
  localization.addProvider(() => [['shortcuts_title', 'Keyboard shortcuts']]);
  await localization.load();

  return renderInApp(
    <>
      <SkipNavShortcutsLink />
      <DialogsPortal />
    </>,
    services => services.addSingleton(CommonDialogService),
    mock(LocalizationService, localization),
  );
}

describe('SkipNavShortcutsLink', () => {
  it('renders a skip navigation button for keyboard shortcuts', async () => {
    const { getByRole } = await setup();
    const button = getByRole('button', { name: 'Keyboard shortcuts' });

    expect(button.getAttribute('type')).toBe('button');
    expect(button.classList.contains('skip-nav-link')).toBe(true);
  });

  it('opens the shortcuts dialog when clicked', async () => {
    const { getByRole, findByRole, user } = await setup();

    await user.click(getByRole('button', { name: 'Keyboard shortcuts' }));

    const dialog = await findByRole('dialog');
    expect(dialog.textContent).toContain('Keyboard shortcuts');
    expect(dialog.textContent).toContain('SQL Editor');
  });
});
