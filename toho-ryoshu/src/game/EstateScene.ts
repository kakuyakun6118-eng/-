// 邸宅マップの描画と操作（Phaser 3）。状態は持たず、store.state を描画するだけ。
import Phaser from 'phaser';
import { input, store } from '../core/store';
import type { GameState } from '../core/types';
import { uiBus } from '../core/uiBus';
import { FACILITIES, TILE, type FurnitureKind } from '../data/estate';
import { estateGrid, T } from '../systems/estate/grid';
import { fastTravel, followPath, movePlayer, nearestCharacter, playerTile, setPlayerDestination } from '../systems/player/movement';
import { advance } from '../systems/sim';
import { ambientLight, season, type Season } from '../systems/time/clock';
import { DIRS, FRAME_H, FRAME_W, makeSheet, paletteOf, paletteOfPlayer, type MapHead } from './placeholderArt';
import { resolveFace } from '../systems/assets/resolve';
import { userImageVersion } from '../systems/assets/userImages';
import type { Character } from '../core/types';

const SEASON_GRASS: Record<Season, [string, string]> = {
  春: ['#4f7a3a', '#5d8a45'], 夏: ['#3f6e2e', '#4a7d36'], 秋: ['#7a6a32', '#8a7438'], 冬: ['#7f8a86', '#96a09b'],
};

// タイルセットの並び（インデックス）
const TS = { grass: 0, stone: 1, wood: 2, marble: 3, wall: 4, wallTop: 5, door: 6, doorOpen: 7, water: 8, gate: 9, tatami: 10 };

export class EstateScene extends Phaser.Scene {
  private grid = estateGrid();
  private layer!: Phaser.Tilemaps.TilemapLayer;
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
    this.buildTileset(season(s.clock.day));
    const map = this.make.tilemap({ data: this.tileData(), tileWidth: TILE, tileHeight: TILE });
    const ts = map.addTilesetImage('tiles', 'tiles', TILE, TILE, 0, 0)!;
    this.layer = map.createLayer(0, ts, 0, 0)!;
    this.layer.setDepth(0);
    this.drawFurniture();
    this.drawLabels();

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

  // ── タイルセット（仮素材を自動描画） ──
  private buildTileset(se: Season) {
    this.currentSeason = se;
    const cv = document.createElement('canvas');
    cv.width = TILE * 11; cv.height = TILE;
    const g = cv.getContext('2d')!;
    const tile = (i: number, draw: (x: number) => void) => draw(i * TILE);
    const [g1, g2] = SEASON_GRASS[se];
    tile(TS.grass, (x) => { g.fillStyle = g1; g.fillRect(x, 0, TILE, TILE); g.fillStyle = g2; for (let k = 0; k < 6; k++) g.fillRect(x + ((k * 13) % 28) + 2, ((k * 7) % 26) + 3, 2, 3); });
    tile(TS.stone, (x) => { g.fillStyle = '#8d8679'; g.fillRect(x, 0, TILE, TILE); g.strokeStyle = '#6f695e'; g.strokeRect(x + 0.5, 0.5, 15, 15); g.strokeRect(x + 16.5, 16.5, 15, 15); g.strokeRect(x + 16.5, 0.5, 15, 15); g.strokeRect(x + 0.5, 16.5, 15, 15); });
    tile(TS.wood, (x) => { g.fillStyle = '#7a4a2a'; g.fillRect(x, 0, TILE, TILE); g.fillStyle = '#6a3e22'; for (let k = 0; k < 4; k++) g.fillRect(x, k * 8 + 7, TILE, 1); });
    tile(TS.marble, (x) => { g.fillStyle = '#e8e2d6'; g.fillRect(x, 0, TILE, TILE); g.strokeStyle = '#c9a227'; g.globalAlpha = 0.35; g.strokeRect(x + 0.5, 0.5, TILE - 1, TILE - 1); g.globalAlpha = 1; g.strokeStyle = '#cfc6b5'; g.beginPath(); g.moveTo(x + 4, 8); g.lineTo(x + 20, 22); g.stroke(); });
    tile(TS.wall, (x) => { g.fillStyle = '#5c1418'; g.fillRect(x, 0, TILE, TILE); g.fillStyle = '#3a0c10'; g.fillRect(x, 24, TILE, 8); g.fillStyle = '#c9a227'; g.fillRect(x, 22, TILE, 2); g.fillRect(x, 2, TILE, 1); });
    tile(TS.wallTop, (x) => { g.fillStyle = '#2a0a0c'; g.fillRect(x, 0, TILE, TILE); });
    tile(TS.door, (x) => { g.fillStyle = '#7a1c1c'; g.fillRect(x, 0, TILE, TILE); g.fillStyle = '#c9a227'; g.fillRect(x + 15, 2, 2, 28); g.beginPath(); g.arc(x + 11, 17, 2, 0, 7); g.arc(x + 21, 17, 2, 0, 7); g.fill(); });
    tile(TS.doorOpen, (x) => { g.fillStyle = '#3a2a1a'; g.fillRect(x, 0, TILE, TILE); g.fillStyle = '#7a1c1c'; g.fillRect(x, 0, 5, TILE); g.fillRect(x + 27, 0, 5, TILE); });
    tile(TS.water, (x) => { g.fillStyle = '#2f6f86'; g.fillRect(x, 0, TILE, TILE); g.fillStyle = '#5aa0b6'; g.fillRect(x + 4, 10, 10, 2); g.fillRect(x + 18, 22, 9, 2); });
    tile(TS.gate, (x) => { g.fillStyle = '#8b1a1a'; g.fillRect(x, 0, TILE, TILE); g.fillStyle = '#c9a227'; g.fillRect(x, 0, TILE, 4); });
    tile(TS.tatami, (x) => { g.fillStyle = '#b9b27a'; g.fillRect(x, 0, TILE, TILE); });
    if (this.textures.exists('tiles')) this.textures.remove('tiles');
    this.textures.addCanvas('tiles', cv);
  }

  private tileData(): number[][] {
    const { w, h, tiles } = this.grid;
    const floorIdx: Record<string, number> = { grass: TS.grass, stone: TS.stone, wood: TS.wood, marble: TS.marble, tatami: TS.tatami };
    const rows: number[][] = [];
    for (let y = 0; y < h; y++) {
      const row: number[] = [];
      for (let x = 0; x < w; x++) {
        const t = tiles[y * w + x];
        switch (t) {
          case T.Grass: row.push(TS.grass); break;
          case T.Stone: row.push(TS.stone); break;
          case T.Wood: row.push(TS.wood); break;
          case T.Marble: row.push(TS.marble); break;
          case T.Tatami: row.push(TS.tatami); break;
          case T.Wall: row.push(y + 1 < h && tiles[(y + 1) * w + x] === T.Wall ? TS.wallTop : TS.wall); break;
          case T.Door: row.push(TS.door); break;
          case T.Water: row.push(TS.water); break;
          case T.Gate: row.push(TS.gate); break;
          default: row.push(floorIdx[this.grid.facilityAt(x, y)?.floor ?? 'grass'] ?? TS.grass); // 家具の下の床
        }
      }
      rows.push(row);
    }
    return rows;
  }

  private drawFurniture() {
    const g = this.add.graphics().setDepth(1);
    const style: Record<FurnitureKind, [number, number]> = {
      bed: [0x8b1a1a, 0xc9a227], table: [0x5a3a22, 0xc9a227], shelf: [0x4a2e1a, 0x9a7a4a], bath: [0x6fa8b8, 0xe8e2d6], stage: [0x8b1a1a, 0xc9a227],
      carpet: [0x7a1c2c, 0xc9a227], stove: [0x3a3a3a, 0xd26a2a], chest: [0x6a4a22, 0xc9a227], flowerbed: [0x4a6a2a, 0xe87a9a], fountain: [0xb8c4c8, 0x5aa0b6],
      stall: [0x6a4a2a, 0x3a2a1a], desk: [0x5a3a22, 0xc9a227], wardrobe: [0x5a2a1a, 0xc9a227], instrument: [0x7a5a2a, 0xc9a227],
    };
    for (const f of FACILITIES)
      for (const fu of f.furniture ?? []) {
        const [fill, accent] = style[fu.kind];
        const x = fu.x * TILE, y = fu.y * TILE, w = fu.w * TILE, h = fu.h * TILE;
        g.fillStyle(fill, fu.kind === 'carpet' ? 0.8 : 1).fillRoundedRect(x + 2, y + 2, w - 4, h - 4, 4);
        g.lineStyle(2, accent, 1).strokeRoundedRect(x + 3, y + 3, w - 6, h - 6, 4);
        if (fu.kind === 'bed') g.fillStyle(0xf3e6c4, 1).fillRect(x + 6, y + 6, w - 12, 10);
        if (fu.kind === 'flowerbed') for (let k = 0; k < fu.w * fu.h * 3; k++) g.fillStyle(accent, 1).fillCircle(x + 6 + ((k * 11) % (w - 12)), y + 6 + ((k * 7) % (h - 12)), 2);
        if (fu.kind === 'fountain') g.fillStyle(accent, 1).fillCircle(x + w / 2, y + h / 2, w / 4);
      }
  }

  private drawLabels() {
    for (const f of FACILITIES) {
      if (f.id === 'pond') continue;
      const cx = (f.rect.x + f.rect.w / 2) * TILE, cy = (f.rect.y + (f.outdoor ? 0.5 : 1.2)) * TILE;
      this.add.text(cx, cy, f.name, { fontFamily: 'serif', fontSize: '13px', color: '#f3e6c4', backgroundColor: 'rgba(20,8,10,0.55)', padding: { x: 4, y: 1 } }).setOrigin(0.5, 0).setDepth(2).setAlpha(0.85);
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
    if (se !== this.currentSeason) { this.buildTileset(se); this.layer.tileset[0].setImage(this.textures.get('tiles')); }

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
    for (const k of near) if (!this.openDoors.has(k)) this.layer.putTileAt(TS.doorOpen, k % this.grid.w, Math.floor(k / this.grid.w));
    for (const k of this.openDoors) if (!near.has(k)) this.layer.putTileAt(TS.door, k % this.grid.w, Math.floor(k / this.grid.w));
    this.openDoors = near;
  }

  /** ピンチ操作（React 側の DOM から呼ぶ） */
  pinchStart(dist: number) { this.pinch = { dist, zoom: this.cameras.main.zoom }; }
  pinchMove(dist: number) { if (this.pinch) this.setZoom(this.pinch.zoom * (dist / this.pinch.dist)); }
  pinchEnd() { this.pinch = null; }
  zoomBy(f: number) { this.setZoom(this.cameras.main.zoom * f); }
}
