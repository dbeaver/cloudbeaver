/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import type { IEditableSettingsSource, ISettingsResolverSource } from '@cloudbeaver/core-settings';
import { TabsContainer } from '@cloudbeaver/core-ui';
import { LoadingError } from '@cloudbeaver/core-utils';
import { AtomRef } from 'effect/reactivity';

export interface AdministrationSettingsSource {
  readonly source: IEditableSettingsSource;
  readonly resolver?: ISettingsResolverSource;
  readonly current?: () => boolean;
  readonly revision?: () => string | number;
  readonly saving?: () => boolean;
  readonly retire?: () => void;
  readonly dispose?: () => void | Promise<void>;
  readonly discard?: () => void;
  readonly restoreDefaults?: () => void;
}

export interface AdministrationSettingsContext {
  readonly configurationWizard: boolean;
}

export interface IAdministrationSettingsOptions {
  source: IEditableSettingsSource | ((context: AdministrationSettingsContext) => Promise<AdministrationSettingsSource>);
  accessor: string[];
}

interface SettingsAdministrationReadiness {
  readonly page: SettingsAdministrationPageState | null;
  readonly failure: LoadingError | null;
}

const emptyReadiness: SettingsAdministrationReadiness = { page: null, failure: null };

@injectable()
export class SettingsAdministrationService {
  readonly tabsContainer = new TabsContainer<void, IAdministrationSettingsOptions>('layer');
  private readonly readiness = AtomRef.make<SettingsAdministrationReadiness>(emptyReadiness);
  private revision = 0;
  private closing: Promise<void> | undefined;

  get page(): SettingsAdministrationPageState | null {
    return this.readiness.value.page;
  }

  get failure(): LoadingError | null {
    return this.readiness.value.failure;
  }

  readonly getSnapshot = (): SettingsAdministrationReadiness => this.readiness.value;
  readonly subscribe = (listener: () => void): (() => void) => this.readiness.subscribe(listener);

  async open(configurationWizard: boolean): Promise<void> {
    const revision = ++this.revision;
    const closing = this.retire(this.page);

    if (revision === this.revision) {
      this.readiness.set(emptyReadiness);
    }

    await closing;

    if (revision !== this.revision) {
      return;
    }

    const page = new SettingsAdministrationPageState();

    try {
      for (const tab of this.tabsContainer.getDisplayed()) {
        if (revision !== this.revision) {
          break;
        }

        const source = tab.options?.source;

        if (source) {
          page.sources.set(tab.key, typeof source === 'function' ? await source({ configurationWizard }) : { source });
        }
      }
    } catch (cause) {
      try {
        await page.dispose();
      } catch (cleanup) {
        throw new AggregateError([cause, cleanup], 'Settings page acquisition failed');
      }

      throw cause;
    }

    if (revision !== this.revision) {
      await page.dispose();
      return;
    }

    this.readiness.set({ page, failure: null });
  }

  captureRetry(configurationWizard: boolean, page: SettingsAdministrationPageState | null): () => void {
    const revision = this.revision;
    const snapshot = this.getSnapshot();

    return () => {
      if (this.revision !== revision || this.getSnapshot() !== snapshot || snapshot.page !== page) {
        return;
      }

      const accepted = revision + 1;
      const retry = this.open(configurationWizard);
      void retry.catch(cause => {
        if (this.revision !== accepted) {
          return;
        }

        const page = this.page;
        const failure = new SettingsPageLoadingError(() => {
          if (this.revision === accepted && this.page === page && this.failure === failure) {
            this.captureRetry(configurationWizard, page)();
          }
        }, cause);

        this.readiness.set({ page, failure });
      });
    };
  }

  async close(page: SettingsAdministrationPageState | null): Promise<void> {
    if (this.page !== page) {
      await page?.dispose();
      return;
    }

    const revision = ++this.revision;
    const closing = this.retire(page);

    if (revision === this.revision) {
      this.readiness.set(emptyReadiness);
    }

    await closing;
  }

  private retire(page: SettingsAdministrationPageState | null): Promise<void> | undefined {
    if (!page) {
      return this.closing;
    }

    const closing = page.dispose();
    this.closing = closing;
    const clear = () => {
      if (this.closing === closing) {
        this.closing = undefined;
      }
    };

    void closing.then(clear, clear);

    return closing;
  }
}

class SettingsPageLoadingError extends LoadingError {
  constructor(
    private readonly retry: () => void,
    cause: unknown,
  ) {
    super(retry, 'Application is unable to load resource', { cause });
  }

  override refresh(): void {
    this.retry();
  }
}

export class SettingsAdministrationPageState {
  readonly sources = new Map<string, AdministrationSettingsSource>();
  private closed = false;
  private closing: Promise<void> | undefined;
  get current(): boolean {
    return !this.closed && [...this.sources.values()].every(source => source.current?.() ?? true);
  }
  get saving(): boolean {
    return [...this.sources.values()].some(source => source.saving?.());
  }
  get edited(): boolean {
    return [...this.sources.values()].some(source => source.source.isEdited());
  }
  get revision(): string {
    return [...this.sources.values()].map(source => source.revision?.() ?? '').join(':');
  }
  dispose(): Promise<void> {
    if (this.closing) {
      return this.closing;
    }

    const sources = [...this.sources.values()];
    const errors: unknown[] = [];
    this.closed = true;
    this.closing = Promise.allSettled(sources.map(source => Promise.resolve().then(() => source.dispose?.()))).then(results => {
      errors.push(...results.filter(result => result.status === 'rejected').map(result => result.reason));

      if (errors.length) {
        throw new AggregateError(errors, 'Settings source cleanup failed');
      }
    });

    for (const source of sources) {
      try {
        source.retire?.();
      } catch (error) {
        errors.push(error);
      }
    }

    return this.closing;
  }
}
