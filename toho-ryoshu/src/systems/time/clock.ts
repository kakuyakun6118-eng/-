// 暦: 1年=12か月×30日。day は通算日(0始まり)、minute は 0..1439。
// 通常速度では 現実1秒 = ゲーム1分（1日 = 現実24分）。

export const DAYS_PER_MONTH = 30;
export const MONTHS = 12;
export const START_MONTH = 3; // 3月1日（春）開始

export type TimeBand = '早朝' | '朝' | '午前' | '昼' | '午後' | '夕方' | '夜' | '深夜';
export type Season = '春' | '夏' | '秋' | '冬';

export function timeBand(minute: number): TimeBand {
  const h = minute / 60;
  if (h < 4) return '深夜';
  if (h < 6) return '早朝';
  if (h < 9) return '朝';
  if (h < 11) return '午前';
  if (h < 14) return '昼';
  if (h < 17) return '午後';
  if (h < 19) return '夕方';
  if (h < 23) return '夜';
  return '深夜';
}

export function calendar(day: number) {
  const offset = day + (START_MONTH - 1) * DAYS_PER_MONTH;
  const year = 1 + Math.floor(offset / (DAYS_PER_MONTH * MONTHS));
  const month = 1 + (Math.floor(offset / DAYS_PER_MONTH) % MONTHS);
  const date = 1 + (offset % DAYS_PER_MONTH);
  return { year, month, date };
}

export function season(day: number): Season {
  const { month } = calendar(day);
  if (month >= 3 && month <= 5) return '春';
  if (month >= 6 && month <= 8) return '夏';
  if (month >= 9 && month <= 11) return '秋';
  return '冬';
}

export function formatDate(day: number, eraName = '百花') {
  const { year, month, date } = calendar(day);
  return `${eraName}${year}年 ${month}月${date}日`;
}

export function formatTime(minute: number) {
  const h = Math.floor(minute / 60), m = Math.floor(minute % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** 誕生日 "M-D" が今日か。暦は30日制なので31日生まれは30日に祝う */
export function isBirthday(birthday: string, day: number) {
  const [m, d] = birthday.split('-').map(Number);
  const c = calendar(day);
  return c.month === m && c.date === Math.min(d, DAYS_PER_MONTH);
}

/** 時間帯の照明（夜ほど暗く青く） 戻り値: [色, 不透明度] */
export function ambientLight(minute: number): [number, number] {
  const h = minute / 60;
  if (h < 5) return [0x101838, 0.55];
  if (h < 7) return [0x40305a, 0.35 - (h - 5) * 0.15];
  if (h < 17) return [0xffffff, 0];
  if (h < 19) return [0xff8040, (h - 17) * 0.1];
  if (h < 21) return [0x302050, 0.25 + (h - 19) * 0.1];
  return [0x101838, 0.5];
}

/** 年齢: 年齢進行モードでは誕生日に1歳加算。固定モードでは変化しない */
export function absoluteMinute(day: number, minute: number) {
  return day * 1440 + minute;
}
