// The three sheets of pictures. They are made by art/render.py.
import life from './assets/life.json';
import lifeUrl from './assets/life.webp';
import nature from './assets/nature.json';
import natureUrl from './assets/nature.webp';
import sprites from './assets/sprites.json';
import spritesUrl from './assets/sprites.webp';

/** Buildings and clouds. */
export type Art = keyof typeof sprites.frames;
/** Wagons, goods, people and animals. */
export type LifeArt = keyof typeof life.frames;
/** Mountains, trees, rocks and what lies between them. */
export type NatureArt = keyof typeof nature.frames;

export const SHEETS = { sprites: { data: sprites, url: spritesUrl }, life: { data: life, url: lifeUrl }, nature: { data: nature, url: natureUrl } };
