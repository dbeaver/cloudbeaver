/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, makeObservable, observable } from 'mobx';

import { debounce } from '@cloudbeaver/core-utils';

import { createSnowflakeSprites, Snowflake } from './Snowflake.js';

const FRAME_DURATION = 1000 / 60;
const SNOWFALL_TIMEOUT = 60_000;
const MAX_FLAKES = 250;
const FLAKE_INTERVAL = 40;
const REDUCE_DENSITY_BELOW_FPS = 45;
const MAX_CANVAS_AREA = 1920 * 1080;

export class Christmas {
  private readonly flakes: Snowflake[] = [];
  private ctx: CanvasRenderingContext2D | null = null;
  private sprites: HTMLCanvasElement | null = null;
  private mouse: MouseEvent | null = null;
  private width = 0;
  private height = 0;
  private lastFrameTime = 0;
  private nextFrameTime = 0;
  private averageFrameTime = FRAME_DURATION;
  private maxFlakes = 0;
  private spawnElapsed = 0;
  private opacity = 1;
  private stopTimeoutId?: number;
  public isSnowFalling = false;

  constructor() {
    makeObservable(this, {
      isSnowFalling: observable,
      start: action,
      stop: action.bound,
    });
  }

  start(): void {
    if (this.isSnowFalling) {
      return;
    }

    if (!this.ctx) {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const sprites = createSnowflakeSprites();

      if (!ctx || !sprites) {
        return;
      }

      this.ctx = ctx;
      this.sprites = sprites;
      canvas.style.cssText = 'position:fixed; inset:0; width:100%; height:100%; pointer-events:none; z-index:1';
      document.body.appendChild(canvas);
      this.averageFrameTime = FRAME_DURATION;
      this.lastFrameTime = 0;
      this.nextFrameTime = 0;
      requestAnimationFrame(this.renderSnow);
    }

    this.resize();
    this.isSnowFalling = true;
    this.opacity = 1;
    this.stopTimeoutId = window.setTimeout(this.stop, SNOWFALL_TIMEOUT);
    document.addEventListener('mouseleave', this.onMouseLeave);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('resize', this.onResizeDebounced);
  }

  stop(): void {
    window.removeEventListener('resize', this.onResizeDebounced);
    window.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('mouseleave', this.onMouseLeave);
    clearTimeout(this.stopTimeoutId);
    this.mouse = null;
    this.isSnowFalling = false;
  }

  private resize() {
    if (!this.ctx) {
      return;
    }

    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);

    for (const flake of this.flakes) {
      flake.x *= width / this.width;
      flake.y *= height / this.height;
    }

    this.width = width;
    this.height = height;

    const scale = Math.min(1, Math.sqrt(MAX_CANVAS_AREA / (width * height)));
    const canvas = this.ctx.canvas;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    this.ctx.scale(canvas.width / width, canvas.height / height);
    this.maxFlakes = Math.ceil(MAX_FLAKES * Math.min(1, (width * height) / MAX_CANVAS_AREA));
  }

  private readonly onResizeDebounced = debounce(() => this.resize(), 150);

  private readonly onMouseMove = (event: MouseEvent) => {
    this.mouse = event;
  };

  private readonly onMouseLeave = () => {
    this.mouse = null;
  };

  private adjustFlakesCount(elapsed: number) {
    // Smooth isolated delays so a single missed frame doesn't thin out the snow.
    this.averageFrameTime += (elapsed - this.averageFrameTime) * 0.04;
    const fps = 1000 / this.averageFrameTime;
    const quality = Math.max(0.5, Math.min(1, fps / REDUCE_DENSITY_BELOW_FPS));
    const target = Math.ceil(this.maxFlakes * quality);

    if (this.flakes.length > target) {
      this.flakes.length = target;
    }

    this.spawnElapsed += elapsed;

    while (this.spawnElapsed >= FLAKE_INTERVAL) {
      this.spawnElapsed -= FLAKE_INTERVAL;

      if (this.flakes.length < target) {
        this.flakes.push(new Snowflake(Math.random() * this.width, Math.random() * this.height));
      }
    }
  }

  private readonly renderSnow = (timestamp: number) => {
    const { ctx, sprites } = this;

    if (!ctx || !sprites) {
      return;
    }

    // Keep the fractional remainder when the browser rounds frame timestamps.
    if (timestamp + 1 < this.nextFrameTime) {
      requestAnimationFrame(this.renderSnow);
      return;
    }

    const delay = timestamp - this.nextFrameTime;
    this.nextFrameTime = delay >= FRAME_DURATION ? timestamp + FRAME_DURATION : this.nextFrameTime + FRAME_DURATION;
    const elapsed = this.lastFrameTime ? Math.min(50, timestamp - this.lastFrameTime) : FRAME_DURATION;
    this.lastFrameTime = timestamp;
    const seconds = elapsed / 1000;

    if (this.isSnowFalling) {
      this.adjustFlakesCount(elapsed);
    } else {
      this.opacity -= seconds;

      if (this.opacity <= 0 || this.flakes.length === 0) {
        ctx.canvas.remove();
        this.ctx = null;
        this.sprites = null;
        this.flakes.length = 0;
        this.spawnElapsed = 0;

        return;
      }
    }

    if (this.mouse && timestamp - this.mouse.timeStamp > 100) {
      this.mouse = null;
    }

    ctx.clearRect(0, 0, this.width, this.height);

    for (const flake of this.flakes) {
      flake.update(seconds, this.width, this.height, this.mouse);
      flake.draw(ctx, sprites, this.opacity);
    }

    requestAnimationFrame(this.renderSnow);
  };
}
