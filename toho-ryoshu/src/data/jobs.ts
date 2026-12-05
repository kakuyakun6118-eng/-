// 職務の定義と、職務ごとの勤務場所
export interface JobDef { id: string; facilities: string[]; wage: number; evening?: boolean; practice?: '舞踊の練習' | '音楽の練習' }

export const JOBS: JobDef[] = [
  { id: '侍女長', facilities: ['admin_office', 'great_hall', 'north_corridor'], wage: 14 },
  { id: '邸宅管理人', facilities: ['admin_office'], wage: 6 },
  { id: '専属侍女', facilities: ['office', 'private_salon', 'dressing_room', 'master_bedroom'], wage: 10, evening: true },
  { id: '一般侍女', facilities: ['great_hall', 'middle_corridor', 'guest_hall'], wage: 6 },
  { id: '側仕え', facilities: ['private_salon', 'office'], wage: 6, evening: true },
  { id: '給仕係', facilities: ['dining_hall'], wage: 5, evening: true },
  { id: '侍宴係', facilities: ['banquet_hall', 'dining_hall'], wage: 5, evening: true },
  { id: '踊り子', facilities: ['dance_hall'], wage: 9, practice: '舞踊の練習' },
  { id: '楽師', facilities: ['music_room', 'dance_hall'], wage: 8, practice: '音楽の練習' },
  { id: '料理係', facilities: ['kitchen'], wage: 5, evening: true },
  { id: '清掃係', facilities: ['great_hall', 'north_corridor', 'banquet_hall', 'south_corridor', 'guest_hall', 'study'], wage: 4 },
  { id: '衣装係', facilities: ['dressing_room', 'wardrobe_store'], wage: 5 },
  { id: '衣装庫係', facilities: ['wardrobe_store'], wage: 4 },
  { id: '庭園係', facilities: ['central_garden', 'master_garden', 'south_yard'], wage: 4 },
  { id: '書記', facilities: ['admin_office', 'study'], wage: 7 },
  { id: '財産管理係', facilities: ['admin_office'], wage: 7 },
  { id: '宝物庫管理係', facilities: ['treasury'], wage: 7 },
  { id: '浴殿係', facilities: ['great_bath', 'private_bath'], wage: 5 },
  { id: '馬屋係', facilities: ['stable'], wage: 4 },
  { id: '茶係', facilities: ['pavilion', 'private_salon'], wage: 4 },
  { id: '食料庫係', facilities: ['pantry'], wage: 4 },
  { id: '回廊管理', facilities: ['north_corridor', 'middle_corridor', 'south_corridor'], wage: 4 },
];
export const JOB_BY_ID = Object.fromEntries(JOBS.map((j) => [j.id, j]));
export const JOB_IDS = JOBS.map((j) => j.id);

/** 奴隷身分には給与の代わりに手当（社会制度上の扱い）。解放後は職務の給与 */
export const SLAVE_ALLOWANCE = 2;
