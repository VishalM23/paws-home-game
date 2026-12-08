import './styles/main.css';
import { GameEngine } from './core/GameEngine';

const container = document.getElementById('app');
if (!container) {
  throw new Error('Could not find #app container element');
}

new GameEngine(container);
