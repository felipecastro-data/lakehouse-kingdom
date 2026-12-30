import Phaser from 'phaser';
import { BoardScene, boardPixels } from './BoardScene';
import { startGame } from './game';
import { MARKETPLACE_01 } from './levels';

const scene = new BoardScene(() => startGame(MARKETPLACE_01, scene));

new Phaser.Game({
  parent: 'game',
  backgroundColor: '#17324d', // same as the page in style.css
  scene,
  render: { mipmapFilter: 'LINEAR_MIPMAP_LINEAR' }, // the art is drawn smaller than it was rendered, and this keeps it from shimmering
  scale: { mode: Phaser.Scale.FIT, ...boardPixels() },
});
