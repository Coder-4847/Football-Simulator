import '@fontsource/barlow-condensed/600.css'; import '@fontsource/barlow-condensed/700.css'; import '@fontsource/barlow-condensed/800.css'; import '@fontsource/barlow/500.css'; import '@fontsource/barlow/600.css';
import './ui/style.css';
import { Game } from './game/game';
const g = new Game(); g.boot().catch((e: unknown) => { console.error(e); const p = document.querySelector('#load p'); if (p) p.textContent = 'Could not start. This game needs WebGL 2: try an up-to-date Chrome, Edge or Firefox with graphics acceleration on.'; });
(window as unknown as { game: Game }).game = g;
