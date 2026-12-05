import { createNewGame } from '../../src/systems/newGame';
export const setup = () =>
  createNewGame({ givenName: '玄徳', familyName: '劉', age: 25, face: 0, hair: 0, outfit: 0, territory: '涼州', mansion: '百花の館', crest: { symbol: '牡丹', color: '#c9a227' }, ageMode: 'fixed' });
