/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { describe, expect, it, vi } from 'vitest';
import { mock, renderInApp } from '@cloudbeaver/core-di/testing';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { LocalizationService } from '@cloudbeaver/core-localization';

import { SkipNavShortcutsLink } from './SkipNavShortcutsLink.js';

const ShortcutsDialog = vi.hoisted(() => vi.fn(() => null));
vi.mock('@cloudbeaver/core-app', () => ({ skipNavStyles: { skipNavLink: 'skip-nav-link' } }));
vi.mock('@cloudbeaver/core-blocks', async importOriginal => ({
  ...(await importOriginal<typeof import('@cloudbeaver/core-blocks')>()),
  importLazyComponent: () => ShortcutsDialog,
}));

async function setup() {
  const open = vi.fn();
  const localization = new LocalizationService();
  localization.addProvider(() => [['shortcuts_title', 'Keyboard shortcuts']]);
  await localization.load();
  const { getByRole, user } = renderInApp(<SkipNavShortcutsLink />, mock(CommonDialogService, { open }), mock(LocalizationService, localization));

  return { button: getByRole('button', { name: 'Keyboard shortcuts' }), open, user };
}

describe('SkipNavShortcutsLink', () => {
  it('renders a skip navigation button for keyboard shortcuts', async () => {
    const { button } = await setup();

    expect(button.getAttribute('type')).toBe('button');
    expect(button.classList.contains('skip-nav-link')).toBe(true);
  });

  it('opens the shortcuts dialog when clicked', async () => {
    const { button, open, user } = await setup();

    await user.click(button);

    expect(open).toHaveBeenCalledOnce();
    expect(open).toHaveBeenCalledWith(ShortcutsDialog, undefined);
  });
});
