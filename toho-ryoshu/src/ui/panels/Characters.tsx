import { useMemo, useState } from 'react';
import { useGame } from '../../core/store';
import type { Character, GameState } from '../../core/types';
import { FACILITY_BY_ID } from '../../data/estate';
import { pName } from '../../data/personalities';
import { fullName } from '../../systems/newGame';
import { formatDate, formatTime } from '../../systems/time/clock';
import { ORDER_LABEL } from '../../systems/orders/orders';
import { Bar, Panel } from '../Panel';
import { Portrait } from '../Portrait';

export const whereText = (c: Character) => {
  const f = c.position.facility ? FACILITY_BY_ID[c.position.facility]?.name : '庭の小道';
  const to = c.position.target ? FACILITY_BY_ID[c.position.target]?.name : '';
  return c.position.path.length ? `${f ?? '庭の小道'} → ${to}へ移動中（${c.position.activity}）` : `${f}（${c.position.activity}）`;
};

export function CharacterList({ onClose, onOpen }: { onClose: () => void; onOpen: (id: string) => void }) {
  const s = useGame()!;
  const [status, setStatus] = useState('すべて');
  const [q, setQ] = useState('');
  const list = useMemo(
    () => s.order.map((id) => s.characters[id]).filter((c) => (status === 'すべて' || c.legalStatus === status) && (!q || c.name.includes(q) || c.jobs.join().includes(q) || c.origin.includes(q))),
    [s, status, q, s.clock.minute],
  );
  return (
    <Panel title={`人物一覧（${s.order.length}人）`} onClose={onClose} wide>
      <div className="filters">
        {['すべて', '貴族', '自由民', '奴隷', '解放民'].map((x) => (
          <button key={x} className={`chip ${status === x ? 'on' : ''}`} onClick={() => setStatus(x)}>{x}</button>
        ))}
        <input className="search" placeholder="名前・職務・出身で検索" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="card-grid">
        {list.map((c) => (
          <button key={c.id} className="char-card" onClick={() => onOpen(c.id)} data-testid={`card-${c.id}`}>
            <Portrait c={c} className="thumb" />
            <div className="cc-text">
              <b>{c.name}</b>
              <small>{c.age}歳・{c.legalStatus}{c.statusOrnament ? `（${c.statusOrnament.material}の首輪）` : ''}</small>
              <small>{c.jobs.join('・')}</small>
              <small className="dim">{whereText(c)}</small>
              <small>好感度 <Bar value={c.emotion.affection} color="var(--crimson-l)" /> {c.relationship.stage}</small>
            </div>
          </button>
        ))}
      </div>
    </Panel>
  );
}

const EMO: [keyof Character['emotion'], string, string?][] = [
  ['affection', '好感度', 'var(--crimson-l)'], ['love', '愛情', 'var(--crimson-l)'], ['trust', '信頼'], ['intimacy', '親密度'], ['heartbeat', 'ときめき', 'var(--crimson-l)'],
  ['jealousy', '嫉妬心', '#a070c0'], ['loyalty', '忠誠心'], ['happiness', '幸福度', 'var(--jade)'], ['loneliness', '寂しさ', '#6080b0'], ['fatigue', '疲労', '#888'],
  ['stress', 'ストレス', '#888'], ['selfEsteem', '自尊心'], ['freedomWish', '自由への願望', 'var(--jade)'],
];
const SKILL: [string, string][] = [['dance', '舞踊'], ['song', '歌唱'], ['instrument', '楽器演奏'], ['cooking', '料理'], ['culture', '教養'], ['conversation', '会話'], ['hospitality', '接客'], ['housework', '家事'], ['management', '管理能力'], ['sociability', '社交性']];

export function CharacterDetail({ id, onClose, onStaff, onImages }: { id: string; onClose: () => void; onStaff: () => void; onImages?: () => void }) {
  const s = useGame()!;
  const c = s.characters[id];
  const [tab, setTab] = useState('基本');
  const a = c.appearance, p = c.personal, q = c.personality;
  return (
    <Panel title={`${c.name}（${c.kana}）`} onClose={onClose} wide>
      <div className="detail">
        <div className="detail-left">
          <Portrait c={c} className="detail-portrait" />
          {onImages && <button className="btn" onClick={onImages} data-testid="open-images">画像を読み込む</button>}
        </div>
        <div className="detail-main">
          <div className="tabs">
            {['基本', '容姿', '性格', '感情', '関係', '記憶'].map((t) => <button key={t} className={`chip ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>{t}</button>)}
          </div>
          {tab === '基本' && (
            <dl className="kv">
              <dt>人物ID</dt><dd>{c.id}</dd>
              <dt>年齢</dt><dd>{c.age}歳（誕生日 {c.birthday.replace('-', '月')}日）</dd>
              <dt>出身</dt><dd>{c.origin}</dd>
              <dt>法的身分</dt><dd>{c.legalStatus}{c.statusOrnament ? `（${c.statusOrnament.material}の首輪）` : ''}</dd>
              <dt>職務</dt><dd>{c.jobs.join('・')}{c.assignedFacility ? `／担当 ${FACILITY_BY_ID[c.assignedFacility].name}` : ''} <button className="link" onClick={onStaff}>人事へ</button></dd>
              <dt>居室</dt><dd>{c.roomLabel}</dd>
              <dt>現在地</dt><dd>{whereText(c)}</dd>
              {c.order && <><dt>{c.legalStatus === '奴隷' ? '命令' : '指示'}</dt><dd>{ORDER_LABEL[c.order.kind]}{c.order.facility ? `（${FACILITY_BY_ID[c.order.facility]?.name}）` : ''}</dd></>}
              <dt>加入</dt><dd>{c.joinedOn}</dd>
              <dt>能力</dt><dd className="skills">{SKILL.map(([k, n]) => <span key={k}>{n} {c.skills[k as keyof typeof c.skills]}</span>)}</dd>
            </dl>
          )}
          {tab === '容姿' && (
            <dl className="kv">
              <dt>顔立ち</dt><dd>{a.face}</dd><dt>髪</dt><dd>{a.hairColor}・{a.hairStyle}</dd><dt>瞳</dt><dd>{a.eyes}</dd>
              <dt>肌</dt><dd>{a.skin}</dd><dt>身長・体型</dt><dd>{a.heightCm}cm・{a.build}</dd><dt>衣装</dt><dd>{a.outfit}</dd>
              <dt>好きな衣装</dt><dd>{p.favOutfit}</dd><dt>好きな宝石</dt><dd>{p.gem}</dd>
            </dl>
          )}
          {tab === '性格' && (
            <dl className="kv">
              <dt>主性格</dt><dd>{pName(q.main)}</dd><dt>副性格</dt><dd>{pName(q.sub[0])}・{pName(q.sub[1])}</dd>
              <dt>隠れた性格</dt><dd>{c.emotion.intimacy >= 60 ? pName(q.hidden) : '？？？（親しくなると分かる）'}</dd>
              <dt>恋愛時の性格</dt><dd>{['恋人', '深い愛情', '側室', '正妻'].includes(c.relationship.stage) ? pName(q.romantic) : '？？？（恋人になると分かる）'}</dd>
              <dt>気質</dt><dd>積極性 {q.initiative}・感情表現 {q.expressiveness}・社交性 {q.sociability}・自尊心 {q.pride}</dd>
              <dt>趣味</dt><dd>{p.hobby}</dd><dt>好物・花</dt><dd>{p.food}・{p.flower}</dd>
              <dt>将来の夢</dt><dd>{p.dream}</dd><dt>恋愛観</dt><dd>{p.loveView}</dd>
              <dt>口調</dt><dd>「{c.sampleLine}」</dd>
            </dl>
          )}
          {tab === '感情' && (
            <div className="emo-grid">
              {EMO.map(([k, n, col]) => <div key={k}><span>{n}</span><Bar value={c.emotion[k]} color={col} /><em>{Math.round(c.emotion[k])}</em></div>)}
            </div>
          )}
          {tab === '関係' && (
            <dl className="kv">
              <dt>関係</dt><dd>{c.relationship.stage}</dd>
              <dt>恋愛の進展</dt><dd>{c.relationship.romanceLockedUntilFreed ? '奴隷身分のため、両想い以降は解放後に本人の意思で進みます' : '本人の意思により進展します'}</dd>
              <dt>専属侍女</dt><dd>{c.personalMaid ? '任命中' : '—'}</dd>
              <dt>複数交際</dt><dd>{q.polyAcceptance >= 60 ? '寛容' : q.polyAcceptance >= 40 ? 'やや抵抗あり' : '独占したい'}</dd>
              <dt>女性同士</dt><dd className="dim">Phase 2 で実装予定</dd>
            </dl>
          )}
          {tab === '記憶' && <Memories s={s} c={c} />}
        </div>
      </div>
    </Panel>
  );
}

function Memories({ s, c }: { s: GameState; c: Character }) {
  const list = [...c.memory.longTerm, ...c.memory.shortTerm].sort((a, b) => b.day * 1440 + b.minute - (a.day * 1440 + a.minute));
  if (!list.length) return <p className="dim">まだ{fullName(s.player)}様との特別な思い出はありません。</p>;
  return (
    <ul className="log">
      {list.map((m) => <li key={m.id}><time>{formatDate(m.day)} {formatTime(m.minute)}</time>{m.importance >= 60 ? '★ ' : ''}{m.text}</li>)}
    </ul>
  );
}
