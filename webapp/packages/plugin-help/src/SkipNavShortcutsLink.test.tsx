/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { withDialogs, withLocalization } from '@cloudbeaver/core-blocks/testing';
import { renderInApp } from '@cloudbeaver/core-di/testing';

import { SkipNavShortcutsLink } from './SkipNavShortcutsLink.js';

vi.mock('@cloudbeaver/core-app', () => ({ skipNavStyles: { skipNavLink: 'skip-nav-link' } }));

beforeAll(async () => {
  await import('./Shortcuts/ShortcutsDialog.js');
});

function setup() {
  return renderInApp(<SkipNavShortcutsLink />, withDialogs(), withLocalization({ shortcuts_title: 'Keyboard shortcuts' }));
}

describe('SkipNavShortcutsLink', () => {
  it('renders a skip navigation button for keyboard shortcuts', () => {
    const { getByRole } = setup();
    const button = getByRole('button', { name: 'Keyboard shortcuts' });

    expect(button.getAttribute('type')).toBe('button');
    expect(button.classList.contains('skip-nav-link')).toBe(true);
  });

  it('opens the shortcuts dialog when clicked', async () => {
    const { getByRole, findByRole, user } = setup();

    await user.click(getByRole('button', { name: 'Keyboard shortcuts' }));

    const dialog = await findByRole('dialog');
    expect(dialog.textContent).toContain('Keyboard shortcuts');
    expect(dialog.textContent).toContain('SQL Editor');
  });
});
