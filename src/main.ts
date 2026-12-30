import Phaser from 'phaser';
import { BoardScene, boardPixels } from './BoardScene';
import { startGame } from './game';

const scene = new BoardScene(() => startGame(scene));

new Phaser.Game({
  parent: 'game',
  backgroundColor: '#17324d', // same as the page in style.css
  scene,
  audio: { noAudio: true }, // the sounds are made in sound.ts
  render: { mipmapFilter: 'LINEAR_MIPMAP_LINEAR' }, // the art is drawn smaller than it was rendered, and this keeps it from shimmering
  scale: { mode: Phaser.Scale.FIT, ...boardPixels() },
});
