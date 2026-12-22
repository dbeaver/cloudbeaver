/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type IReactionDisposer, reaction } from 'mobx';

import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { ThemeService } from '@cloudbeaver/core-theming';

import { isThemeablePlatformIcon, PlatformIconCache } from './PlatformIconCache.js';

export type IconElement = HTMLImageElement | SVGImageElement;

const iconAttribute = 'data-platform-icon';
const iconSelector = `img[${iconAttribute}], image[${iconAttribute}]`;

@injectable(() => [ThemeService])
export class PlatformIconService extends Bootstrap {
  private readonly cache = new PlatformIconCache();
  private readonly sources = new WeakMap<IconElement, { url: string; ready: Promise<void> }>();
  private disposeReaction?: IReactionDisposer;

  constructor(private readonly themeService: ThemeService) {
    super();
  }

  override register(): void {
    this.disposeReaction = reaction(
      () => this.themeService.currentTheme?.type,
      () => {
        for (const image of document.querySelectorAll<IconElement>(iconSelector)) {
          const source = this.sources.get(image);

          if (source) {
            this.update(image, source.url);
          }
        }
      },
    );
  }

  override dispose(): void {
    this.disposeReaction?.();
  }

  setIcon(image: IconElement, url: string): void {
    if (!isThemeablePlatformIcon(url)) {
      this.clearIcon(image);
      this.setSource(image, url);

      return;
    }

    if (this.sources.get(image)?.url !== url) {
      image.setAttribute(iconAttribute, '');
      this.update(image, url);
    }
  }

  async waitForIcons(root: ParentNode): Promise<void> {
    const images = root.querySelectorAll<IconElement>(iconSelector);
    await Promise.all(Array.from(images, image => this.sources.get(image)?.ready));
  }

  clearIcon(image: IconElement): void {
    this.sources.delete(image);
    image.removeAttribute(iconAttribute);
  }

  private update(image: IconElement, url: string): void {
    const ready = this.cache.get(url).then(urls => {
      if (this.sources.get(image)?.url === url) {
        this.setSource(image, urls[this.themeService.currentTheme?.type ?? 'light']);
      }
    });

    this.sources.set(image, { url, ready });
  }

  private setSource(image: IconElement, url: string): void {
    if (image instanceof HTMLImageElement) {
      image.src = url;
    } else {
      image.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', url);
    }
  }
}
