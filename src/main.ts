import Phaser from 'phaser';
import { GridScene, windowPixels } from './GridScene';

new Phaser.Game({
  parent: 'game',
  backgroundColor: '#17324d', // same as the page in style.css
  scene: GridScene,
  scale: { mode: Phaser.Scale.FIT, ...windowPixels() },
});
