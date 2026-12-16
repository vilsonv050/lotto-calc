import * as math from './stolotoultra-math.mjs';
import { mountRapido } from './stoloto-rapido-ui.mjs';

mountRapido({
  variant: 'ultra', gameTitle: 'Рапидо Ультра', boundary: 34377,
  oldArchive: 'https://m.stoloto.ru/rapido-ultra/archive/',
}, math);
