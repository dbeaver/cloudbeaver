/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

interface IValidatedConfiguration {
  readonly isValidated: boolean;
}

export class ConfigurationWizardValidation extends Context.Service<
  ConfigurationWizardValidation,
  (select: (part: IValidatedConfiguration | null) => void) => () => void
>()('cloudbeaver/ConfigurationWizardValidation') {}

function createConfigurationWizardCompletion() {
  const listeners = new Set<() => void>();
  let selected: IValidatedConfiguration | null = null;
  let active = true;

  function select(part: IValidatedConfiguration | null): void {
    if (selected !== part) {
      selected = part;

      for (const listener of listeners) {
        listener();
      }
    }
  }

  return {
    selection: {
      get isDone() {
        return selected?.isValidated ?? false;
      },
      setDone(value: boolean): void {
        if (active && !value) {
          select(null);
        }
      },
      subscribe(listener: () => void): void {
        if (active) {
          listeners.add(listener);
        }
      },
    },
    select(part: IValidatedConfiguration | null): void {
      if (active) {
        select(part);
      }
    },
    retire(detach: () => void): void {
      active = false;

      try {
        detach();
      } finally {
        try {
          select(null);
        } finally {
          listeners.clear();
        }
      }
    },
  };
}

export class ConfigurationWizardCompletion extends Context.Service<ConfigurationWizardCompletion>()('cloudbeaver/ConfigurationWizardCompletion', {
  make: Effect.gen(function* makeConfigurationWizardCompletion() {
    const subscribe = yield* ConfigurationWizardValidation;
    const owner = createConfigurationWizardCompletion();

    yield* Effect.acquireRelease(
      Effect.sync(() => subscribe(owner.select)),
      detach => Effect.sync(() => owner.retire(detach)),
    );

    return owner.selection;
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);

  static unscoped(
    subscribe: Context.Service.Shape<typeof ConfigurationWizardValidation>,
  ): Context.Service.Shape<typeof ConfigurationWizardCompletion> {
    const owner = createConfigurationWizardCompletion();
    subscribe(owner.select);

    return owner.selection;
  }
}
