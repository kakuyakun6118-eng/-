// ゲーム全体の型定義。GameState がゲーム状態の唯一の正本。

export type CharacterId = string; // C001〜
export type PersonalityId = string; // A01〜A30
export type FacilityId = string;
export type LegalStatus = '貴族' | '自由民' | '奴隷' | '解放民';
export type RelationStage =
  | '初対面' | '知人' | '友人' | '親しい関係' | '恋愛感情' | '両想い' | '恋人' | '深い愛情' | '側室' | '正妻';
export const RELATION_STAGES: RelationStage[] = ['初対面', '知人', '友人', '親しい関係', '恋愛感情', '両想い', '恋人', '深い愛情', '側室', '正妻'];

export type SkillId = 'dance' | 'song' | 'instrument' | 'cooking' | 'culture' | 'conversation' | 'hospitality' | 'housework' | 'management' | 'sociability';

export interface Emotion {
  affection: number; love: number; trust: number; intimacy: number; heartbeat: number; jealousy: number;
  loyalty: number; happiness: number; loneliness: number; fatigue: number; stress: number; selfEsteem: number; freedomWish: number;
}

export interface Appearance {
  face: string; hairColor: string; hairStyle: string; eyes: string; skin: string; heightCm: number; build: string; outfit: string;
}

export interface PersonalInfo {
  hobby: string; food: string; favOutfit: string; gem: string; flower: string; dream: string; loveView: string; secret: string;
}

export interface Personality {
  main: PersonalityId; sub: [PersonalityId, PersonalityId]; hidden: PersonalityId; romantic: PersonalityId;
  initiative: number; expressiveness: number; sociability: number; pride: number; polyAcceptance: number;
}

export interface StatusOrnament { kind: 'collar'; material: '革製' | '銀製' | '金細工' }

export interface MemoryEntry {
  id: string; day: number; minute: number; kind: string; importance: number; text: string; tags: string[];
}

/** 位置: 1人につき常に1つだけ。tile は邸宅グリッド上の現在タイル */
export interface NpcPosition {
  tile: { x: number; y: number };
  facility: FacilityId | null; // 現在いる施設（屋外・回廊なら区画ID）
  path: { x: number; y: number }[]; // 残りの経路（先頭が次のタイル）
  progress: number; // 次タイルへの進捗 0..1
  dir: Dir;
  activity: ActivityId;
  target: FacilityId | null;
  waitUntil: number; // 到着後に留まる絶対ゲーム分
  blockedMin?: number; // 主人公に道をふさがれて待っている時間
}

export type Dir = 'down' | 'up' | 'left' | 'right';

export type ActivityId =
  | '就寝' | '起床' | '着替え' | '食事' | '職務' | '散歩' | '休息' | '読書' | '舞踊の練習' | '音楽の練習' | '入浴' | '談笑' | '移動中'
  | '随行' | '待機' | '茶の支度';

/**
 * 主人からの命令（奴隷身分）・指示（それ以外）。職務と行動に関するものだけで、
 * 恋愛・親密な行為は命令の対象にしない（第2章の禁止事項）。
 */
export type OrderKind = 'follow' | 'wait' | 'goto' | 'work' | 'rest' | 'tea';
export interface Order {
  kind: OrderKind;
  facility?: FacilityId; // goto の行き先
  issuedAt: number; // 絶対ゲーム分
  until: number; // この時刻で自動的に解除
  stage?: number; // tea: 0=厨房へ 1=主人のもとへ
}

export interface Character {
  id: CharacterId; name: string; kana: string; age: number; birthday: string; origin: string;
  legalStatus: LegalStatus; statusOrnament: StatusOrnament | null;
  jobs: string[]; assignedFacility: FacilityId | null; room: FacilityId; roomLabel: string; joinedOn: string;
  appearance: Appearance; personal: PersonalInfo; personality: Personality;
  skills: Record<SkillId, number>; emotion: Emotion;
  relationship: { stage: RelationStage; romanceLockedUntilFreed: boolean; exLover: boolean };
  position: NpcPosition;
  memory: { shortTerm: MemoryEntry[]; longTerm: MemoryEntry[] };
  sampleLine: string;
  wardrobe: { current: string; owned: string[] };
  personalMaid: boolean;
  order?: Order | null;
}

export interface Player {
  givenName: string; familyName: string; age: number; birthday: string;
  face: number; hair: number; outfit: number; territory: string; mansion: string;
  crest: { symbol: string; color: string };
  pos: { x: number; y: number }; // ピクセル座標（足元）
  dir: Dir;
  path: { x: number; y: number }[]; // タップ移動の経路（タイル）
}

export interface LedgerEntry { day: number; category: string; amount: number; kind: 'income' | 'expense'; note?: string }
export interface JournalEntry { day: number; minute: number; text: string; tag: string }
export interface Notice { id: number; text: string; day: number; minute: number }

export interface GameState {
  version: number;
  createdAt: string;
  player: Player;
  clock: { day: number; minute: number; speed: 0 | 1 | 4 | 16 };
  ageMode: 'fixed' | 'aging';
  characters: Record<CharacterId, Character>;
  order: CharacterId[];
  finance: { gold: number; ledger: LedgerEntry[]; monthly: { month: number; income: number; expense: number }[] };
  journal: JournalEntry[];
  notices: Notice[];
  estate: { luxury: Record<FacilityId, number> };
  album: { id: string; charId: CharacterId; event: string; day: number }[];
  flags: Record<string, unknown>;
  seq: number; // ID採番
}
