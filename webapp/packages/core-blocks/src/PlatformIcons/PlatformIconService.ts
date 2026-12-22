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

import { getSchemeTargetId } from './colorizePlatformIcon.js';
import { isThemeablePlatformIcon, PlatformIconCache } from './PlatformIconCache.js';

export type IconElement = HTMLImageElement | SVGImageElement;

interface IconSource {
  url: string;
  ready: Promise<void>;
  themedUrl?: string;
}

const iconAttribute = 'data-platform-icon';
const svgIconSelector = `image[${iconAttribute}]`;

@injectable(() => [ThemeService])
export class PlatformIconService extends Bootstrap {
  private readonly supportsLightDark = CSS.supports('fill', 'light-dark(black, white)');
  private readonly cache = new PlatformIconCache();
  private readonly sources = new WeakMap<IconElement, IconSource>();
  private disposeReaction?: IReactionDisposer;

  constructor(private readonly themeService: ThemeService) {
    super();
  }

  override register(): void {
    this.disposeReaction = reaction(
      () => this.themeService.currentTheme?.type,
      () => this.applySvgTheme(document.querySelectorAll<SVGImageElement>(svgIconSelector)),
    );
  }

  override dispose(): void {
    this.disposeReaction?.();
  }

  setIcon(image: IconElement, url: string): void {
    if (!this.supportsLightDark || !isThemeablePlatformIcon(url)) {
      this.clearIcon(image);
      this.setSource(image, url);

      return;
    }

    if (this.sources.get(image)?.url !== url) {
      if (image instanceof SVGImageElement) {
        image.setAttribute(iconAttribute, '');
      }

      this.update(image, url);
    }
  }

  async waitForIcons(root: ParentNode): Promise<void> {
    const images = root.querySelectorAll<SVGImageElement>(svgIconSelector);
    await Promise.all(Array.from(images, image => this.sources.get(image)?.ready));

    // Detached export nodes miss theme changes while their icons are loading.
    this.applySvgTheme(images);
  }

  clearIcon(image: IconElement): void {
    this.sources.delete(image);
    image.removeAttribute(iconAttribute);
  }

  private update(image: IconElement, url: string): void {
    const ready = this.cache.get(url).then(source => {
      const current = this.sources.get(image);

      if (current?.url !== url) {
        return;
      }

      if (image instanceof SVGImageElement && source !== url) {
        current.themedUrl = source;
        this.applySvgTheme([image]);

        return;
      }

      this.setSource(image, source);
    });

    this.sources.set(image, { url, ready });
  }

  private applySvgTheme(images: Iterable<SVGImageElement>): void {
    const target = getSchemeTargetId(this.themeService.currentTheme?.type ?? 'light');

    for (const image of images) {
      const url = this.sources.get(image)?.themedUrl;

      if (url) {
        const source = `${url}#${target}`;

        if (image.href.baseVal !== source) {
          this.setSource(image, source);
        }
      }
    }
  }

  private setSource(image: IconElement, url: string): void {
    if (image instanceof HTMLImageElement) {
      image.src = url;
    } else {
      image.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', url);
    }
  }
}
