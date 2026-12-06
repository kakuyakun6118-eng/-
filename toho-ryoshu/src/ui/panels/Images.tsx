// 画像の読み込み画面: 人物ごとの表情別の立ち絵と、施設ごとの背景（昼・夜）を端末から読み込む
import { useEffect, useState } from 'react';
import { useGame } from '../../core/store';
import { FACILITIES } from '../../data/estate';
import { EXPRESSIONS, EXPR_LABEL, type ExprId } from '../../systems/assets/expressions';
import {
  DEFAULT_COLLAR, bgKey, charKey, deleteUserImage, deleteUserImagesWithPrefix, moveUserImage, putUserImage, removeFlatBackground, setCollarFit,
  defaultFace, exportImagePack, importImagePack, setFaceFit, useUserImages, userImageMeta, userImageUrl, userImagesBytes, type CollarFit, type FaceFit,
} from '../../systems/assets/userImages';
import { Panel } from '../Panel';
import { CollarOverlay } from '../Portrait';

export function ImagesPanel({ onClose, initial }: { onClose: () => void; initial?: string }) {
  const s = useGame()!;
  const v = useUserImages();
  const [tab, setTab] = useState<'人物' | '背景'>('人物');
  const [id, setId] = useState(initial ?? s.order[0]);
  const [bytes, setBytes] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { userImagesBytes().then(setBytes).catch(() => {}); }, [v]);
  const guard = async (p: Promise<unknown>, ok?: string) => {
    try { setMsg('保存しています…'); const r = await p; setMsg(ok ?? (typeof r === 'string' ? r : '保存しました')); }
    catch (e) { setMsg(`保存できませんでした: ${(e as Error).message}`); }
  };
  return (
    <Panel title="画像の読み込み" onClose={onClose} wide>
      <div className="tabs">
        {(['人物', '背景'] as const).map((t) => <button key={t} className={`chip ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>{t}</button>)}
        <small className="dim">使用量 {(bytes / 1048576).toFixed(1)}MB</small>
      </div>
      <p className="dim small">画像はこの端末の中（ブラウザの保存領域）だけに保存され、どこにも送信されません。セーブのファイル書き出しには含まれません。</p>
      <div className="img-tools">
        <label className="btn gold">画像セットを読み込む<input type="file" accept=".json,application/json" data-testid="pack-import"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) guard(importImagePack(f, (d, t) => setMsg(`読み込み中… ${d}/${t}枚`)).then((n) => { if (!n) throw new Error('画像が入っていません'); return `${n}枚の画像を読み込みました`; })); }} /></label>
        <button className="btn" data-testid="pack-export" onClick={() => guard(exportImagePack().then(async (b) => {
          const name = `百花の館_画像セット.json`;
          const file = new File([b], name, { type: 'application/json' });
          if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] }).catch(() => {});
          else { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
        }), '画像セットを書き出しました')}>画像セットを書き出す</button>
      </div>
      {msg && <p className="small" role="status" data-testid="img-msg">{msg}</p>}
      {tab === '人物' ? <CharImages id={id} setId={setId} guard={guard} /> : <BgImages guard={guard} />}
    </Panel>
  );
}

type Guard = (p: Promise<unknown>, ok?: string) => Promise<void>;

function CharImages({ id, setId, guard }: { id: string; setId: (id: string) => void; guard: Guard }) {
  const s = useGame()!;
  useUserImages();
  const c = s.characters[id];
  const [sel, setSel] = useState<ExprId | null>(null);
  const has = (e: ExprId) => !!userImageUrl(charKey(id, e));
  const count = EXPRESSIONS.filter((e) => has(e.id)).length;
  const firstCollar = () => EXPRESSIONS.map((e) => userImageMeta(charKey(id, e.id))?.collar).find(Boolean);
  const upload = (e: ExprId, f?: File) => f && guard(putUserImage(charKey(id, e), f, userImageMeta(charKey(id, e))?.collar ?? firstCollar()), `${EXPR_LABEL[e]}の画像を保存しました`).then(() => setSel(e));
  const bulk = async (files: FileList | null) => {
    if (!files?.length) return;
    const empty = EXPRESSIONS.filter((e) => !has(e.id)).map((e) => e.id);
    const list = [...files].slice(0, empty.length);
    await guard((async () => { for (let i = 0; i < list.length; i++) await putUserImage(charKey(id, empty[i]), list[i], firstCollar()); })(),
      `${list.length}枚を空いている表情に順に入れました。違っていれば各画像を選んで「表情を変更」で直せます${files.length > list.length ? `（空きが足りず${files.length - list.length}枚は入れていません）` : ''}`);
  };
  return (
    <div>
      <div className="img-tools">
        <select value={id} onChange={(e) => { setId(e.target.value); setSel(null); }} data-testid="img-char">
          {s.order.map((cid) => { const x = s.characters[cid]; return <option key={cid} value={cid}>{x.id} {x.name}（{x.jobs[0]}・{x.legalStatus}）</option>; })}
        </select>
        <span className="small">{count}/{EXPRESSIONS.length} 表情</span>
        <label className="btn">まとめて追加<input type="file" accept="image/*" multiple onChange={(e) => { bulk(e.target.files); e.target.value = ''; }} data-testid="img-bulk" /></label>
        {count > 0 && <button className="btn" onClick={() => confirm(`${c.name}の画像をすべて削除しますか？`) && guard(deleteUserImagesWithPrefix(`char:${id}:`), '削除しました')}>すべて削除</button>}
      </div>
      <p className="dim small">表情ごとに1枚。会話では、その時の感情（幸福・ときめき・疲れ・嫉妬・寂しさなど）に合う表情が自動で選ばれ、無い表情は近い表情で代用します。</p>
      <div className="img-grid">
        {EXPRESSIONS.map((e) => {
          const url = userImageUrl(charKey(id, e.id));
          return (
            <div key={e.id} className={`img-slot ${url ? 'filled' : ''} ${sel === e.id ? 'sel' : ''}`} data-testid={`slot-${e.id}`}>
              {url ? (
                <button className="portrait real" onClick={() => setSel(e.id)} aria-label={`${e.label}を選ぶ`}>
                  <img src={url} alt={e.label} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                </button>
              ) : (
                <div className="slot-empty">{e.hint}<input type="file" accept="image/*" onChange={(ev) => { upload(e.id, ev.target.files?.[0]); ev.target.value = ''; }} aria-label={`${e.label}の画像を読み込む`} /></div>
              )}
              <div className="slot-label">{e.label}</div>
            </div>
          );
        })}
      </div>
      {sel && has(sel) && <SlotTools id={id} expr={sel} setSel={setSel} guard={guard} slave={c.statusOrnament?.material ?? null} />}
    </div>
  );
}

function SlotTools({ id, expr, setSel, guard, slave }: { id: string; expr: ExprId; setSel: (e: ExprId | null) => void; guard: Guard; slave: string | null }) {
  const key = charKey(id, expr);
  const m = userImageMeta(key)!;
  const [fit, setFit] = useState<CollarFit>(m.collar ?? DEFAULT_COLLAR);
  useEffect(() => setFit(userImageMeta(key)?.collar ?? DEFAULT_COLLAR), [key]);
  const slider = (k: keyof CollarFit, label: string, min: number, max: number, step: number) => (
    <><span>{label}</span><input type="range" min={min} max={max} step={step} value={fit[k]} onChange={(e) => setFit({ ...fit, [k]: Number(e.target.value) })} /></>
  );
  return (
    <div className="panel-sub">
      <h4>{EXPR_LABEL[expr]}の画像（{m.w}×{m.h}）</h4>
      <div className="img-tools">
        <label className="btn">差し替え<input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) guard(putUserImage(key, f)); e.target.value = ''; }} /></label>
        <select value={expr} onChange={(e) => { const to = e.target.value as ExprId; guard(moveUserImage(key, charKey(id, to)), `${EXPR_LABEL[to]}へ移しました`).then(() => setSel(to)); }} aria-label="表情を変更">
          {EXPRESSIONS.map((e) => <option key={e.id} value={e.id}>表情を変更: {e.label}</option>)}
        </select>
        <button className="btn" onClick={() => guard(deleteUserImage(key), '削除しました').then(() => setSel(null))}>削除</button>
        <button className="btn" data-testid="img-clear-bg" onClick={() => guard(removeFlatBackground(key).then((r) => { if (r < 0.03) throw new Error('白・明るい単色の背景が見つかりませんでした（暗い背景や、部屋などが描かれた背景は消せません）'); }), '背景を透明にしました（戻すには画像を読み込み直してください）')}>白い背景を消す</button>
      </div>
      <FaceEditor key={key} imgKey={key} guard={guard} />
      {slave && (
        <div className="collar-edit">
          <div className="portrait real">
            <div className="art-box" style={{ ['--r' as string]: m.w / m.h }}>
              <img src={userImageUrl(key)!} alt="" />
              <CollarOverlay material={slave} fit={fit} />
            </div>
          </div>
          <div className="sliders">
            <b style={{ gridColumn: '1 / 3' }}>首輪の位置（{slave}）</b>
            <small className="dim" style={{ gridColumn: '1 / 3' }}>位置を保存した画像にだけ、ゲームが首輪を描き足します（解放すると消えます）。首輪が描かれた画像はそのままで構いません。</small>
            <label style={{ gridColumn: '1 / 3' }}><input type="checkbox" data-testid="collar-baked" checked={fit.w <= 0}
              onChange={(e) => setFit(e.target.checked ? { ...fit, w: 0 } : { ...DEFAULT_COLLAR })} /> 首輪が画像に描かれている（ゲームでは重ねない）</label>
            {fit.w > 0 && <>
              {slider('x', '横', 0, 1, 0.005)}
              {slider('y', '縦', 0, 1, 0.005)}
              {slider('w', '幅', 0.04, 0.5, 0.005)}
              {slider('rot', '傾き', -40, 40, 1)}
            </>}
            <span />
            <div className="img-tools">
              <button className="btn" onClick={() => guard(setCollarFit(key, fit), '首輪の位置を保存しました')}>この画像に保存</button>
              <button className="btn" onClick={() => guard(Promise.all(EXPRESSIONS.map((e) => userImageMeta(charKey(id, e.id)) && setCollarFit(charKey(id, e.id), fit))), '全表情に同じ位置を保存しました')}>全表情に適用</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function BgImages({ guard }: { guard: Guard }) {
  useUserImages();
  return (
    <div>
      <p className="dim small">会話の背景になります。夜の画像が無い施設は、昼の画像を暗くして使います。</p>
      <div className="bg-grid">
        {FACILITIES.filter((f) => f.id !== 'pond').map((f) => (
          <div key={f.id} className="bg-slot" data-testid={`bg-${f.id}`}>
            <b>{f.name}</b>
            <div className="thumbs">
              {(['day', 'night'] as const).map((b) => {
                const url = userImageUrl(bgKey(f.id, b));
                return (
                  <label key={b} className={url ? 'has' : ''} style={url ? { backgroundImage: `url("${url}")` } : undefined}>
                    {b === 'day' ? '昼' : '夜'}{url ? '' : '（未設定）'}
                    <input type="file" accept="image/*" onChange={(e) => { const file = e.target.files?.[0]; if (file) guard(putUserImage(bgKey(f.id, b), file), `${f.name}の${b === 'day' ? '昼' : '夜'}の背景を保存しました`); e.target.value = ''; }} aria-label={`${f.name}の${b === 'day' ? '昼' : '夜'}の背景`} />
                  </label>
                );
              })}
            </div>
            {(['day', 'night'] as const).some((b) => userImageUrl(bgKey(f.id, b))) && (
              <div className="del">{(['day', 'night'] as const).map((b) => userImageUrl(bgKey(f.id, b)) && <button key={b} className="link" onClick={() => guard(deleteUserImage(bgKey(f.id, b)), '削除しました')}>{b === 'day' ? '昼' : '夜'}を削除</button>)}</div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** 顔の位置合わせ：一覧の顔写真と地図上の人物の顔に使う範囲を、丸い枠で指定する */
function FaceEditor({ imgKey, guard }: { imgKey: string; guard: Guard }) {
  const m = userImageMeta(imgKey)!;
  const [f, setF] = useState<FaceFit>(m.face ?? defaultFace(m.w, m.h));
  const url = userImageUrl(imgKey)!;
  const slider = (k: keyof FaceFit, label: string, min: number, max: number) => (
    <><span>{label}</span><input type="range" min={min} max={max} step={0.005} value={f[k]} data-testid={`face-${k}`} onChange={(e) => setF({ ...f, [k]: Number(e.target.value) })} /></>
  );
  const P = 56, k = P / (f.s * m.w);
  return (
    <div className="face-edit">
      <div className="fe-img">
        <img src={url} alt="" />
        <div className="fe-ring" style={{ left: `${(f.x - f.s / 2) * 100}%`, top: `calc(${f.y * 100}% - ${(f.s / 2) * 100 * (m.w / m.h)}%)`, width: `${f.s * 100}%`, aspectRatio: '1' }} />
      </div>
      <div className="sliders collar-edit-sliders">
        <b style={{ gridColumn: '1 / 3' }}>顔の位置（一覧の顔写真・地図の人物に使います）</b>
        {slider('x', '横', 0, 1)}
        {slider('y', '縦', 0, 1)}
        {slider('s', '大きさ', 0.08, 0.8)}
        <span>見え方</span>
        <div className="fe-prev" style={{ backgroundImage: `url("${url}")`, backgroundSize: `${m.w * k}px auto`, backgroundPosition: `${P / 2 - f.x * m.w * k}px ${P / 2 - f.y * m.h * k}px` }} />
        <span />
        <div className="img-tools"><button className="btn" data-testid="face-save" onClick={() => guard(setFaceFit(imgKey, f), '顔の位置を保存しました')}>顔の位置を保存</button></div>
      </div>
    </div>
  );
}
