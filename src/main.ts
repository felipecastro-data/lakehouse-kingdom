import Phaser from 'phaser';
import { BoardScene, boardPixels } from './BoardScene';
import { startGame } from './game';
import { MARKETPLACE_01 } from './levels';

const scene = new BoardScene(() => startGame(MARKETPLACE_01, scene));

new Phaser.Game({
  parent: 'game',
  backgroundColor: '#17324d', // same as the page in style.css
  scene,
  scale: { mode: Phaser.Scale.FIT, ...boardPixels() },
});
