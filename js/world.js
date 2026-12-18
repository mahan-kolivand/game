import * as THREE from 'three';

const CHUNK_LENGTH = 30;
const NUM_CHUNKS = 7;
const ROAD_WIDTH = 11.2;
const SIDEWALK_WIDTH = 3.6;

/**
 * Procedural asphalt road texture with 3-lane dashed stripes and PS1 grain.
 */
function createRoadTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Base dark asphalt with retro pixel grain
  ctx.fillStyle = '#2d323b';
  ctx.fillRect(0, 0, 256, 512);

  for (let i = 0; i < 4500; i++) {
    const x = Math.floor(Math.random() * 256);
    const y = Math.floor(Math.random() * 512);
    const v = 36 + Math.floor(Math.random() * 26);
    ctx.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Outer yellow curb lines
  ctx.fillStyle = '#f5c400';
  ctx.fillRect(8, 0, 6, 512);
  ctx.fillRect(242, 0, 6, 512);

  // Subtle tire wear tracks in the 3 lanes
  ctx.fillStyle = 'rgba(15, 18, 22, 0.28)';
  ctx.fillRect(36, 0, 42, 512);
  ctx.fillRect(107, 0, 42, 512);
  ctx.fillRect(178, 0, 42, 512);

  // Dashed lane dividers (3 lanes across 11.2 units -> dividers at +/- 1.6 units)
  // 1.6 / 5.6 = 0.2857 from center -> 128 +/- 36.5 -> ~91 and ~165
  ctx.fillStyle = '#f4f7fb';
  for (let y = 16; y < 512; y += 64) {
    ctx.fillRect(89, y, 6, 36);
    ctx.fillRect(161, y, 6, 36);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  return tex;
}

/**
 * Procedural concrete sidewalk tile texture.
 */
function createSidewalkTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#b9c0c9';
  ctx.fillRect(0, 0, 128, 256);

  for (let i = 0; i < 1200; i++) {
    const x = Math.floor(Math.random() * 128);
    const y = Math.floor(Math.random() * 256);
    const v = 168 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Tile seams
  ctx.fillStyle = '#7e8691';
  for (let y = 0; y < 256; y += 64) {
    ctx.fillRect(0, y, 128, 3);
  }
  ctx.fillRect(62, 0, 3, 256);

  // Curb edge strip
  ctx.fillStyle = '#8d96a2';
  ctx.fillRect(0, 0, 12, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  return tex;
}

/**
 * Procedural low-poly building facade texture.
 */
function createBuildingTexture(baseColor, trimColor, windowColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 128, 256);

  // Horizontal trim bands
  ctx.fillStyle = trimColor;
  for (let y = 0; y < 256; y += 32) {
    ctx.fillRect(0, y, 128, 4);
  }

  // Windows grid
  for (let y = 8; y < 248; y += 32) {
    for (let x = 10; x < 118; x += 28) {
      ctx.fillStyle = '#182436';
      ctx.fillRect(x - 1, y - 1, 20, 20);
      ctx.fillStyle = Math.random() > 0.25 ? windowColor : '#344c6e';
      ctx.fillRect(x, y, 18, 18);
      // Window highlight reflection
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillRect(x + 2, y + 2, 5, 8);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  return tex;
}

/**
 * Manages the infinite scrolling urban street, low-poly buildings, skybox/clouds, and fog.
 */
export class World {
  constructor(scene) {
    this.scene = scene;
    this.chunks = [];
    this.clouds = [];

    this._initTexturesAndMaterials();
    this._initSkyDecor();
    this._initChunks();
  }

  _initTexturesAndMaterials() {
    this.roadMat = new THREE.MeshLambertMaterial({
      map: createRoadTexture(),
    });

    this.sidewalkMat = new THREE.MeshLambertMaterial({
      map: createSidewalkTexture(),
    });

    this.curbMat = new THREE.MeshLambertMaterial({ color: 0x9aa2ad });
    this.lampPoleMat = new THREE.MeshPhongMaterial({
      color: 0x3f4c5e,
      flatShading: true,
    });
    this.lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xfff3a8 });

    this.buildingMats = [
      new THREE.MeshLambertMaterial({
        map: createBuildingTexture('#e2cfa8', '#b89f74', '#8fd8ff'),
      }),
      new THREE.MeshLambertMaterial({
        map: createBuildingTexture('#c66953', '#8a4031', '#a8e6ff'),
      }),
      new THREE.MeshLambertMaterial({
        map: createBuildingTexture('#6c8eb8', '#48668c', '#d8f4ff'),
      }),
      new THREE.MeshLambertMaterial({
        map: createBuildingTexture('#d9dde3', '#9aa4b2', '#64b8ff'),
      }),
    ];

    this.roofMat = new THREE.MeshLambertMaterial({ color: 0x5c6673 });
    this.billboardBlueMat = new THREE.MeshBasicMaterial({ color: 0x005cb9 });
    this.billboardRedMat = new THREE.MeshBasicMaterial({ color: 0xe31b23 });
  }

  _initSkyDecor() {
    // Sunny retro sun disc in the distant sky
    const sunGeo = new THREE.CircleGeometry(11, 16);
    const sunMat = new THREE.MeshBasicMaterial({
      color: 0xfff6b0,
      fog: false,
    });
    const sun = new THREE.Mesh(sunGeo, sunMat);
    sun.position.set(34, 48, -155);
    this.scene.add(sun);

    // Low-poly blocky clouds
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      fog: false,
    });
    const puffGeo = new THREE.BoxGeometry(1, 1, 1);

    for (let i = 0; i < 10; i++) {
      const cloud = new THREE.Group();
      const baseScale = 3.5 + Math.random() * 3.5;

      const c1 = new THREE.Mesh(puffGeo, cloudMat);
      c1.scale.set(baseScale * 2.2, baseScale * 0.7, baseScale * 0.9);
      cloud.add(c1);

      const c2 = new THREE.Mesh(puffGeo, cloudMat);
      c2.scale.set(baseScale * 1.2, baseScale * 0.95, baseScale * 0.85);
      c2.position.set(-baseScale * 0.35, baseScale * 0.35, 0);
      cloud.add(c2);

      const c3 = new THREE.Mesh(puffGeo, cloudMat);
      c3.scale.set(baseScale * 1.0, baseScale * 0.75, baseScale * 0.8);
      c3.position.set(baseScale * 0.55, baseScale * 0.2, 0);
      cloud.add(c3);

      cloud.position.set(
        (Math.random() - 0.5) * 140,
        24 + Math.random() * 18,
        -60 - Math.random() * 90
      );
      cloud.userData.driftSpeed = 0.6 + Math.random() * 0.9;
      this.scene.add(cloud);
      this.clouds.push(cloud);
    }
  }

  _initChunks() {
    const roadGeo = new THREE.PlaneGeometry(ROAD_WIDTH, CHUNK_LENGTH);
    const sidewalkGeo = new THREE.BoxGeometry(SIDEWALK_WIDTH, 0.28, CHUNK_LENGTH);
    const groundBackdropGeo = new THREE.PlaneGeometry(70, CHUNK_LENGTH);
    const groundBackdropMat = new THREE.MeshLambertMaterial({ color: 0x6ea858 });

    const poleGeo = new THREE.CylinderGeometry(0.1, 0.14, 5.2, 6);
    const armGeo = new THREE.BoxGeometry(1.4, 0.12, 0.12);
    const bulbGeo = new THREE.BoxGeometry(0.45, 0.14, 0.28);

    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 3.2, 6);
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x805633, flatShading: true });
    const leafGeo = new THREE.ConeGeometry(1.3, 1.5, 5);
    const leafMat = new THREE.MeshLambertMaterial({ color: 0x2da84f, flatShading: true });

    for (let i = 0; i < NUM_CHUNKS; i++) {
      const chunk = new THREE.Group();
      chunk.position.z = -i * CHUNK_LENGTH;

      // Road surface
      const road = new THREE.Mesh(roadGeo, this.roadMat);
      road.rotation.x = -Math.PI / 2;
      road.receiveShadow = true;
      chunk.add(road);

      // Left & Right sidewalks
      const leftWalk = new THREE.Mesh(sidewalkGeo, this.sidewalkMat);
      leftWalk.position.set(-(ROAD_WIDTH / 2 + SIDEWALK_WIDTH / 2), 0.14, 0);
      leftWalk.receiveShadow = true;
      chunk.add(leftWalk);

      const rightWalk = new THREE.Mesh(sidewalkGeo, this.sidewalkMat);
      rightWalk.position.set(ROAD_WIDTH / 2 + SIDEWALK_WIDTH / 2, 0.14, 0);
      rightWalk.receiveShadow = true;
      chunk.add(rightWalk);

      // Distant ground flanking buildings so there are no sky gaps
      const leftGround = new THREE.Mesh(groundBackdropGeo, groundBackdropMat);
      leftGround.rotation.x = -Math.PI / 2;
      leftGround.position.set(-44, -0.05, 0);
      chunk.add(leftGround);

      const rightGround = new THREE.Mesh(groundBackdropGeo, groundBackdropMat);
      rightGround.rotation.x = -Math.PI / 2;
      rightGround.position.set(44, -0.05, 0);
      chunk.add(rightGround);

      // Streetlamps
      [-1, 1].forEach((side) => {
        const lamp = new THREE.Group();
        const pole = new THREE.Mesh(poleGeo, this.lampPoleMat);
        pole.position.y = 2.6;
        lamp.add(pole);

        const arm = new THREE.Mesh(armGeo, this.lampPoleMat);
        arm.position.set(-side * 0.65, 5.15, 0);
        lamp.add(arm);

        const bulb = new THREE.Mesh(bulbGeo, this.lampGlowMat);
        bulb.position.set(-side * 1.15, 5.05, 0);
        lamp.add(bulb);

        lamp.position.set(side * (ROAD_WIDTH / 2 + 0.5), 0.28, -CHUNK_LENGTH * 0.25);
        chunk.add(lamp);

        // Low-poly palm/tree further down chunk
        const tree = new THREE.Group();
        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.position.y = 1.6;
        tree.add(trunk);

        const crown1 = new THREE.Mesh(leafGeo, leafMat);
        crown1.position.y = 3.4;
        tree.add(crown1);

        const crown2 = new THREE.Mesh(leafGeo, leafMat);
        crown2.position.y = 4.15;
        crown2.scale.setScalar(0.75);
        tree.add(crown2);

        tree.position.set(side * (ROAD_WIDTH / 2 + 2.3), 0.28, CHUNK_LENGTH * 0.25);
        chunk.add(tree);
      });

      // Low-poly city buildings (2 per side per chunk)
      [-1, 1].forEach((side) => {
        for (let b = 0; b < 2; b++) {
          const width = 7 + Math.random() * 3.5;
          const depth = 11.5 + Math.random() * 2.5;
          const height = 10 + Math.random() * 18;
          const mat = this.buildingMats[(i + b + (side > 0 ? 1 : 0)) % this.buildingMats.length];

          const building = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), mat);
          const xPos = side * (ROAD_WIDTH / 2 + SIDEWALK_WIDTH + width / 2 + 0.6);
          const zPos = b === 0 ? -CHUNK_LENGTH * 0.26 : CHUNK_LENGTH * 0.24;
          building.position.set(xPos, height / 2, zPos);
          building.castShadow = true;
          building.receiveShadow = true;
          chunk.add(building);

          // Rooftop rim / retro AC box
          const acBox = new THREE.Mesh(
            new THREE.BoxGeometry(width * 0.45, 1.4, depth * 0.35),
            this.roofMat
          );
          acBox.position.set(xPos, height + 0.7, zPos);
          chunk.add(acBox);

          // Occasional bright retro soda billboard facing the street
          if ((i + b) % 2 === 0) {
            const signMat = (i + b) % 4 === 0 ? this.billboardBlueMat : this.billboardRedMat;
            const sign = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.8, 5.8), signMat);
            sign.position.set(
              xPos - side * (width / 2 + 0.2),
              Math.min(height * 0.55, 8.5),
              zPos
            );
            chunk.add(sign);
          }
        }
      });

      this.scene.add(chunk);
      this.chunks.push(chunk);
    }
  }

  reset() {
    for (let i = 0; i < this.chunks.length; i++) {
      this.chunks[i].position.z = -i * CHUNK_LENGTH;
    }
  }

  update(dt, speed) {
    const moveZ = speed * dt;
    const totalSpan = NUM_CHUNKS * CHUNK_LENGTH;

    for (let i = 0; i < this.chunks.length; i++) {
      const chunk = this.chunks[i];
      chunk.position.z += moveZ;
      if (chunk.position.z > CHUNK_LENGTH) {
        chunk.position.z -= totalSpan;
      }
    }

    // Gentle cloud drift
    for (let i = 0; i < this.clouds.length; i++) {
      const cloud = this.clouds[i];
      cloud.position.x += cloud.userData.driftSpeed * dt;
      if (cloud.position.x > 80) {
        cloud.position.x = -80;
      }
    }
  }
}
