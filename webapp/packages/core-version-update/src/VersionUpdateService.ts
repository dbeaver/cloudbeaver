/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AtomRef } from 'effect/reactivity';

import { injectable } from '@cloudbeaver/core-di';
import { type IVersion, VersionService } from '@cloudbeaver/core-version';

interface IInstructionProps {
  version: IVersion;
  link: string | null;
  containerId?: string;
  className?: string;
}

export type InstructionComponent = React.FunctionComponent<IInstructionProps>;

@injectable(() => [VersionService])
export class VersionUpdateService {
  generalInstructionsGetter: (() => React.FC) | null = null;
  versionInstructionGetter: (() => InstructionComponent) | null;
  private readonly link = AtomRef.make<string | null>(null);
  readonly subscribe = (listener: () => void): (() => void) => this.link.subscribe(listener);
  readonly getSnapshot = (): string | null => this.link.value;

  get instructionLink(): string | null {
    return this.link.value;
  }

  constructor(private readonly versionService: VersionService) {
    this.versionInstructionGetter = null;
  }

  isUpdateAvailable(latest: IVersion | undefined): boolean {
    const current = this.versionService.current;
    return !!current && latest !== undefined && this.versionService.compareVersions(latest.number, current) === 1;
  }

  eligibleVersions(versions: readonly IVersion[]): IVersion[] {
    const current = this.versionService.current;
    return current ? versions.filter(version => this.versionService.greaterOrEqual(version.number, current)) : [];
  }

  registerInstructionLink(link: string): void {
    this.link.set(link);
  }

  registerVersionInstruction(componentGetter: () => InstructionComponent): void {
    this.versionInstructionGetter = componentGetter;
  }

  registerGeneralInstruction(componentGetter: (() => React.FC) | null): void {
    this.generalInstructionsGetter = componentGetter;
  }
}
