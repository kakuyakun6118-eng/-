import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { input, store, useGame } from '../../core/store';
import { FACILITIES, type Zone } from '../../data/estate';
import { dailyBreakdown } from '../../systems/finance/finance';
import { fullName } from '../../systems/newGame';
import { MANUAL_SLOTS, exportToFile, importFromFile, listSlots, readSlot, writeSlot, deleteSlot, LAST_EXPORT_KEY, type SlotId } from '../../systems/save/save';
import { setAgeMode } from '../../systems/sim';
import { formatDate, formatTime } from '../../systems/time/clock';
import { Panel } from '../Panel';
import { AI_ERROR, aiReply, loadAi, saveAi, type AiSettings } from '../../systems/talk/ai';
import { checkLocalCrash, LOCAL_MODELS, deleteLocalModel, ensureLocal, loadLocal, localRephrase, localStatus, saveLocal, subscribeLocal, unloadLocal, webgpuAvailable, type LocalModel, type LocalSettings } from '../../systems/talk/local';

const yen = (n: number) => Math.floor(n).toLocaleString();

export function FinancePanel({ onClose }: { onClose: () => void }) {
  const s = useGame()!;
  const { income, expense } = dailyBreakdown(s);
  const inSum = income.reduce((a, b) => a + b.amount, 0), outSum = expense.reduce((a, b) => a + b.amount, 0);
  const recent = [...s.finance.ledger].reverse().slice(0, 60);
  return (
    <Panel title="財産管理" onClose={onClose} wide>
      <div className="finance">
        <div className="big-gold">金貨 <b>{yen(s.finance.gold)}</b> 枚</div>
        <div className="two-col">
          <table>
            <caption>1日あたりの収入（年 {yen(inSum * 360)} 枚）</caption>
            <tbody>{income.map((i) => <tr key={i.category}><td>{i.category}</td><td className="num">+{yen(i.amount)}</td></tr>)}</tbody>
          </table>
          <table>
            <caption>1日あたりの支出</caption>
            <tbody>{expense.map((i) => <tr key={i.category}><td>{i.category}</td><td className="num">−{yen(i.amount)}</td></tr>)}</tbody>
          </table>
        </div>
        <p>差し引き 1日 <b className={inSum - outSum >= 0 ? 'plus' : 'minus'}>{inSum - outSum >= 0 ? '+' : ''}{yen(inSum - outSum)}</b> 枚（毎日0時に計上）</p>
        <h4>月ごとの収支</h4>
        <table className="ledger">
          <tbody>{[...s.finance.monthly].reverse().map((m) => <tr key={m.month}><td>{Math.floor(m.month / 100)}年{m.month % 100}月</td><td className="num">+{yen(m.income)}</td><td className="num">−{yen(m.expense)}</td></tr>)}</tbody>
        </table>
        <h4>直近の帳簿</h4>
        {recent.length ? (
          <table className="ledger"><tbody>{recent.map((l, i) => <tr key={i}><td>{formatDate(l.day)}</td><td>{l.category}{l.note ? `（${l.note}）` : ''}</td><td className={`num ${l.kind === 'income' ? 'plus' : 'minus'}`}>{l.kind === 'income' ? '+' : '−'}{yen(l.amount)}</td></tr>)}</tbody></table>
        ) : <p className="dim">最初の締めは今夜0時です。</p>}
      </div>
    </Panel>
  );
}

export function JournalPanel({ onClose }: { onClose: () => void }) {
  const s = useGame()!;
  return (
    <Panel title="日誌" onClose={onClose}>
      <ul className="log">{[...s.journal].reverse().map((j, i) => <li key={i}><time>{formatDate(j.day)} {formatTime(j.minute)}</time><span className="tag">{j.tag}</span>{j.text}</li>)}</ul>
    </Panel>
  );
}

const ZONES: Zone[] = ['主人専用区画', '交流・娯楽区画', '居住区画', '管理区画', '屋外'];
export function MapPanel({ onClose }: { onClose: () => void }) {
  const s = useGame()!;
  const here = (fid: string) => s.order.filter((id) => s.characters[id].position.facility === fid).map((id) => s.characters[id].name);
  return (
    <Panel title="邸宅の地図・高速移動" onClose={onClose} wide>
      {ZONES.map((z) => (
        <section key={z}>
          <h4>{z}</h4>
          <div className="fac-grid">
            {FACILITIES.filter((f) => f.zone === z && f.id !== 'pond').map((f) => {
              const people = here(f.id);
              return (
                <button key={f.id} className="fac" onClick={() => { input.fastTravelTo = f.id; onClose(); }} data-testid={`travel-${f.id}`}>
                  <b>{f.name}</b>
                  <small>{people.length ? people.join('、') : '誰もいない'}</small>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </Panel>
  );
}

export function SettingsPanel({ onClose, onSave }: { onClose: () => void; onSave: () => void }) {
  const s = useGame()!;
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone;
  return (
    <Panel title="設定" onClose={onClose}>
      <dl className="kv">
        <dt>主人公</dt><dd>{fullName(s.player)}（{s.player.age}歳）／{s.player.territory}・{s.player.mansion}</dd>
        <dt>年齢の扱い</dt>
        <dd>
          <button className={`chip ${s.ageMode === 'fixed' ? 'on' : ''}`} onClick={() => { setAgeMode(s, 'fixed'); store.emit(); }}>年齢固定</button>
          <button className={`chip ${s.ageMode === 'aging' ? 'on' : ''}`} onClick={() => { setAgeMode(s, 'aging'); store.emit(); }}>年齢進行</button>
          <small className="dim">切り替えても年齢は巻き戻りません</small>
        </dd>
        <dt>内蔵AI</dt><dd><LocalAiForm /></dd>
        <dt>会話エンジン</dt><dd><AiSettingsForm /></dd>
        <dt>ホーム画面</dt><dd>{standalone ? 'ホーム画面から起動中' : 'Safari の共有ボタン →「ホーム画面に追加」で、全画面・オフラインで遊べ、保存データも消えにくくなります'}</dd>
        <dt>セーブ</dt><dd><button className="btn" onClick={onSave}>セーブ・ロード・書き出し</button></dd>
        <dt>版</dt><dd>v{__APP_VERSION__}</dd>
      </dl>
    </Panel>
  );
}

type SlotInfo = Awaited<ReturnType<typeof listSlots>>;
const SLOT_NAME: Record<SlotId, string> = { auto: 'オートセーブ', auto_prev: 'オートセーブ（ひとつ前）', slot1: '記録1', slot2: '記録2', slot3: '記録3', slot4: '記録4', slot5: '記録5' };

export function SavePanel({ onClose, onLoaded }: { onClose: () => void; onLoaded?: () => void }) {
  const s = useGame();
  const [slots, setSlots] = useState<SlotInfo | null>(null);
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const refresh = () => listSlots().then(setSlots).catch((e) => setMsg(`保存領域を読めません: ${e.message}`));
  useEffect(() => { refresh(); }, []);
  const load = async (slot: SlotId) => {
    try {
      const st = await readSlot(slot);
      if (st) { store.load(st); setMsg(`${SLOT_NAME[slot]}を読み込みました`); onLoaded?.(); }
    } catch (e) { setMsg((e as Error).message); }
  };
  const lastExport = localStorage.getItem(LAST_EXPORT_KEY);
  return (
    <Panel title="セーブ・ロード" onClose={onClose}>
      <ul className="slots">
        {(['auto', 'auto_prev', ...MANUAL_SLOTS] as SlotId[]).map((slot) => {
          const info = slots?.[slot];
          return (
            <li key={slot}>
              <div><b>{SLOT_NAME[slot]}</b><small>{info ? ('error' in info ? `⚠ ${info.error}` : `${info.summary}／${new Date(info.savedAt).toLocaleString('ja-JP')}`) : '空き'}</small></div>
              <div className="row">
                {s && slot.startsWith('slot') && <button className="btn" data-testid={`save-${slot}`} onClick={async () => { await writeSlot(slot, s); setMsg(`${SLOT_NAME[slot]}に保存しました`); refresh(); }}>保存</button>}
                {info && !('error' in info) && <button className="btn" data-testid={`load-${slot}`} onClick={() => load(slot)}>読込</button>}
                {info && slot.startsWith('slot') && <button className="btn ghost" onClick={async () => { await deleteSlot(slot); refresh(); }}>消去</button>}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="row wrap">
        {s && <button className="btn gold" onClick={async () => { try { const n = await exportToFile(s); localStorage.setItem(LAST_EXPORT_KEY, new Date().toISOString()); setMsg(`書き出しました: ${n}`); } catch (e) { setMsg((e as Error).message); } }}>ファイルに書き出す</button>}
        <button className="btn" onClick={() => fileRef.current?.click()}>ファイルから読み込む</button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          try { store.load(await importFromFile(f)); setMsg('読み込みました'); onLoaded?.(); } catch (er) { setMsg((er as Error).message); }
          e.target.value = '';
        }} />
      </div>
      <p className="dim">iPhone の Safari は、しばらく遊ばないと保存データを消すことがあります。大切な記録はファイルに書き出してください。{lastExport ? `（最後の書き出し: ${new Date(lastExport).toLocaleString('ja-JP')}）` : '（まだ書き出していません）'}</p>
      {msg && <p className="msg" role="status">{msg}</p>}
    </Panel>
  );
}

export function ComingSoon({ title, phase, onClose }: { title: string; phase: string; onClose: () => void }) {
  return (
    <Panel title={title} onClose={onClose}>
      <p>この画面は <b>{phase}</b> で実装予定です（未実装）。</p>
    </Panel>
  );
}

/** AI会話の設定：中継サーバーのURLと合言葉だけを保存する（APIキーは入れない） */
function AiSettingsForm() {
  const [a, setA] = useState(loadAi);
  const [msg, setMsg] = useState('');
  const upd = (p: Partial<AiSettings>) => { const n = { ...a, ...p }; setA(n); saveAi(n); setMsg(''); };
  const test = async () => {
    const s = store.state!;
    const c = s.characters[s.order[0]];
    setMsg('確かめています…');
    const r = await aiReply(s, c, '調子はどうだ', [], { ...a, enabled: true });
    setMsg('text' in r ? `つながりました：「${r.text}」` : `つながりません：${AI_ERROR[r.error] ?? r.error}`);
  };
  return (
    <div className="ai-form" data-testid="ai-settings">
      <label><input type="checkbox" checked={a.enabled} onChange={(e) => upd({ enabled: e.target.checked })} data-testid="ai-enabled" style={{ width: 'auto' }} /> AI会話を使う（Claude Haiku 5.5・中継サーバー経由）</label>
      <input placeholder="中継サーバーのURL（https://…workers.dev）" value={a.url} onChange={(e) => upd({ url: e.target.value.trim() })} data-testid="ai-url" inputMode="url" autoCapitalize="off" autoCorrect="off" />
      <input placeholder="合言葉（中継サーバーに登録したもの）" type="password" value={a.pass} onChange={(e) => upd({ pass: e.target.value })} data-testid="ai-pass" autoCapitalize="off" autoCorrect="off" />
      <div><button className="btn" onClick={test} disabled={!a.url || !a.pass} data-testid="ai-test">接続を確かめる</button></div>
      {msg && <small data-testid="ai-msg">{msg}</small>}
      <small className="dim">APIキーはここには入れません（中継サーバー側に保管します）。AIが使えない時は、自動でオフラインの会話になります。AIの利用料は Anthropic の API 契約に従量で請求されます。</small>
    </div>
  );
}

/** 内蔵AI（端末の中で動く）の設定：モデルを選んでダウンロードし、会話の言い回しに使う */
function LocalAiForm() {
  const [a, setA] = useState(() => { checkLocalCrash(); return loadLocal(); });
  const st = useSyncExternalStore(subscribeLocal, localStatus);
  const [msg, setMsg] = useState('');
  const upd = (p: Partial<LocalSettings>) => { const n = { ...a, ...p }; setA(n); saveLocal(n); setMsg(''); if (!n.enabled) void unloadLocal(); };
  const prepare = () => { setMsg(''); void ensureLocal({ ...a, enabled: true }); };
  const test = async () => {
    const s = store.state!;
    const c = s.characters[s.order[0]];
    setMsg('試しています…');
    const r = await localRephrase(c, '調子はどうだ', 'はい、元気でございます。ご主人様のおかげで、心身ともに健やかに過ごしております。');
    setMsg(r.used ? `動きました：「${r.text}」` : `言い直しを使えませんでした（${r.why === 'timeout' ? '時間切れ' : r.why === 'rejected' ? '検査で不合格' : '未準備'}）。下書き：「${r.text}」`);
  };
  const gpu = webgpuAvailable();
  return (
    <div className="ai-form" data-testid="local-ai">
      <label><input type="checkbox" checked={a.enabled} onChange={(e) => upd({ enabled: e.target.checked })} data-testid="local-enabled" style={{ width: 'auto' }} /> 内蔵AIで会話の言い回しを自然にする（端末の中で動作・無料・試作）</label>
      <select value={a.model} onChange={(e) => { upd({ model: e.target.value as LocalModel }); void unloadLocal(); }} data-testid="local-model">
        {(Object.keys(LOCAL_MODELS) as LocalModel[]).map((k) => <option key={k} value={k}>{LOCAL_MODELS[k].label}／{LOCAL_MODELS[k].size}</option>)}
      </select>
      <div className="row wrap">
        <button className="btn" onClick={prepare} disabled={!a.enabled || st.state === 'loading' || (st.state === 'ready' && st.model === a.model)} data-testid="local-prepare">{st.state === 'ready' && st.model === a.model ? '準備済み' : 'ダウンロードして準備'}</button>
        <button className="btn" onClick={test} disabled={st.state !== 'ready'} data-testid="local-test">試す</button>
        <button className="btn ghost" onClick={async () => { await deleteLocalModel(a.model); setMsg('端末に保存したモデルを消しました'); }} data-testid="local-delete">保存分を消す</button>
      </div>
      {st.state === 'loading' && <progress max={1} value={st.progress} data-testid="local-progress" style={{ width: '100%' }} />}
      {st.state !== 'off' && <small data-testid="local-status">{st.state === 'loading' ? `${Math.round(st.progress * 100)}%　` : ''}{st.text}</small>}
      {msg && <small data-testid="local-msg">{msg}</small>}
      <small className="dim">
        {gpu ? '' : 'このブラウザは WebGPU に対応していないため使えません（iOS 26 以降の Safari が必要です）。'}
        初回だけモデルをダウンロードします（Wi‑Fi 推奨）。返事の中身（気持ち・好み・記憶）はこれまでどおりゲームが決め、内蔵AIは言い回しだけを直します。敬語でない・決まりに合わない言い直しは使わず、元の返事を出します。会話の内容は端末の外に送られません。
      </small>
    </div>
  );
}
