// 邸宅マップの描画と操作（Phaser 3）。状態は持たず、store.state を描画するだけ。
import Phaser from 'phaser';
import { input, store } from '../core/store';
import type { GameState } from '../core/types';
import { uiBus } from '../core/uiBus';
import { TILE } from '../data/estate';
import { bakeEstate, doorTexture, glowTexture } from './estateArt';
import { estateGrid, T } from '../systems/estate/grid';
import { fastTravel, followPath, movePlayer, nearestCharacter, playerTile, setPlayerDestination } from '../systems/player/movement';
import { advance } from '../systems/sim';
import { ambientLight, season, type Season } from '../systems/time/clock';
import { DIRS, FRAME_H, FRAME_W, makeSheet, paletteOf, paletteOfPlayer, type MapHead } from './placeholderArt';
import { resolveFace } from '../systems/assets/resolve';
import { userImageVersion } from '../systems/assets/userImages';
import type { Character } from '../core/types';

export class EstateScene extends Phaser.Scene {
  private grid = estateGrid();
  private mapImage: Phaser.GameObjects.Image | null = null;
  private doorSprites = new Map<number, { img: Phaser.GameObjects.Image; kind: 'h' | 'v'; glow: Phaser.GameObjects.Image }>();
  private player!: Phaser.GameObjects.Sprite;
  private npcs = new Map<string, { sprite: Phaser.GameObjects.Sprite; label: Phaser.GameObjects.Text }>();
  private light!: Phaser.GameObjects.Rectangle;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private lastEmit = 0;
  private dirty = false;
  private currentSeason: Season | null = null;
  private pendingTalk: string | null = null;
  private lastFacility: string | null | undefined = undefined;
  private pinch: { dist: number; zoom: number } | null = null;
  private downAt: { x: number; y: number; t: number } | null = null;
  private openDoors = new Set<number>();

  constructor() { super('estate'); }

  create() {
    const s = store.state!;
    this.bakeMap(season(s.clock.day));
    this.mapImage = this.add.image(0, 0, 'estate_map').setOrigin(0).setDepth(0);
    this.placeDoors();

    // 人物スプライト
    for (const id of s.order) {
      const c = s.characters[id];
      const { key, head } = this.npcLook(c);
      this.ensureSheet(key, () => makeSheet(paletteOf(c), false, head));
      const sprite = this.add.sprite(0, 0, key, 0).setOrigin(0.5, 1);
      sprite.setInteractive({ useHandCursor: true });
      sprite.on('pointerup', () => this.onNpcTap(id));
      const label = this.add.text(0, 0, c.name, { fontFamily: 'serif', fontSize: '11px', color: '#f3e6c4', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5, 1);
      this.npcs.set(id, { sprite, label });
    }
    this.ensureSheet('player', () => makeSheet(paletteOfPlayer(s.player), true, { initial: [...s.player.crest.symbol][0] ?? '主', color: s.player.crest.color }));
    this.player = this.add.sprite(s.player.pos.x, s.player.pos.y, 'player', 0).setOrigin(0.5, 1);
    for (const key of [...this.npcs.values()].map((n) => n.sprite.texture.key).concat('player')) this.makeAnims(key);

    // 照明（時間帯）
    this.light = this.add.rectangle(0, 0, 10, 10, 0x000000, 0).setOrigin(0).setScrollFactor(0).setDepth(10000);
    this.light.setBlendMode(Phaser.BlendModes.MULTIPLY);

    const cam = this.cameras.main;
    cam.setBounds(0, 0, this.grid.w * TILE, this.grid.h * TILE);
    cam.startFollow(this.player, true, 0.15, 0.15);
    cam.setZoom(1.2);
    cam.setRoundPixels(true);
    this.scale.on('resize', () => this.layoutLight());
    this.layoutLight();

    // 入力（地面タップ移動・ピンチ・ホイール・キーボード）
    this.input.addPointer(2);
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => { this.downAt = { x: p.x, y: p.y, t: p.downTime }; });
    this.input.on('pointerup', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      const d = this.downAt;
      this.downAt = null;
      if (!d || this.pinch || over.length) return;
      if (Math.hypot(p.x - d.x, p.y - d.y) > 12 || p.upTime - d.t > 400) return;
      this.onGroundTap(p.worldX, p.worldY);
    });
    this.input.on('wheel', (_p: unknown, _o: unknown, _dx: number, dy: number) => this.setZoom(cam.zoom * (dy > 0 ? 0.9 : 1.1)));
    this.keys = this.input.keyboard!.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,SPACE,E') as Record<string, Phaser.Input.Keyboard.Key>;
    this.input.keyboard!.on('keydown-SPACE', () => { input.talkRequested = true; });
    this.input.keyboard!.on('keydown-E', () => { input.inspectRequested = true; });
    // テスト・デバッグ用の参照
    (window as unknown as { __scene: EstateScene }).__scene = this;
  }

  // ── 地図上の人物の頭（読み込んだ顔写真／名前の一文字）──
  private faceImgs = new Map<string, HTMLImageElement>();
  private headSeen = -1;
  private headKeys = new Map<string, { key: string; head: MapHead }>();
  /** 人物ごとのスプライト名と頭。読み込み画像が変わったか、顔写真の読み込みが終わったら作り直す */
  private npcLook(c: Character) {
    if (this.headSeen !== userImageVersion()) { this.headSeen = userImageVersion(); this.headKeys.clear(); }
    const base = `npc_${c.id}_${c.statusOrnament?.material ?? 'free'}`;
    const cached = this.headKeys.get(c.id);
    if (cached && cached.key.startsWith(base)) return cached;
    let look = { key: base, head: { initial: [...c.name.replace(/\s/g, '')][0] } as MapHead };
    const f = resolveFace(c.id);
    if (f) {
      let img = this.faceImgs.get(f.src);
      if (!img) {
        img = new Image();
        img.onload = () => { this.headKeys.delete(c.id); };
        img.src = f.src;
        this.faceImgs.set(f.src, img);
      }
      if (img.complete && img.naturalWidth) {
        const nw = img.naturalWidth, nh = img.naturalHeight, sd = f.face.s * nw;
        const sig = [f.src, f.face.x, f.face.y, f.face.s].join('|');
        let h = 0; for (const ch of sig) h = (h * 31 + ch.charCodeAt(0)) | 0;
        look = { key: `${base}_f${(h >>> 0).toString(36)}`, head: { img, sx: f.face.x * nw - sd / 2, sy: f.face.y * nh - sd / 2, sd } };
      } else return look; // 読み込み待ち：一文字で表示し、次のフレームで再確認
    }
    this.headKeys.set(c.id, look);
    return look;
  }

  private ensureSheet(key: string, make: () => HTMLCanvasElement) {
    if (this.textures.exists(key)) return;
    this.textures.addSpriteSheet(key, make() as unknown as HTMLImageElement, { frameWidth: FRAME_W, frameHeight: FRAME_H });
  }

  private makeAnims(key: string) {
    DIRS.forEach((d, r) => {
      const k = `${key}_walk_${d}`;
      if (this.anims.exists(k)) return;
      this.anims.create({ key: k, frames: this.anims.generateFrameNumbers(key, { frames: [r * 3 + 1, r * 3, r * 3 + 2, r * 3] }), frameRate: 8, repeat: -1 });
    });
  }

  private setZoom(z: number) { this.cameras.main.setZoom(Phaser.Math.Clamp(z, 0.55, 2.2)); }

  private layoutLight() { this.light.setSize(this.scale.width, this.scale.height); }

  // ── 地図（estateArt で1枚の絵に焼き込む） ──
  private bakeMap(se: Season) {
    this.currentSeason = se;
    const cv = bakeEstate(this.grid, se);
    if (this.textures.exists('estate_map')) this.textures.remove('estate_map');
    this.textures.addCanvas('estate_map', cv);
    if (this.mapImage) this.mapImage.setTexture('estate_map');
  }

  private placeDoors() {
    const { w, tiles } = this.grid;
    for (const k of ['h', 'v'] as const) for (const open of [false, true]) {
      const key = `door_${k}_${open ? 'o' : 'c'}`;
      if (!this.textures.exists(key)) this.textures.addCanvas(key, doorTexture(k, open));
    }
    if (!this.textures.exists('glow')) this.textures.addCanvas('glow', glowTexture());
    for (let i = 0; i < tiles.length; i++) {
      if (tiles[i] !== T.Door) continue;
      const x = i % w, y = Math.floor(i / w);
      const wallAt = (xx: number, yy: number) => tiles[yy * w + xx] === T.Wall;
      const kind = wallAt(x - 1, y) || wallAt(x + 1, y) ? 'h' : 'v';
      const img = this.add.image(x * TILE, y * TILE, `door_${kind}_c`).setOrigin(0).setDepth(1);
      const glow = this.add.image(x * TILE + TILE / 2, y * TILE + TILE, 'glow').setDepth(2).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
      this.doorSprites.set(i, { img, kind, glow });
    }
  }

  // ── 入力 ──
  private onGroundTap(wx: number, wy: number) {
    const s = store.state;
    if (!s || store.uiPauseReasons.size) return;
    const tile = { x: Math.floor(wx / TILE), y: Math.floor(wy / TILE) };
    this.pendingTalk = null;
    if (!setPlayerDestination(s, this.grid, tile)) uiBus.emit({ type: 'toast', text: 'そこへは行けません' });
  }

  private onNpcTap(id: string) {
    const s = store.state;
    if (!s || store.uiPauseReasons.size) return;
    const t = s.characters[id].position.tile;
    const pt = playerTile(s);
    if (Math.abs(t.x - pt.x) + Math.abs(t.y - pt.y) <= 1) { uiBus.emit({ type: 'talk', charId: id }); return; }
    // 隣のタイルまで歩いてから話しかける
    const around = [[0, 1], [1, 0], [-1, 0], [0, -1]].map(([dx, dy]) => ({ x: t.x + dx, y: t.y + dy })).filter((p) => this.grid.walkable(p.x, p.y));
    for (const a of around) if (setPlayerDestination(s, this.grid, a)) { this.pendingTalk = id; return; }
  }

  update(_t: number, deltaMs: number) {
    const s = store.state;
    if (!s) return;
    const dt = Math.min(deltaMs / 1000, 0.1);
    const uiOpen = store.uiPauseReasons.size > 0;

    // ピンチによる拡大・縮小（2本指）
    const p1 = this.input.pointer1, p2 = this.input.pointer2;
    if (p1?.isDown && p2?.isDown) {
      const d = Phaser.Math.Distance.Between(p1.x, p1.y, p2.x, p2.y);
      if (!this.pinch) this.pinchStart(d); else this.pinchMove(d);
    } else if (this.pinch && !p1?.isDown && !p2?.isDown) this.pinchEnd();

    // 時間とNPC
    if (advance(s, dt, store.paused)) this.dirty = true;

    // 主人公の操作
    if (!uiOpen) this.updatePlayer(s, dt);

    // 高速移動
    if (input.fastTravelTo) {
      fastTravel(s, this.grid, input.fastTravelTo);
      input.fastTravelTo = null;
      this.cameras.main.centerOn(s.player.pos.x, s.player.pos.y);
      this.dirty = true;
    }

    this.renderCharacters(s);
    this.updateDoors(s);
    const [color, alpha] = ambientLight(s.clock.minute);
    this.light.setFillStyle(color, alpha);
    const se = season(s.clock.day);
    if (se !== this.currentSeason) this.bakeMap(se);
    const night = alpha > 0.25;
    for (const d of this.doorSprites.values()) d.glow.setAlpha(night ? 0.55 : 0);

    // 現在いる施設の通知
    const pt = playerTile(s);
    const fac = this.grid.facilityAt(pt.x, pt.y)?.id ?? null;
    if (fac !== this.lastFacility) { this.lastFacility = fac; uiBus.emit({ type: 'facility', facilityId: fac }); }

    // React への通知は間引く
    const now = performance.now();
    if (this.dirty && now - this.lastEmit > 250) { this.lastEmit = now; this.dirty = false; store.emit(); }
  }

  private updatePlayer(s: GameState, dt: number) {
    let dx = input.joyX, dy = input.joyY;
    const k = this.keys;
    if (k.LEFT.isDown || k.A.isDown) dx = -1;
    if (k.RIGHT.isDown || k.D.isDown) dx = 1;
    if (k.UP.isDown || k.W.isDown) dy = -1;
    if (k.DOWN.isDown || k.S.isDown) dy = 1;
    // 立ち止まっている NPC は通り抜けられない
    const occupied = new Set(s.order.filter((id) => !s.characters[id].position.path.length && s.characters[id].position.activity !== '随行').map((id) => { const t = s.characters[id].position.tile; return `${t.x},${t.y}`; }));
    let moving = false;
    if (Math.hypot(dx, dy) > 0.15) {
      s.player.path = [];
      this.pendingTalk = null;
      moving = movePlayer(s, this.grid, dx, dy, dt, occupied);
    } else if (s.player.path.length) {
      moving = true;
      followPath(s, this.grid, dt);
      if (!s.player.path.length && this.pendingTalk) {
        const id = this.pendingTalk;
        this.pendingTalk = null;
        uiBus.emit({ type: 'talk', charId: id });
      }
    }
    // 正門（街への外出は Phase 4）
    const pt = playerTile(s);
    if (this.grid.tiles[pt.y * this.grid.w + pt.x] === T.Gate) {
      s.player.pos.y -= TILE;
      s.player.path = [];
      uiBus.emit({ type: 'toast', text: '街への外出は Phase 4 で実装予定です' });
    }
    if (input.talkRequested) {
      input.talkRequested = false;
      const id = nearestCharacter(s);
      if (id) uiBus.emit({ type: 'talk', charId: id });
      else uiBus.emit({ type: 'toast', text: '近くに話しかけられる人がいません' });
    }
    if (input.inspectRequested) {
      input.inspectRequested = false;
      const f = this.grid.facilityAt(pt.x, pt.y);
      uiBus.emit({ type: 'inspect', text: f ? `${f.name}（豪華さ ${s.estate.luxury[f.id] ?? f.luxury}）` : '庭の小道' });
    }
    this.player.setPosition(s.player.pos.x, s.player.pos.y).setDepth(s.player.pos.y);
    const key = `player_walk_${s.player.dir}`;
    if (moving) this.player.anims.play(key, true);
    else { this.player.anims.stop(); this.player.setFrame(DIRS.indexOf(s.player.dir) * 3); }
  }

  private renderCharacters(s: GameState) {
    const cam = this.cameras.main;
    const view = cam.worldView;
    const showNames = cam.zoom >= 0.9;
    const pp = s.player.pos;
    for (const id of s.order) {
      const c = s.characters[id];
      const n = this.npcs.get(id)!;
      const p = c.position;
      let x = p.tile.x * TILE + TILE / 2, y = p.tile.y * TILE + TILE - 4;
      if (p.path.length) {
        const nx = p.path[0].x * TILE + TILE / 2, ny = p.path[0].y * TILE + TILE - 4;
        x += (nx - x) * p.progress; y += (ny - y) * p.progress;
      }
      // 画面外は描画処理を省く
      const visible = x > view.x - 64 && x < view.right + 64 && y > view.y - 64 && y < view.bottom + 96;
      n.sprite.setVisible(visible);
      n.label.setVisible(visible && showNames && Math.hypot(x - pp.x, y - pp.y) < TILE * 6);
      if (!visible) continue;
      // 首輪の有無（解放）や顔写真が変わったらスプライトを作り直す
      const { key, head } = this.npcLook(c);
      if (n.sprite.texture.key !== key) { this.ensureSheet(key, () => makeSheet(paletteOf(c), false, head)); this.makeAnims(key); n.sprite.setTexture(key, 0); }
      n.sprite.setPosition(x, y).setDepth(y);
      n.label.setPosition(x, y - FRAME_H - 2).setDepth(y + 1);
      if (p.path.length && !store.paused) n.sprite.anims.play(`${key}_walk_${p.dir}`, true);
      else { n.sprite.anims.stop(); n.sprite.setFrame(DIRS.indexOf(p.dir) * 3); }
    }
  }

  /** 人が近くにいる扉を開く */
  private updateDoors(s: GameState) {
    const near = new Set<number>();
    const mark = (tx: number, ty: number) => {
      for (const [dx, dy] of [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const k = (ty + dy) * this.grid.w + tx + dx;
        if (this.grid.tiles[k] === T.Door) near.add(k);
      }
    };
    const pt = playerTile(s);
    mark(pt.x, pt.y);
    for (const id of s.order) mark(s.characters[id].position.tile.x, s.characters[id].position.tile.y);
    const set = (k: number, open: boolean) => { const d = this.doorSprites.get(k); if (d) d.img.setTexture(`door_${d.kind}_${open ? 'o' : 'c'}`); };
    for (const k of near) if (!this.openDoors.has(k)) set(k, true);
    for (const k of this.openDoors) if (!near.has(k)) set(k, false);
    this.openDoors = near;
  }

  /** ピンチ操作（React 側の DOM から呼ぶ） */
  pinchStart(dist: number) { this.pinch = { dist, zoom: this.cameras.main.zoom }; }
  pinchMove(dist: number) { if (this.pinch) this.setZoom(this.pinch.zoom * (dist / this.pinch.dist)); }
  pinchEnd() { this.pinch = null; }
  zoomBy(f: number) { this.setZoom(this.cameras.main.zoom * f); }
}
