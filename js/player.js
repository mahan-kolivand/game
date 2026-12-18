import * as THREE from 'three';

export const LANE_WIDTH = 3.2;

/**
 * Creates a procedural red/white/blue crest texture for the hero's chest.
 */
function createChestEmblemTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#005cb9';
  ctx.fillRect(0, 0, 64, 64);

  // Circle badge
  ctx.beginPath();
  ctx.arc(32, 32, 22, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // Top red half
  ctx.save();
  ctx.beginPath();
  ctx.arc(32, 32, 19, 0, Math.PI * 2);
  ctx.clip();

  ctx.fillStyle = '#e31b23';
  ctx.fillRect(10, 10, 44, 18);

  // Diagonal white wave
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(10, 29);
  ctx.quadraticCurveTo(32, 22, 54, 30);
  ctx.lineTo(54, 37);
  ctx.quadraticCurveTo(32, 44, 10, 36);
  ctx.closePath();
  ctx.fill();

  // Bottom blue half
  ctx.fillStyle = '#004fa3';
  ctx.beginPath();
  ctx.moveTo(10, 36);
  ctx.quadraticCurveTo(32, 43, 54, 36);
  ctx.lineTo(54, 54);
  ctx.lineTo(10, 54);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  return tex;
}

/**
 * Low-poly PS1 metallic silver & Pepsi-blue hero runner with procedural animation.
 */
export class Player {
  constructor(scene, soundManager) {
    this.scene = scene;
    this.sound = soundManager;

    this.root = new THREE.Group();
    this.bodyPivot = new THREE.Group();
    this.root.add(this.bodyPivot);

    // State
    this.lane = 0; // -1, 0, +1
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.vy = 0;
    this.isGrounded = true;
    this.isSliding = false;
    this.slideTimer = 0;
    this.queuedSlide = false;
    this.isStumbling = false;
    this.stumbleTimer = 0;

    // Animation tracking
    this.runPhase = 0;
    this.lastStepHalf = -1;
    this.laneTilt = 0;

    // Tuning constants
    this.gravity = -48;
    this.jumpSpeed = 16.8;
    this.slideDuration = 0.72;

    this._buildMesh();
    this.scene.add(this.root);
  }

  _buildMesh() {
    const silverMat = new THREE.MeshPhongMaterial({
      color: 0xdbe6f2,
      specular: 0xffffff,
      shininess: 95,
      flatShading: true,
    });

    const blueMat = new THREE.MeshPhongMaterial({
      color: 0x005cb9,
      specular: 0x80c4ff,
      shininess: 70,
      flatShading: true,
    });

    const darkBlueMat = new THREE.MeshPhongMaterial({
      color: 0x003373,
      specular: 0x4488cc,
      shininess: 50,
      flatShading: true,
    });

    const redMat = new THREE.MeshPhongMaterial({
      color: 0xe31b23,
      specular: 0xff9999,
      shininess: 60,
      flatShading: true,
    });

    const chestFrontMat = new THREE.MeshPhongMaterial({
      map: createChestEmblemTexture(),
      specular: 0x80c4ff,
      shininess: 70,
      flatShading: true,
    });

    // Pelvis / Waist
    this.pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.28, 0.36), silverMat);
    this.pelvis.position.set(0, 0.92, 0);
    this.pelvis.castShadow = true;
    this.bodyPivot.add(this.pelvis);

    // Muscular V-tapered Torso
    this.torso = new THREE.Group();
    this.torso.position.set(0, 1.06, 0);
    this.bodyPivot.add(this.torso);

    const torsoMaterials = [
      blueMat, // +x
      blueMat, // -x
      blueMat, // +y
      blueMat, // -y
      blueMat, // +z (back)
      chestFrontMat, // -z (front facing camera? Wait: player runs toward -Z, back faces +Z)
    ];
    // Actually player runs toward -Z, so +Z is the player's back! Put emblem on both chest (-Z) and a cool silver/red stripe on back (+Z)
    const chestMesh = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.64, 0.42), torsoMaterials);
    chestMesh.position.set(0, 0.32, 0);
    chestMesh.castShadow = true;
    this.torso.add(chestMesh);

    // Back silver spine stripe / shoulder pads for awesome silhouette from behind!
    const backStripe = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.56, 0.06), silverMat);
    backStripe.position.set(0, 0.33, 0.22);
    this.torso.add(backStripe);

    const redAccent = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.1, 0.44), redMat);
    redAccent.position.set(0, 0.05, 0);
    this.torso.add(redAccent);

    // Head (Metallic silver helmet-like head with blue crest)
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.72, 0);
    this.torso.add(this.headGroup);

    const headMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.25, 1), silverMat);
    headMesh.position.set(0, 0.22, 0);
    headMesh.castShadow = true;
    this.headGroup.add(headMesh);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.18), blueMat);
    visor.position.set(0, 0.24, -0.16);
    this.headGroup.add(visor);

    // Neck
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.14, 6), silverMat);
    neck.position.set(0, 0.04, 0);
    this.headGroup.add(neck);

    // Arms (Left & Right)
    this.leftArmPivot = this._createArm(-0.49, blueMat, silverMat);
    this.rightArmPivot = this._createArm(0.49, blueMat, silverMat);
    this.torso.add(this.leftArmPivot.shoulder);
    this.torso.add(this.rightArmPivot.shoulder);

    // Legs (Left & Right)
    this.leftLegPivot = this._createLeg(-0.2, darkBlueMat, silverMat, redMat);
    this.rightLegPivot = this._createLeg(0.2, darkBlueMat, silverMat, redMat);
    this.bodyPivot.add(this.leftLegPivot.hip);
    this.bodyPivot.add(this.rightLegPivot.hip);
  }

  _createArm(xOffset, blueMat, silverMat) {
    const shoulder = new THREE.Group();
    shoulder.position.set(xOffset, 0.56, 0);

    const deltoid = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.22), silverMat);
    deltoid.castShadow = true;
    shoulder.add(deltoid);

    const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.34, 0.19), blueMat);
    upperArm.position.set(0, -0.22, 0);
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.39, 0);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.34, 0.17), silverMat);
    forearm.position.set(0, -0.17, 0);
    forearm.castShadow = true;
    elbow.add(forearm);

    const fist = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.2), silverMat);
    fist.position.set(0, -0.38, 0);
    elbow.add(fist);

    return { shoulder, elbow };
  }

  _createLeg(xOffset, darkBlueMat, silverMat, redMat) {
    const hip = new THREE.Group();
    hip.position.set(xOffset, 0.86, 0);

    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.44, 0.24), darkBlueMat);
    thigh.position.set(0, -0.22, 0);
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.44, 0);
    hip.add(knee);

    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.42, 0.21), silverMat);
    shin.position.set(0, -0.21, 0);
    shin.castShadow = true;
    knee.add(shin);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.15, 0.34), redMat);
    shoe.position.set(0, -0.42, -0.05);
    shoe.castShadow = true;
    knee.add(shoe);

    return { hip, knee };
  }

  reset() {
    this.lane = 0;
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.vy = 0;
    this.isGrounded = true;
    this.isSliding = false;
    this.slideTimer = 0;
    this.queuedSlide = false;
    this.isStumbling = false;
    this.stumbleTimer = 0;
    this.runPhase = 0;
    this.lastStepHalf = -1;
    this.laneTilt = 0;

    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);
    this.bodyPivot.position.set(0, 0, 0);
    this.bodyPivot.rotation.set(0, 0, 0);
  }

  moveLeft() {
    if (this.isStumbling) return false;
    if (this.lane > -1) {
      this.lane -= 1;
      this.sound.playLaneSwitch();
      return true;
    }
    return false;
  }

  moveRight() {
    if (this.isStumbling) return false;
    if (this.lane < 1) {
      this.lane += 1;
      this.sound.playLaneSwitch();
      return true;
    }
    return false;
  }

  jump() {
    if (this.isStumbling) return false;
    if (this.isGrounded) {
      this.vy = this.jumpSpeed;
      this.isGrounded = false;
      this.isSliding = false;
      this.slideTimer = 0;
      this.queuedSlide = false;
      this.sound.playJump();
      return true;
    }
    return false;
  }

  slide() {
    if (this.isStumbling) return false;
    if (this.isGrounded) {
      if (!this.isSliding) {
        this.isSliding = true;
        this.slideTimer = this.slideDuration;
        this.sound.playSlide();
      } else {
        // Refresh slide briefly if already sliding
        this.slideTimer = Math.max(this.slideTimer, this.slideDuration * 0.55);
      }
      return true;
    } else {
      // Fast-fall in midair and transition straight into slide upon landing
      this.vy = Math.min(this.vy, -24);
      this.queuedSlide = true;
      return true;
    }
  }

  triggerStumble() {
    this.isStumbling = true;
    this.stumbleTimer = 0;
    this.isSliding = false;
    this.vy = 7.5;
    this.isGrounded = false;
  }

  /**
   * Idle animation on the Start Screen.
   */
  updateIdle(dt, elapsed) {
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);
    this.bodyPivot.position.set(0, Math.abs(Math.sin(elapsed * 4.5)) * 0.08, 0);
    this.bodyPivot.rotation.set(0.08, 0, 0);

    this.torso.rotation.set(0.1, Math.sin(elapsed * 2.2) * 0.08, 0);
    this.headGroup.rotation.set(-0.08, Math.sin(elapsed * 2.2) * 0.1, 0);

    this.leftArmPivot.shoulder.rotation.set(-0.5, 0, 0.2);
    this.leftArmPivot.elbow.rotation.set(-1.1, 0, 0);
    this.rightArmPivot.shoulder.rotation.set(0.4, 0, -0.2);
    this.rightArmPivot.elbow.rotation.set(-1.0, 0, 0);

    this.leftLegPivot.hip.rotation.set(0.18, 0, 0.06);
    this.leftLegPivot.knee.rotation.set(0.25, 0, 0);
    this.rightLegPivot.hip.rotation.set(-0.18, 0, -0.06);
    this.rightLegPivot.knee.rotation.set(0.25, 0, 0);
  }

  /**
   * Main gameplay physics & procedural animation update.
   */
  update(dt, forwardSpeed) {
    // Lateral lane interpolation
    const targetX = this.lane * LANE_WIDTH;
    const prevX = this.x;
    const lerpRate = 1 - Math.exp(-16 * dt);
    this.x += (targetX - this.x) * lerpRate;

    const lateralVel = (this.x - prevX) / Math.max(dt, 0.0001);
    const targetTilt = THREE.MathUtils.clamp(-lateralVel * 0.025, -0.28, 0.28);
    this.laneTilt += (targetTilt - this.laneTilt) * (1 - Math.exp(-14 * dt));

    // Vertical physics
    if (!this.isGrounded) {
      this.vy += this.gravity * dt;
      this.y += this.vy * dt;
      if (this.y <= 0) {
        this.y = 0;
        this.vy = 0;
        this.isGrounded = true;
        if (this.queuedSlide) {
          this.queuedSlide = false;
          this.isSliding = true;
          this.slideTimer = this.slideDuration;
          this.sound.playSlide();
        }
      }
    }

    // Slide timer
    if (this.isSliding) {
      this.slideTimer -= dt;
      if (this.slideTimer <= 0) {
        this.isSliding = false;
      }
    }

    // Stumble / knockback state
    if (this.isStumbling) {
      this.stumbleTimer += dt;
      this.z = Math.min(2.6, this.z + dt * 6.5);
      this.root.position.set(this.x, this.y, this.z);
      this.bodyPivot.position.set(0, 0, 0);
      this.bodyPivot.rotation.set(-this.stumbleTimer * 7.5, this.stumbleTimer * 3.0, 0.35);
      return;
    }

    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.set(0, 0, this.laneTilt);

    if (this.isSliding) {
      this._animateSlide(dt);
    } else if (!this.isGrounded) {
      this._animateJump(dt);
    } else {
      this._animateRun(dt, forwardSpeed);
    }
  }

  _animateRun(dt, forwardSpeed) {
    const strideRate = 9.5 + (forwardSpeed - 16) * 0.32;
    this.runPhase += dt * strideRate;

    // Trigger crisp footstep sound twice per stride cycle
    const currentHalf = Math.floor(this.runPhase / Math.PI);
    if (currentHalf !== this.lastStepHalf) {
      this.lastStepHalf = currentHalf;
      this.sound.playFootstep(currentHalf % 2);
    }

    const s = Math.sin(this.runPhase);
    const c = Math.cos(this.runPhase);

    // Subtle vertical bounce & athletic forward lean
    this.bodyPivot.position.set(0, Math.abs(c) * 0.11, 0);
    this.bodyPivot.rotation.set(0.18, s * 0.08, 0);

    this.torso.rotation.set(0.08, -s * 0.14, 0);
    this.headGroup.rotation.set(-0.18, s * 0.06, 0);

    // Pumping arms (opposite to legs)
    this.leftArmPivot.shoulder.rotation.set(-s * 1.15, 0, 0.16);
    this.leftArmPivot.elbow.rotation.set(-1.35 + Math.max(0, -s) * 0.4, 0, 0);

    this.rightArmPivot.shoulder.rotation.set(s * 1.15, 0, -0.16);
    this.rightArmPivot.elbow.rotation.set(-1.35 + Math.max(0, s) * 0.4, 0, 0);

    // Pumping legs with knee bend on forward swing
    this.leftLegPivot.hip.rotation.set(s * 1.05, 0, 0.04);
    this.leftLegPivot.knee.rotation.set(Math.max(0, -c) * 1.25 + 0.15, 0, 0);

    this.rightLegPivot.hip.rotation.set(-s * 1.05, 0, -0.04);
    this.rightLegPivot.knee.rotation.set(Math.max(0, c) * 1.25 + 0.15, 0, 0);
  }

  _animateJump(dt) {
    const blend = 1 - Math.exp(-14 * dt);
    this.bodyPivot.position.y += (0 - this.bodyPivot.position.y) * blend;
    this.bodyPivot.rotation.x += (0.12 - this.bodyPivot.rotation.x) * blend;
    this.bodyPivot.rotation.y *= 1 - blend;

    this.torso.rotation.set(0.15, 0, 0);
    this.headGroup.rotation.set(-0.1, 0, 0);

    // Heroic leap pose: one arm up, one back, one knee tucked
    this.leftArmPivot.shoulder.rotation.set(2.3, 0, 0.25);
    this.leftArmPivot.elbow.rotation.set(-0.5, 0, 0);
    this.rightArmPivot.shoulder.rotation.set(-0.9, 0, -0.25);
    this.rightArmPivot.elbow.rotation.set(-0.8, 0, 0);

    this.leftLegPivot.hip.rotation.set(-1.05, 0, 0.05);
    this.leftLegPivot.knee.rotation.set(1.35, 0, 0);
    this.rightLegPivot.hip.rotation.set(0.55, 0, -0.05);
    this.rightLegPivot.knee.rotation.set(0.45, 0, 0);
  }

  _animateSlide(dt) {
    const blend = 1 - Math.exp(-22 * dt);
    // Drop body low and pitch backwards into a baseball/action slide
    this.bodyPivot.position.y += (-0.64 - this.bodyPivot.position.y) * blend;
    this.bodyPivot.rotation.x += (-1.05 - this.bodyPivot.rotation.x) * blend;
    this.bodyPivot.rotation.y += (0.22 - this.bodyPivot.rotation.y) * blend;

    this.torso.rotation.set(0.15, 0, 0);
    this.headGroup.rotation.set(0.65, -0.15, 0);

    // Arms flared back for balance
    this.leftArmPivot.shoulder.rotation.set(-0.8, 0, 0.45);
    this.leftArmPivot.elbow.rotation.set(-0.4, 0, 0);
    this.rightArmPivot.shoulder.rotation.set(-0.6, 0, -0.45);
    this.rightArmPivot.elbow.rotation.set(-0.4, 0, 0);

    // Lead leg extended forward, back leg tucked
    this.leftLegPivot.hip.rotation.set(-0.25, 0, 0.05);
    this.leftLegPivot.knee.rotation.set(0.1, 0, 0);
    this.rightLegPivot.hip.rotation.set(-0.55, 0, -0.12);
    this.rightLegPivot.knee.rotation.set(1.35, 0, 0);
  }

  /**
   * Computes an accurate dynamic Axis-Aligned Bounding Box (Box3)
   * matching normal running/jumping vs. flattened sliding state.
   */
  getHitbox(targetBox) {
    const halfWidth = this.isSliding ? 0.44 : 0.42;
    const halfDepth = this.isSliding ? 0.56 : 0.36;
    const height = this.isSliding ? 0.88 : 1.92;

    targetBox.min.set(this.x - halfWidth, this.y + 0.04, this.z - halfDepth);
    targetBox.max.set(this.x + halfWidth, this.y + height, this.z + halfDepth);
    return targetBox;
  }
}
