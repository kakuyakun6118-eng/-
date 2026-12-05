// 設計データから人物一覧(Markdown)・初期データ(JSON)・イラスト制作依頼一覧(CSV)を生成する
// 実行: node toho-ryoshu/scripts/gen-design.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHARACTERS, PERSONALITIES } from '../design/characters.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const P = (id) => `${id} ${PERSONALITIES[id]}`;

// ── 決定的な疑似乱数（IDから毎回同じ値を作る） ──
function rng(seed) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
}
const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));

// 職務ごとの能力の基準値
const SKILLS = ['dance', 'song', 'instrument', 'cooking', 'culture', 'conversation', 'hospitality', 'housework', 'management', 'sociability'];
const SKILL_JA = { dance: '舞踊', song: '歌唱', instrument: '楽器', cooking: '料理', culture: '教養', conversation: '会話', hospitality: '接客', housework: '家事', management: '管理', sociability: '社交' };
const JOB_BONUS = {
  侍女長: { management: 35, housework: 25, hospitality: 20, culture: 20 }, 邸宅管理人: { management: 15 },
  専属侍女: { hospitality: 25, conversation: 20, housework: 15, culture: 10 }, 一般侍女: { housework: 25, hospitality: 10 },
  踊り子: { dance: 40, song: 15, sociability: 15 }, 楽師: { instrument: 40, song: 25, culture: 10 },
  書記: { culture: 35, management: 15 }, 財産管理係: { management: 35, culture: 15 }, 宝物庫管理係: { management: 30, culture: 20 },
  衣装係: { housework: 25, culture: 5 }, 衣装庫係: { housework: 25 }, 料理係: { cooking: 45, housework: 10 }, 食料庫係: { management: 10, cooking: 10 },
  給仕係: { hospitality: 30, housework: 10 }, 茶係: { hospitality: 15, cooking: 10 }, 侍宴係: { hospitality: 30, sociability: 20, conversation: 10 },
  清掃係: { housework: 35 }, 庭園係: { housework: 20, culture: 5 }, 馬屋係: { housework: 15 }, 浴殿係: { hospitality: 25, housework: 15 },
  側仕え: { hospitality: 20, conversation: 10 }, 回廊管理: { housework: 10, management: 5 },
};

function buildCharacter(c) {
  const r = rng(c.id);
  const skills = {};
  for (const s of SKILLS) skills[s] = 20 + r() * 20;
  for (const j of c.job) for (const [s, v] of Object.entries(JOB_BONUS[j] ?? {})) skills[s] += v;
  skills.sociability = (skills.sociability + c.k[2]) / 2;
  skills.conversation = (skills.conversation + c.k[1] * 0.5 + c.k[2] * 0.5) / 2 + 10;
  for (const s of SKILLS) skills[s] = clamp(skills[s]);

  const enslaved = c.status === '奴隷';
  // ユーザー指定: 全員が最初から好意を持っている
  const emotion = {
    affection: clamp(70 + r() * 20),           // 好感度
    love: clamp((enslaved ? 35 : 40) + r() * 25), // 愛情
    trust: clamp(55 + r() * 25),
    intimacy: clamp(30 + r() * 25),
    heartbeat: clamp(45 + r() * 30),            // ときめき
    jealousy: clamp(10 + (100 - c.poly) * 0.3 + r() * 10),
    loyalty: clamp(60 + r() * 25),
    happiness: clamp(enslaved ? 50 + r() * 15 : 60 + r() * 20),
    loneliness: clamp(20 + r() * 25),
    fatigue: clamp(10 + r() * 20),
    stress: clamp(enslaved ? 25 + r() * 20 : 10 + r() * 20),
    selfEsteem: c.k[3],
    freedomWish: clamp(enslaved ? 55 + r() * 40 : 10 + r() * 20),
  };
  // 初期の関係段階: 好意は全員高いが、奴隷身分は「恋愛感情」までで止まる（解放後に両想い以降へ）
  let stage = emotion.love >= 55 ? '恋愛感情' : '親しい関係';
  if (c.id === 'C001') stage = '恋愛感情';
  return {
    id: c.id, name: c.name, kana: c.kana, age: c.age, birthday: c.bday, origin: c.origin,
    legalStatus: c.status, jobs: c.job, room: c.room, joinedOn: '継承時より在籍',
    statusOrnament: c.collar ? { kind: 'collar', material: c.collar } : null,
    appearance: { face: c.look[0], hairColor: c.look[1], hairStyle: c.look[2], eyes: c.look[3], skin: c.look[4], heightCm: c.look[5], build: c.look[6], outfit: c.outfit },
    personal: { hobby: c.like[0], food: c.like[1], favOutfit: c.like[2], gem: c.like[3], flower: c.like[4], dream: c.dream, loveView: c.loveView, secret: c.secret },
    personality: { main: c.p[0], sub: [c.p[1], c.p[2]], hidden: c.p[3], romantic: c.p[4], initiative: c.k[0], expressiveness: c.k[1], sociability: c.k[2], pride: c.k[3], polyAcceptance: c.poly },
    skills, emotion, relationship: { stage, romanceLockedUntilFreed: enslaved },
    sampleLine: c.line,
  };
}

const chars = CHARACTERS.map(buildCharacter);
mkdirSync(join(root, 'design'), { recursive: true });
writeFileSync(join(root, 'design/initial-characters.json'), JSON.stringify(chars, null, 2) + '\n');

// ── 人物一覧 Markdown ──
const count = (f) => chars.filter(f).length;
let md = `# 初期女性30人 人物設定\n\n> 自動生成: \`node toho-ryoshu/scripts/gen-design.mjs\`（正本は \`design/characters.mjs\`）。能力・感情の初期値は職務と人物IDから決定的に算出し、後で個別調整できます。\n\n`;
md += `| 区分 | 人数 |\n|---|---|\n| 侍女長 | ${count((c) => c.jobs.includes('侍女長'))} |\n| 専属侍女 | ${count((c) => c.jobs.includes('専属侍女'))} |\n| 一般侍女 | ${count((c) => c.jobs.includes('一般侍女'))} |\n| 踊り子 | ${count((c) => c.jobs.includes('踊り子'))} |\n| 奴隷身分 | ${count((c) => c.legalStatus === '奴隷')}（${Math.round((count((c) => c.legalStatus === '奴隷') / chars.length) * 100)}%） |\n| 合計 | ${chars.length} |\n\n`;
md += `**好意の前提**: 全員の初期好感度は70〜90。奴隷身分の18人も主人公を慕っていますが、関係段階は「恋愛感情」までで止まり、**解放（解放民）後に本人の意思で両想い・恋人へ進める**仕様です（第7章・第20章の「権力と同意を結びつけない」要件を守るため）。\n\n`;
md += `## 一覧\n\n| ID | 名前 | 年齢 | 出身 | 身分 | 職務 | 主性格 | 恋愛時 | 好感度 | 関係 |\n|---|---|---|---|---|---|---|---|---|---|\n`;
for (const c of chars) md += `| ${c.id} | ${c.name}（${c.kana}） | ${c.age} | ${c.origin} | ${c.legalStatus}${c.statusOrnament ? `（${c.statusOrnament.material}の首輪）` : ''} | ${c.jobs.join('・')} | ${PERSONALITIES[c.personality.main]} | ${PERSONALITIES[c.personality.romantic]} | ${c.emotion.affection} | ${c.relationship.stage} |\n`;
md += `\n## 個別設定\n`;
for (const c of chars) {
  const a = c.appearance, p = c.personal, q = c.personality;
  md += `\n### ${c.id} ${c.name}（${c.kana}）\n\n`;
  md += `- **基本**: ${c.age}歳／誕生日 ${c.birthday.replace('-', '月')}日／${c.origin}／${c.legalStatus}／${c.jobs.join('・')}／居室: ${c.room}\n`;
  md += `- **容姿**: ${a.face}。${a.hairColor}の髪、${a.hairStyle}。瞳は${a.eyes}、肌は${a.skin}。${a.heightCm}cm、${a.build}${c.statusOrnament ? `。${c.statusOrnament.material}の身分の首輪` : ''}\n`;
  md += `- **衣装**: ${a.outfit}\n`;
  md += `- **性格**: 主 ${P(q.main)}／副 ${P(q.sub[0])}・${P(q.sub[1])}／隠れ ${P(q.hidden)}／恋愛時 ${P(q.romantic)}\n`;
  md += `- **気質**: 積極性 ${q.initiative}・感情表現 ${q.expressiveness}・社交性 ${q.sociability}・自尊心 ${q.pride}・複数交際の受容 ${q.polyAcceptance}\n`;
  md += `- **好み**: 趣味 ${p.hobby}／好物 ${p.food}／衣装 ${p.favOutfit}／宝石 ${p.gem}／花 ${p.flower}\n`;
  md += `- **夢**: ${p.dream}\n- **恋愛観**: ${p.loveView}\n- **秘密**: ${p.secret}\n`;
  md += `- **能力**: ${SKILLS.map((s) => `${SKILL_JA[s]}${c.skills[s]}`).join(' ')}\n`;
  md += `- **口調例**: 「${c.sampleLine}」\n`;
}
writeFileSync(join(root, 'docs/02_初期女性30人.md'), md);

// ── イラスト制作依頼一覧 CSV ──
const EXPR = ['normal', 'smile', 'bigsmile', 'shy', 'blush', 'surprise', 'angry', 'sad', 'tears', 'jealous', 'anxious', 'happy', 'lonely', 'serious', 'relief', 'sleepy'];
const EXPR_JA = ['通常', '微笑み', '満面の笑顔', '照れ', '赤面', '驚き', '怒り', '悲しみ', '涙', '嫉妬', '不安', '幸福', '寂しさ', '真剣', '安心', '眠そう'];
const EXPR_EN = ['neutral calm expression', 'gentle smile', 'radiant big smile', 'shy averted gaze', 'deep blush', 'surprised', 'politely angry, frowning', 'sad', 'teary eyes', 'sulky jealous pout', 'anxious', 'blissful happy', 'lonely wistful', 'serious', 'relieved', 'sleepy half-closed eyes'];
const header = ['画像ID', '人物ID', '人物名', '年齢', '出身地域', '身分', '職務', '性格', '顔立ち', '髪色', '髪型', '瞳の色', '肌の色', '体型', '衣装', '装飾品', '表情', 'ポーズ', '背景', 'イベント名', 'ファイル名', '推奨画像サイズ', '制作優先度', '制作状況', '画像生成用プロンプト'];
const rows = [header];
const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const STYLE = 'high quality anime-style visual novel illustration, medieval East Asian / Persian / Silk Road fusion fantasy, ornate silk and gold embroidery, elegant, tasteful, adult woman (age stated), consistent character design';
let seq = 0;
const add = (c, kind, o) => {
  seq++;
  const a = c?.appearance;
  rows.push([
    `IMG${String(seq).padStart(4, '0')}`, c?.id ?? '', c?.name ?? '', c?.age ?? '', c?.origin ?? '', c?.legalStatus ?? '', c?.jobs.join('・') ?? '',
    c ? PERSONALITIES[c.personality.main] : '', a?.face ?? '', a?.hairColor ?? '', a?.hairStyle ?? '', a?.eyes ?? '', a?.skin ?? '', a?.build ?? '',
    o.outfit ?? a?.outfit ?? '', c ? [c.personal.gem, c.statusOrnament ? `${c.statusOrnament.material}の身分の首輪` : ''].filter(Boolean).join('・') : '',
    o.expr ?? '', o.pose ?? '', o.bg ?? '', o.event ?? '', o.file, o.size, o.priority, '未制作', o.prompt,
  ]);
};
const look = (c) => {
  const a = c.appearance;
  const orn = c.statusOrnament ? `, wearing a slim engraved ${c.statusOrnament.material === '革製' ? 'leather' : c.statusOrnament.material === '銀製' ? 'silver' : 'gold filigree'} neck band as a historical status ornament (non-restrictive, decorative)` : '';
  return `${c.age}-year-old woman from ${c.origin}, ${a.face}, ${a.hairColor} hair, ${a.hairStyle}, ${a.eyes} eyes, ${a.skin} skin, ${a.heightCm}cm, ${a.build}${orn}`;
};
for (const c of chars) {
  add(c, 'map', { pose: '歩行4方向×4コマ＋待機', expr: '-', file: `chars/${c.id}/map_${c.id}_default.webp`, size: '48x64/コマ（シート 192x256）', priority: 'P1',
    prompt: `pixel-art style top-down RPG sprite sheet, 4 directions x 4 walking frames, ${look(c)}, wearing ${c.appearance.outfit}, transparent background` });
  EXPR.forEach((e, i) => add(c, 'portrait', { expr: EXPR_JA[i], pose: '正面立ち（腰上）', bg: '透過', file: `chars/${c.id}/portrait_${c.id}_default_${e}_front.webp`, size: '1200x1800',
    priority: i < 2 ? 'P1' : i < 6 ? 'P2' : 'P3',
    prompt: `${STYLE}, waist-up standing portrait, facing viewer, ${EXPR_EN[i]}, ${look(c)}, wearing ${c.appearance.outfit}, transparent background. Keep exactly the same face and hairstyle as the base image of ${c.id}.` }));
  const outfits = [['nightwear', '夜着（上品な絹の寝間着、露出控えめ）'], ['formal', '正装（宴・式典用の豪華な絹衣）']];
  if (c.jobs.includes('踊り子')) outfits.push(['dance', '舞踊衣装']);
  for (const [o, oj] of outfits) add(c, 'portrait', { outfit: oj, expr: '通常', pose: '正面立ち（腰上）', bg: '透過', file: `chars/${c.id}/portrait_${c.id}_${o}_normal_front.webp`, size: '1200x1800', priority: 'P3',
    prompt: `${STYLE}, waist-up standing portrait, neutral, ${look(c)}, wearing ${oj}, transparent background. Same face as ${c.id} base.` });
  for (const [ev, evj, bg] of [['first_meeting', '初対面', '大広間'], ['confession', '告白', '月夜の庭園'], ['moon_night', '月夜の語らい', '東屋']]) add(c, 'cg', { event: evj, bg, expr: '-', pose: '専用構図', file: `cg/${c.id}/cg_${c.id}_${ev}.webp`, size: '1920x1080', priority: 'P4',
    prompt: `${STYLE}, wide 16:9 event CG, ${evj} scene at ${bg}, ${look(c)}, wearing ${c.appearance.outfit}, romantic and tasteful, the protagonist seen from behind or out of frame` });
}
const BGS = ['主人の寝室', '執務室', '私的応接室', '専用浴室', '衣装室', '書斎', '専用庭園', '大広間', '晩餐室', '宴会殿', '舞踊殿', '音楽室', '大浴殿', '庭園', '池', '噴水', '回廊', '東屋', '屋上庭園', '侍女長の部屋', '専属侍女の個室', '一般侍女居住棟', '踊り子居住棟', '使用人居住棟', '客殿', '恋人用居住棟', '側室用居住棟', '正妻の居室', '宝物庫', '厨房', '食料庫', '衣装庫', '管理事務室', '正門', '馬屋'];
BGS.forEach((b, i) => add(null, 'bg', { bg: b, file: `bg/bg_${String(i + 1).padStart(2, '0')}_day.webp`, size: '1920x1080', priority: i < 19 ? 'P2' : 'P3',
  prompt: `visual novel background, no people, interior/exterior of a luxurious medieval East Asian–Persian palace: ${b}, marble, silk drapes, gold ornaments, incense burners, carpets, daytime` }));
writeFileSync(join(root, 'design/illustrations.csv'), '﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n') + '\r\n');
console.log(`characters: ${chars.length}, illustration rows: ${rows.length - 1}`);
