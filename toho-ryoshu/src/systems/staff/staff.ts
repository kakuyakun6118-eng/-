// 人事管理: 職務の変更・兼任・担当施設・専属侍女任命・身分の解放
import type { GameState } from '../../core/types';
import { JOB_BY_ID } from '../../data/jobs';
import { FACILITY_BY_ID } from '../../data/estate';
import { addJournal, notify, remember } from '../journal';
import { fullName } from '../newGame';

export const MAX_JOBS = 3;
export const MAX_PERSONAL_MAIDS = 5;

export function setJobs(state: GameState, id: string, jobs: string[]) {
  const c = state.characters[id];
  if (!c) throw new Error('人物が存在しません');
  const uniq = [...new Set(jobs)];
  if (!uniq.length) throw new Error('職務を1つ以上選んでください');
  if (uniq.length > MAX_JOBS) throw new Error(`兼任は${MAX_JOBS}つまでです`);
  for (const j of uniq) if (!JOB_BY_ID[j]) throw new Error(`未定義の職務: ${j}`);
  if (uniq.includes('専属侍女') && !c.jobs.includes('専属侍女')) {
    const count = state.order.filter((x) => state.characters[x].jobs.includes('専属侍女')).length;
    if (count >= MAX_PERSONAL_MAIDS) throw new Error(`専属侍女は${MAX_PERSONAL_MAIDS}人までです`);
  }
  const before = c.jobs.join('・');
  c.jobs = uniq;
  c.personalMaid = uniq.includes('専属侍女');
  addJournal(state, `${c.name}の職務を「${before}」から「${uniq.join('・')}」に改めた。`, '人事');
}

export function setAssignedFacility(state: GameState, id: string, facility: string | null) {
  const c = state.characters[id];
  if (facility && !FACILITY_BY_ID[facility]) throw new Error('未定義の施設です');
  c.assignedFacility = facility;
  addJournal(state, `${c.name}の担当を${facility ? FACILITY_BY_ID[facility].name : '職務の既定'}とした。`, '人事');
}

/**
 * 身分の解放。法的身分を解放民にし、首輪を外す。
 * 恋愛関係は自動では進めない（本人の意思で後から進む）。解放後は恋愛の上限が外れるだけ。
 */
export function emancipate(state: GameState, id: string) {
  const c = state.characters[id];
  if (!c) throw new Error('人物が存在しません');
  if (c.legalStatus !== '奴隷') throw new Error(`${c.name}は奴隷身分ではありません`);
  c.legalStatus = '解放民';
  c.statusOrnament = null;
  c.relationship.romanceLockedUntilFreed = false;
  const e = c.emotion;
  const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
  e.freedomWish = clamp(e.freedomWish * 0.3);
  e.happiness = clamp(e.happiness + 20);
  e.trust = clamp(e.trust + 15);
  e.selfEsteem = clamp(e.selfEsteem + 15);
  e.stress = clamp(e.stress - 15);
  e.affection = clamp(e.affection + 5);
  remember(state, c, '解放', `${fullName(state.player)}様に解放していただき、首輪を外していただいた日`, 100, ['解放', '記念日']);
  addJournal(state, `${c.name}を解放した。首輪が外され、${c.name}は解放民となった。本人の希望により、引き続き館で${c.jobs.join('・')}として務める。`, '解放');
  notify(state, `${c.name}が解放民となりました`);
}
