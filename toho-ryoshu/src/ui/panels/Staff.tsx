import { useState } from 'react';
import { store, useGame } from '../../core/store';
import { FACILITIES } from '../../data/estate';
import { JOB_IDS } from '../../data/jobs';
import { wageOf } from '../../systems/finance/finance';
import { emancipate, MAX_JOBS, setAssignedFacility, setJobs } from '../../systems/staff/staff';
import { Panel } from '../Panel';
import { Portrait } from '../Portrait';

export function StaffPanel({ onClose, initial }: { onClose: () => void; initial?: string }) {
  const s = useGame()!;
  const [sel, setSel] = useState<string>(initial ?? s.order[0]);
  const [err, setErr] = useState('');
  const [confirm, setConfirm] = useState(false);
  const c = s.characters[sel];
  const run = (fn: () => void) => {
    try { fn(); setErr(''); store.emit(); } catch (e) { setErr((e as Error).message); }
  };
  const toggleJob = (j: string) => run(() => setJobs(s, sel, c.jobs.includes(j) ? c.jobs.filter((x) => x !== j) : [...c.jobs, j]));
  return (
    <Panel title="使用人管理" onClose={onClose} wide>
      <div className="staff">
        <ul className="staff-list">
          {s.order.map((id) => {
            const x = s.characters[id];
            return (
              <li key={id}>
                <button className={sel === id ? 'on' : ''} onClick={() => { setSel(id); setConfirm(false); setErr(''); }} data-testid={`staff-${id}`}>
                  <b>{x.name}</b><small>{x.jobs.join('・')}{x.statusOrnament ? '・首輪' : ''}</small>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="staff-edit">
          <div className="staff-head">
            <Portrait c={c} className="thumb" expr="normal" />
            <div>
              <h3>{c.name}</h3>
              <p>{c.legalStatus}{c.statusOrnament ? `（${c.statusOrnament.material}の首輪）` : ''}・日当 {wageOf(s, sel)}枚{c.legalStatus === '奴隷' ? '（手当）' : ''}</p>
            </div>
          </div>
          <h4>職務（兼任は{MAX_JOBS}つまで）</h4>
          <div className="chips">
            {JOB_IDS.map((j) => <button key={j} className={`chip ${c.jobs.includes(j) ? 'on' : ''}`} onClick={() => toggleJob(j)}>{j}</button>)}
          </div>
          <h4>担当施設</h4>
          <select value={c.assignedFacility ?? ''} onChange={(e) => run(() => setAssignedFacility(s, sel, e.target.value || null))}>
            <option value="">職務の既定の場所</option>
            {FACILITIES.filter((f) => !f.id.endsWith('corridor') && f.id !== 'pond').map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
          {c.legalStatus === '奴隷' && (
            <div className="free-box">
              <h4>身分の解放</h4>
              <p className="dim">解放すると首輪を外し、解放民となります。恋愛関係は自動では進まず、本人の意思で進みます。給与は手当から職務の給与に変わります。</p>
              {!confirm ? (
                <button className="btn jade" onClick={() => setConfirm(true)} data-testid="free-btn">{c.name}を解放する</button>
              ) : (
                <div className="row">
                  <button className="btn jade" onClick={() => run(() => { emancipate(s, sel); setConfirm(false); })} data-testid="free-confirm">本当に解放する</button>
                  <button className="btn" onClick={() => setConfirm(false)}>やめる</button>
                </div>
              )}
            </div>
          )}
          {err && <p className="error">{err}</p>}
        </div>
      </div>
    </Panel>
  );
}
