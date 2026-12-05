import initial from '../../design/initial-characters.json';
import type { Character, GameState, Player } from '../core/types';
import { facilityForRoomLabel, PLAYER_START, TILE, FACILITIES } from '../data/estate';
import { estateGrid } from './estate/grid';

export const SAVE_VERSION = 1;
export const INITIAL_GOLD = 1_000_000;
export const ANNUAL_INCOME = 300_000;

export interface PlayerSetup {
  givenName: string; familyName: string; age: number; face: number; hair: number; outfit: number;
  territory: string; mansion: string; crest: { symbol: string; color: string }; ageMode: 'fixed' | 'aging';
}

type InitialChar = (typeof initial)[number];

function makeCharacter(c: InitialChar, used: Set<string>): Character {
  const room = facilityForRoomLabel(c.room);
  const grid = estateGrid();
  // 自室の空いている床から初期位置を選ぶ（同じタイルに2人置かない）
  const tile = grid.floorTiles(room).find((t) => !used.has(`${t.x},${t.y}`))!;
  used.add(`${tile.x},${tile.y}`);
  return {
    id: c.id, name: c.name, kana: c.kana, age: c.age, birthday: c.birthday, origin: c.origin,
    legalStatus: c.legalStatus as Character['legalStatus'],
    statusOrnament: c.statusOrnament as Character['statusOrnament'],
    jobs: [...c.jobs], assignedFacility: null, room, roomLabel: c.room, joinedOn: c.joinedOn,
    appearance: c.appearance, personal: c.personal,
    personality: c.personality as Character['personality'],
    skills: c.skills as Character['skills'], emotion: { ...c.emotion },
    relationship: { stage: c.relationship.stage as Character['relationship']['stage'], romanceLockedUntilFreed: c.relationship.romanceLockedUntilFreed, exLover: false },
    position: { tile: { ...tile }, facility: room, path: [], progress: 0, dir: 'down', activity: '就寝', target: room, waitUntil: 0 },
    memory: { shortTerm: [], longTerm: [] },
    sampleLine: c.sampleLine,
    wardrobe: { current: 'default', owned: ['default'] },
    personalMaid: c.jobs.includes('専属侍女'),
  };
}

export function createNewGame(setup: PlayerSetup): GameState {
  const used = new Set<string>();
  const characters: GameState['characters'] = {};
  const order: string[] = [];
  for (const c of initial) {
    characters[c.id] = makeCharacter(c, used);
    order.push(c.id);
  }
  const player: Player = {
    givenName: setup.givenName, familyName: setup.familyName, age: setup.age, birthday: '3-1',
    face: setup.face, hair: setup.hair, outfit: setup.outfit, territory: setup.territory, mansion: setup.mansion, crest: setup.crest,
    pos: { x: PLAYER_START.x * TILE + TILE / 2, y: PLAYER_START.y * TILE + TILE - 2 }, dir: 'down', path: [],
  };
  const state: GameState = {
    version: SAVE_VERSION,
    createdAt: new Date().toISOString(),
    player,
    clock: { day: 0, minute: 7 * 60, speed: 1 },
    ageMode: setup.ageMode,
    characters, order,
    finance: { gold: INITIAL_GOLD, ledger: [], monthly: [] },
    journal: [],
    notices: [],
    estate: { luxury: Object.fromEntries(FACILITIES.map((f) => [f.id, f.luxury])) },
    album: [],
    flags: {},
    seq: 1,
  };
  state.journal.push({ day: 0, minute: 7 * 60, tag: '継承', text: `${setup.familyName}${setup.givenName}様、${setup.territory}の領主として${setup.mansion}にてご生活を始められる。` });
  return state;
}

export const fullName = (p: Player) => `${p.familyName} ${p.givenName}`;
