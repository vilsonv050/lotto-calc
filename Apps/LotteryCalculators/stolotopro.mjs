import * as math from './stolotopro-math.mjs';
import { mountRapido } from './stoloto-rapido-ui.mjs';

mountRapido({
  variant: 'pro', gameTitle: 'Рапидо Про', boundary: 366712,
  oldArchive: 'https://www.stoloto.ru/rapido/archive',
}, math);
