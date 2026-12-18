import * as THREE from 'three';
import { LANE_WIDTH } from './player.js';

const SPAWN_Z = -125;
const DESPAWN_Z = 14;

/**
 * Procedural retro Pepsi-style blue/silver/red soda can texture.
 */
function createCanTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  // Vibrant Pepsi blue body
  ctx.fillStyle = '#005cb9';
  ctx.fillRect(0, 0, 128, 128);

  // Metallic silver top/bottom rims
  ctx.fillStyle = '#dce5ef';
  ctx.fillRect(0, 0, 128, 12);
  ctx.fillRect(0, 116, 128, 12);

  // Red & white wave emblem in the middle
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(64, 64, 30, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(64, 64, 26, 0, Math.PI * 2);
  ctx.clip();

  ctx.fillStyle = '#e31b23';
  ctx.fillRect(36, 36, 56, 24);

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(36, 58);
  ctx.quadraticCurveTo(64, 50, 92, 60);
  ctx.lineTo(92, 70);
  ctx.quadraticCurveTo(64, 78, 36, 68);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#004899';
  ctx.fillRect(36, 68, 56, 28);
  ctx.restore();

  // Crisp vertical silver shine stripe
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(14, 12, 10, 104);

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  return tex;
}

/**
 * Procedural hazard stripe texture for barriers and overhead signs.
 */
function createHazardStripeTexture(colorA, colorB, labelText = '') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = colorA;
  ctx.fillRect(0, 0, 256, 64);

  ctx.fillStyle = colorB;
  for (let x = -64; x < 320; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 24, 64);
    ctx.lineTo(x + 56, 0);
    ctx.lineTo(x + 32, 0);
    ctx.closePath();
    ctx.fill();
  }

  if (labelText) {
    ctx.fillStyle = '#081226';
    ctx.fillRect(62, 12, 132, 40);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.strokeRect(62, 12, 132, 40);

    ctx.fillStyle = '#ffd400';
    ctx.font = 'bold 24px Impact, Arial Black, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelText, 128, 33);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  return tex;
}

/**
 * Manages object-pooled obstacles and collectible cans with Box3 collision.
 */
export class ObstacleManager {
  constructor(scene) {
    this.scene = scene;
    this.active = [];
    this.pools = {
      can: [],
      barrier: [],
      trash: [],
      overhead: [],
      car: [],
      giant_can: [],
    };

    this.spawnDistAccumulator = 0;
    this.nextSpawnDistance = 24;
    this.elapsed = 0;
    this.lastPatternIndex = -1;

    // Reusable Box3 instances to prevent per-frame allocations
    this._playerBox = new THREE.Box3();
    this._itemBox = new THREE.Box3();

    this._initSharedMaterials();
    this._populatePools();
  }

  _initSharedMaterials() {
    this.canSideMat = new THREE.MeshPhongMaterial({
      map: createCanTexture(),
      specular: 0xffffff,
      shininess: 85,
      flatShading: true,
    });
    this.silverMat = new THREE.MeshPhongMaterial({
      color: 0xdbe4ee,
      specular: 0xffffff,
      shininess: 90,
      flatShading: true,
    });
    this.redBarrierMat = new THREE.MeshLambertMaterial({
      map: createHazardStripeTexture('#e31b23', '#ffffff'),
    });
    this.overheadSignMat = new THREE.MeshLambertMaterial({
      map: createHazardStripeTexture('#ffd400', '#181c24', 'SLIDE ↓'),
    });
    this.darkMetalMat = new THREE.MeshLambertMaterial({
      color: 0x3b4452,
      flatShading: true,
    });
    this.trashBodyMat = new THREE.MeshPhongMaterial({
      color: 0x3c7a57,
      specular: 0x99ccaa,
      shininess: 40,
      flatShading: true,
    });
    this.carColors = [0xffc400, 0xd92626, 0x2288dd, 0xe8edf2];
    this.windowMat = new THREE.MeshPhongMaterial({
      color: 0x1d2b3f,
      specular: 0x99ccff,
      shininess: 90,
    });
    this.tireMat = new THREE.MeshLambertMaterial({ color: 0x1a1d22 });
  }

  _populatePools() {
    for (let i = 0; i < 45; i++) this.pools.can.push(this._createCanItem());
    for (let i = 0; i < 10; i++) this.pools.barrier.push(this._createBarrierItem());
    for (let i = 0; i < 10; i++) this.pools.trash.push(this._createTrashItem());
    for (let i = 0; i < 8; i++) this.pools.overhead.push(this._createOverheadItem());
    for (let i = 0; i < 8; i++) this.pools.car.push(this._createCarItem(i));
    for (let i = 0; i < 4; i++) this.pools.giant_can.push(this._createGiantCanItem());
  }

  _registerPooledItem(type, mesh, bounds) {
    mesh.visible = false;
    this.scene.add(mesh);
    return {
      type,
      mesh,
      bounds, // { halfW, minY, maxY, halfD }
      active: false,
      baseY: 0,
      phase: 0,
      extraSpeed: 0,
    };
  }

  _createCanItem() {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.68, 10),
      this.canSideMat
    );
    const topCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.24, 0.06, 10),
      this.silverMat
    );
    topCap.position.y = 0.37;
    const botCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.22, 0.06, 10),
      this.silverMat
    );
    botCap.position.y = -0.37;

    group.add(body, topCap, botCap);
    group.rotation.z = 0.2;
    return this._registerPooledItem('can', group, {
      halfW: 0.42,
      minY: -0.42,
      maxY: 0.42,
      halfD: 0.42,
    });
  }

  _createBarrierItem() {
    const group = new THREE.Group();
    const plank = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.48, 0.26), this.redBarrierMat);
    plank.position.y = 0.72;
    plank.castShadow = true;

    const legGeo = new THREE.BoxGeometry(0.18, 0.95, 0.36);
    const legL = new THREE.Mesh(legGeo, this.darkMetalMat);
    legL.position.set(-0.92, 0.47, 0);
    legL.castShadow = true;

    const legR = new THREE.Mesh(legGeo, this.darkMetalMat);
    legR.position.set(0.92, 0.47, 0);
    legR.castShadow = true;

    group.add(plank, legL, legR);
    return this._registerPooledItem('barrier', group, {
      halfW: 1.05,
      minY: 0,
      maxY: 0.94,
      halfD: 0.22,
    });
  }

  _createTrashItem() {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52, 0.44, 1.02, 8),
      this.trashBodyMat
    );
    body.position.y = 0.51;
    body.castShadow = true;

    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.56, 0.56, 0.14, 8),
      this.silverMat
    );
    rim.position.y = 1.02;
    rim.castShadow = true;

    const lid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.54, 0.16, 8),
      this.silverMat
    );
    lid.position.y = 1.15;

    group.add(body, rim, lid);
    return this._registerPooledItem('trash', group, {
      halfW: 0.52,
      minY: 0,
      maxY: 1.08,
      halfD: 0.52,
    });
  }

  _createOverheadItem() {
    const group = new THREE.Group();

    // Support pillars placed safely at the outer edges of the lane
    const pillarGeo = new THREE.BoxGeometry(0.24, 3.2, 0.26);
    const leftPillar = new THREE.Mesh(pillarGeo, this.darkMetalMat);
    leftPillar.position.set(-1.52, 1.6, 0);
    leftPillar.castShadow = true;

    const rightPillar = new THREE.Mesh(pillarGeo, this.darkMetalMat);
    rightPillar.position.set(1.52, 1.6, 0);
    rightPillar.castShadow = true;

    // Overhead hazard signboard: bottom at y = 1.18 so sliding (maxY = 0.88) clears cleanly!
    const board = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.25, 0.34), this.overheadSignMat);
    board.position.set(0, 1.82, 0);
    board.castShadow = true;

    const topBar = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.22, 0.3), this.darkMetalMat);
    topBar.position.set(0, 3.1, 0);

    group.add(leftPillar, rightPillar, board, topBar);
    return this._registerPooledItem('overhead', group, {
      halfW: 1.18,
      minY: 1.18,
      maxY: 3.1,
      halfD: 0.26,
    });
  }

  _createCarItem(index) {
    const group = new THREE.Group();
    const color = this.carColors[index % this.carColors.length];
    const bodyMat = new THREE.MeshPhongMaterial({
      color,
      specular: 0xffffff,
      shininess: 55,
      flatShading: true,
    });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.72, 4.1), bodyMat);
    chassis.position.y = 0.62;
    chassis.castShadow = true;
    chassis.receiveShadow = true;

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.66, 2.1), bodyMat);
    cabin.position.set(0, 1.28, -0.15);
    cabin.castShadow = true;

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 2.16), this.windowMat);
    windshield.position.set(0, 1.26, -0.15);

    const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfff3a8 });
    const lightL = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.1), headlightMat);
    lightL.position.set(-0.62, 0.68, 2.06);
    const lightR = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.1), headlightMat);
    lightR.position.set(0.62, 0.68, 2.06);

    const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 8);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelOffsets = [
      [-0.95, 0.34, 1.25],
      [0.95, 0.34, 1.25],
      [-0.95, 0.34, -1.25],
      [0.95, 0.34, -1.25],
    ];
    wheelOffsets.forEach(([wx, wy, wz]) => {
      const wheel = new THREE.Mesh(wheelGeo, this.tireMat);
      wheel.position.set(wx, wy, wz);
      group.add(wheel);
    });

    group.add(chassis, cabin, windshield, lightL, lightR);
    return this._registerPooledItem('car', group, {
      halfW: 0.92,
      minY: 0,
      maxY: 1.58,
      halfD: 1.98,
    });
  }

  _createGiantCanItem() {
    const group = new THREE.Group();
    const spinPivot = new THREE.Group();

    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(1.12, 1.12, 2.45, 14),
      this.canSideMat
    );
    body.rotation.z = Math.PI / 2;
    body.castShadow = true;

    const capL = new THREE.Mesh(
      new THREE.CylinderGeometry(1.06, 1.12, 0.14, 14),
      this.silverMat
    );
    capL.rotation.z = Math.PI / 2;
    capL.position.x = -1.28;

    const capR = new THREE.Mesh(
      new THREE.CylinderGeometry(1.12, 1.06, 0.14, 14),
      this.silverMat
    );
    capR.rotation.z = Math.PI / 2;
    capR.position.x = 1.28;

    spinPivot.add(body, capL, capR);
    spinPivot.position.y = 1.12;
    group.add(spinPivot);
    group.userData.spinPivot = spinPivot;

    return this._registerPooledItem('giant_can', group, {
      halfW: 1.15,
      minY: 0,
      maxY: 2.15,
      halfD: 1.02,
    });
  }

  _acquire(type) {
    const pool = this.pools[type];
    for (let i = 0; i < pool.length; i++) {
      if (!pool[i].active) {
        const item = pool[i];
        item.active = true;
        item.mesh.visible = true;
        this.active.push(item);
        return item;
      }
    }
    return null;
  }

  _releaseAt(index) {
    const item = this.active[index];
    item.active = false;
    item.mesh.visible = false;
    const last = this.active.length - 1;
    if (index !== last) {
      this.active[index] = this.active[last];
    }
    this.active.pop();
  }

  reset() {
    while (this.active.length > 0) {
      this._releaseAt(this.active.length - 1);
    }
    this.spawnDistAccumulator = 0;
    this.nextSpawnDistance = 20;
    this.lastPatternIndex = -1;
  }

  _spawnItem(type, lane, z, y = 0, extraSpeed = 0) {
    const item = this._acquire(type);
    if (!item) return null;

    item.baseY = y;
    item.phase = Math.random() * Math.PI * 2;
    item.extraSpeed = extraSpeed;
    item.mesh.position.set(lane * LANE_WIDTH, y, z);
    return item;
  }

  _spawnCanLine(lane, startZ, count, spacing = 2.6, y = 0.85) {
    for (let i = 0; i < count; i++) {
      this._spawnItem('can', lane, startZ - i * spacing, y);
    }
  }

  _spawnCanArc(lane, centerZ) {
    const offsets = [
      [-3.4, 0.9],
      [-1.7, 1.95],
      [0, 2.55],
      [1.7, 1.95],
      [3.4, 0.9],
    ];
    for (let i = 0; i < offsets.length; i++) {
      this._spawnItem('can', lane, centerZ + offsets[i][0], offsets[i][1]);
    }
  }

  _spawnWave(speed) {
    const lanes = [-1, 0, 1];
    const shuffleLanes = [...lanes].sort(() => Math.random() - 0.5);

    // Pick a varied pattern that wasn't just used
    let pattern = Math.floor(Math.random() * 6);
    if (pattern === this.lastPatternIndex) {
      pattern = (pattern + 1) % 6;
    }
    this.lastPatternIndex = pattern;

    switch (pattern) {
      case 0: {
        // Barrier + jump arc of cans, plus cans in an open lane
        this._spawnItem('barrier', shuffleLanes[0], SPAWN_Z);
        this._spawnCanArc(shuffleLanes[0], SPAWN_Z);
        this._spawnCanLine(shuffleLanes[1], SPAWN_Z + 2, 4, 2.6, 0.85);
        break;
      }
      case 1: {
        // Overhead sign (slide under!) with reward cans underneath + barrier on another lane
        this._spawnItem('overhead', shuffleLanes[0], SPAWN_Z);
        this._spawnCanLine(shuffleLanes[0], SPAWN_Z + 2.5, 4, 2.4, 0.55);
        this._spawnItem('trash', shuffleLanes[2], SPAWN_Z - 3);
        break;
      }
      case 2: {
        // Two parked cars blocking 2 lanes, leaving 1 clear express lane of cans
        this._spawnItem('car', shuffleLanes[0], SPAWN_Z);
        this._spawnItem('car', shuffleLanes[1], SPAWN_Z - 2);
        this._spawnCanLine(shuffleLanes[2], SPAWN_Z + 4, 5, 2.5, 0.85);
        break;
      }
      case 3: {
        // Classic Pepsiman Giant Rolling Can barreling down one lane!
        const rollSpeed = 10.5 + Math.min(8, (speed - 17) * 0.3);
        this._spawnItem('giant_can', shuffleLanes[0], SPAWN_Z - 14, 0, rollSpeed);
        this._spawnCanLine(shuffleLanes[1], SPAWN_Z + 2, 4, 2.6, 0.85);
        this._spawnItem('barrier', shuffleLanes[2], SPAWN_Z - 4);
        break;
      }
      case 4: {
        // Staggered trash cans + overhead sign slalom
        this._spawnItem('trash', shuffleLanes[0], SPAWN_Z);
        this._spawnItem('overhead', shuffleLanes[1], SPAWN_Z - 5);
        this._spawnCanLine(shuffleLanes[1], SPAWN_Z - 2.5, 3, 2.4, 0.55);
        this._spawnItem('trash', shuffleLanes[2], SPAWN_Z - 9);
        break;
      }
      case 5:
      default: {
        // Triple-lane mix: barrier, car, and jumpable trash + arc
        this._spawnItem('car', shuffleLanes[0], SPAWN_Z);
        this._spawnItem('barrier', shuffleLanes[1], SPAWN_Z - 1);
        this._spawnCanArc(shuffleLanes[1], SPAWN_Z - 1);
        this._spawnItem('overhead', shuffleLanes[2], SPAWN_Z - 6);
        break;
      }
    }

    // Spacing grows slightly with speed so reaction time stays fair & snappy
    this.nextSpawnDistance = 21 + Math.min(14, (speed - 17) * 0.45) + Math.random() * 5;
  }

  /**
   * Advances all active obstacles/collectibles and checks Box3 collisions with player.
   * Returns { cansCollected: number, hitObstacle: boolean }.
   */
  update(dt, speed, player, allowSpawning = true) {
    this.elapsed += dt;

    if (allowSpawning) {
      this.spawnDistAccumulator += speed * dt;
      if (this.spawnDistAccumulator >= this.nextSpawnDistance) {
        this.spawnDistAccumulator = 0;
        this._spawnWave(speed);
      }
    }

    player.getHitbox(this._playerBox);
    let cansCollected = 0;
    let hitObstacle = false;

    for (let i = this.active.length - 1; i >= 0; i--) {
      const item = this.active[i];
      const itemSpeed = speed + item.extraSpeed;
      item.mesh.position.z += itemSpeed * dt;

      if (item.type === 'can') {
        item.mesh.rotation.y += dt * 3.4;
        item.mesh.position.y = item.baseY + Math.sin(this.elapsed * 4.5 + item.phase) * 0.14;
      } else if (item.type === 'giant_can') {
        // Roll forward toward camera (+Z rotation on X axis)
        item.mesh.userData.spinPivot.rotation.x += (itemSpeed / 1.12) * dt;
      }

      if (item.mesh.position.z > DESPAWN_Z) {
        this._releaseAt(i);
        continue;
      }

      // Compute accurate Axis-Aligned Bounding Box (Box3) for this item
      const pos = item.mesh.position;
      const b = item.bounds;
      this._itemBox.min.set(pos.x - b.halfW, pos.y + b.minY, pos.z - b.halfD);
      this._itemBox.max.set(pos.x + b.halfW, pos.y + b.maxY, pos.z + b.halfD);

      if (this._playerBox.intersectsBox(this._itemBox)) {
        if (item.type === 'can') {
          cansCollected += 1;
          this._releaseAt(i);
        } else if (!player.isStumbling) {
          hitObstacle = true;
        }
      }
    }

    return { cansCollected, hitObstacle };
  }
}
