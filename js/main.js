import * as THREE from 'three';
import { SoundManager } from './audio.js';
import { Player } from './player.js';
import { World } from './world.js';
import { ObstacleManager } from './obstacles.js';

const HIGHSCORE_KEY = 'pepsi_runner_ps1_highscore';
const BASE_SPEED = 17.0;
const MAX_SPEED = 40.0;
const SKY_COLOR = 0x6ec6ff;

const GAME_STATE = {
  START: 'START',
  PLAYING: 'PLAYING',
  STUMBLING: 'STUMBLING',
  GAMEOVER: 'GAMEOVER',
};

class Game {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.hudEl = document.getElementById('hud');
    this.hudScoreEl = document.getElementById('hud-score');
    this.hudCansEl = document.getElementById('hud-cans');
    this.hudSpeedEl = document.getElementById('hud-speed');
    this.hudBannerEl = document.getElementById('hud-banner');

    this.startScreenEl = document.getElementById('start-screen');
    this.startHighScoreEl = document.getElementById('start-highscore');
    this.startBtn = document.getElementById('start-btn');

    this.gameOverScreenEl = document.getElementById('gameover-screen');
    this.finalScoreEl = document.getElementById('final-score');
    this.finalDistanceEl = document.getElementById('final-distance');
    this.finalCansEl = document.getElementById('final-cans');
    this.finalHighScoreEl = document.getElementById('final-highscore');
    this.newRecordBadgeEl = document.getElementById('new-record-badge');
    this.restartBtn = document.getElementById('restart-btn');

    this.soundToggleBtn = document.getElementById('sound-toggle');
    this.soundIconEl = document.getElementById('sound-icon');
    this.soundLabelEl = document.getElementById('sound-label');

    // Game stats
    this.state = GAME_STATE.START;
    this.speed = BASE_SPEED;
    this.distance = 0;
    this.cans = 0;
    this.score = 0;
    this.highScore = Number(localStorage.getItem(HIGHSCORE_KEY) || 0);
    this.nextMilestone = 150;
    this.canCombo = 0;
    this.canComboTimer = 0;

    // Camera & shake
    this.cameraShake = 0;
    this.stumbleSequenceTimer = 0;
    this.elapsed = 0;
    this.lastTime = performance.now();

    // Touch tracking
    this.touchStartX = 0;
    this.touchStartY = 0;
    this.touchHandled = false;

    this._initThree();
    this.sound = new SoundManager();
    this.world = new World(this.scene);
    this.player = new Player(this.scene, this.sound);
    this.obstacles = new ObstacleManager(this.scene);

    this._syncSoundUI();
    this.startHighScoreEl.textContent = String(this.highScore);

    this._bindEvents();
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  _initThree() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(SKY_COLOR);
    this.scene.fog = new THREE.Fog(SKY_COLOR, 48, 138);

    this.camera = new THREE.PerspectiveCamera(
      62,
      window.innerWidth / window.innerHeight,
      0.1,
      200
    );
    this.camera.position.set(0, 4.3, 7.2);
    this.camera.lookAt(0, 1.5, -8);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.BasicShadowMap;

    // Sunny PS1 urban lighting
    const hemiLight = new THREE.HemisphereLight(0xe4f5ff, 0x5c728a, 0.95);
    this.scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff4d6, 1.35);
    sunLight.position.set(18, 32, 16);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 1024;
    sunLight.shadow.mapSize.height = 1024;
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 95;
    sunLight.shadow.camera.left = -16;
    sunLight.shadow.camera.right = 16;
    sunLight.shadow.camera.top = 24;
    sunLight.shadow.camera.bottom = -16;
    this.scene.add(sunLight);
  }

  _bindEvents() {
    window.addEventListener('resize', () => this._onResize());

    this.startBtn.addEventListener('click', () => this.startGame());
    this.restartBtn.addEventListener('click', () => this.startGame());
    this.soundToggleBtn.addEventListener('click', () => {
      this.sound.toggleMute();
      this._syncSoundUI();
    });

    window.addEventListener('keydown', (e) => this._onKeyDown(e));

    // Touch / Swipe input on game container
    const container = document.getElementById('game-container');
    container.addEventListener(
      'touchstart',
      (e) => {
        if (e.target.closest('button')) return;
        if (e.touches.length > 0) {
          this.touchStartX = e.touches[0].clientX;
          this.touchStartY = e.touches[0].clientY;
          this.touchHandled = false;
        }
      },
      { passive: true }
    );

    container.addEventListener(
      'touchmove',
      (e) => {
        if (this.state !== GAME_STATE.PLAYING || this.touchHandled || e.touches.length === 0) {
          return;
        }
        const dx = e.touches[0].clientX - this.touchStartX;
        const dy = e.touches[0].clientY - this.touchStartY;
        const threshold = 26;

        if (Math.abs(dx) > threshold || Math.abs(dy) > threshold) {
          this.touchHandled = true;
          if (Math.abs(dx) > Math.abs(dy)) {
            if (dx < 0) this.player.moveLeft();
            else this.player.moveRight();
          } else {
            if (dy < 0) this.player.jump();
            else this.player.slide();
          }
        }
      },
      { passive: true }
    );
  }

  _onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  _onKeyDown(e) {
    const code = e.code;

    if (code === 'KeyM') {
      this.sound.toggleMute();
      this._syncSoundUI();
      return;
    }

    if (this.state === GAME_STATE.START || this.state === GAME_STATE.GAMEOVER) {
      if (code === 'Space' || code === 'Enter') {
        e.preventDefault();
        this.startGame();
      }
      return;
    }

    if (this.state !== GAME_STATE.PLAYING) return;

    switch (code) {
      case 'ArrowLeft':
      case 'KeyA':
        e.preventDefault();
        this.player.moveLeft();
        break;
      case 'ArrowRight':
      case 'KeyD':
        e.preventDefault();
        this.player.moveRight();
        break;
      case 'ArrowUp':
      case 'KeyW':
      case 'Space':
        e.preventDefault();
        this.player.jump();
        break;
      case 'ArrowDown':
      case 'KeyS':
        e.preventDefault();
        this.player.slide();
        break;
      default:
        break;
    }
  }

  _syncSoundUI() {
    const muted = this.sound.isMuted();
    this.soundToggleBtn.classList.toggle('muted', muted);
    this.soundIconEl.textContent = muted ? '🔇' : '🔊';
    this.soundLabelEl.textContent = muted ? 'MUTED' : 'SFX ON';
  }

  startGame() {
    this.sound.unlock();
    this.sound.startMusic();

    this.state = GAME_STATE.PLAYING;
    this.speed = BASE_SPEED;
    this.distance = 0;
    this.cans = 0;
    this.score = 0;
    this.nextMilestone = 150;
    this.canCombo = 0;
    this.canComboTimer = 0;
    this.cameraShake = 0;
    this.stumbleSequenceTimer = 0;

    this.player.reset();
    this.world.reset();
    this.obstacles.reset();

    this.startScreenEl.classList.add('hidden');
    this.gameOverScreenEl.classList.add('hidden');
    this.hudEl.classList.remove('hidden');
    this.hudBannerEl.classList.add('hidden');

    this._updateHUD();
  }

  _triggerCrash() {
    this.state = GAME_STATE.STUMBLING;
    this.stumbleSequenceTimer = 0.78;
    this.cameraShake = 0.85;

    this.player.triggerStumble();
    this.sound.playCrash();
    this.sound.stopMusic();
  }

  _finishGameOver() {
    this.state = GAME_STATE.GAMEOVER;
    this.hudEl.classList.add('hidden');

    const finalScore = Math.floor(this.score);
    const finalDist = Math.floor(this.distance);
    const isNewRecord = finalScore > this.highScore;

    if (isNewRecord) {
      this.highScore = finalScore;
      localStorage.setItem(HIGHSCORE_KEY, String(this.highScore));
    }

    this.finalScoreEl.textContent = String(finalScore);
    this.finalDistanceEl.textContent = `${finalDist} M`;
    this.finalCansEl.textContent = String(this.cans);
    this.finalHighScoreEl.textContent = String(this.highScore);
    this.startHighScoreEl.textContent = String(this.highScore);
    this.newRecordBadgeEl.classList.toggle('hidden', !isNewRecord);

    this.gameOverScreenEl.classList.remove('hidden');
  }

  _showSpeedBanner(text) {
    this.hudBannerEl.textContent = text;
    this.hudBannerEl.classList.remove('hidden');
    // Restart CSS pop animation cleanly
    void this.hudBannerEl.offsetWidth;
    this.hudBannerEl.classList.remove('hidden');
    clearTimeout(this._bannerTimeout);
    this._bannerTimeout = window.setTimeout(() => {
      this.hudBannerEl.classList.add('hidden');
    }, 900);
  }

  _updateHUD() {
    this.hudScoreEl.textContent = String(Math.floor(this.score)).padStart(6, '0');
    this.hudCansEl.textContent = String(this.cans);
    this.hudSpeedEl.textContent = `${Math.round(this.speed * 2.5)} KM/H`;
  }

  _updateCamera(dt) {
    if (this.state === GAME_STATE.START) {
      // Heroic slight showcase orbit on Start Screen
      const sway = Math.sin(this.elapsed * 0.7) * 0.65;
      this.camera.position.set(sway, 3.2, 5.4);
      this.camera.lookAt(0, 1.35, -3.5);
      this.camera.rotation.z = 0;
      return;
    }

    // Smooth third-person chase follow
    const targetCamX = this.player.x * 0.66;
    const camLerp = 1 - Math.exp(-10 * dt);
    this.camera.position.x += (targetCamX - this.camera.position.x) * camLerp;

    const targetCamY = 4.2 + this.player.y * 0.35;
    this.camera.position.y += (targetCamY - this.camera.position.y) * camLerp;
    this.camera.position.z = 7.1;

    // Slight dynamic FOV boost with speed
    const speedRatio = (this.speed - BASE_SPEED) / (MAX_SPEED - BASE_SPEED);
    const targetFov = 62 + speedRatio * 10;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-5 * dt));
      this.camera.updateProjectionMatrix();
    }

    // Subtle camera shake on impact
    let shakeX = 0;
    let shakeY = 0;
    if (this.cameraShake > 0) {
      shakeX = (Math.random() - 0.5) * this.cameraShake * 0.9;
      shakeY = (Math.random() - 0.5) * this.cameraShake * 0.7;
      this.cameraShake = Math.max(0, this.cameraShake - dt * 2.1);
    }

    this.camera.position.x += shakeX;
    this.camera.position.y += shakeY;
    this.camera.lookAt(this.player.x * 0.45, 1.55 + this.player.y * 0.25, -9);

    // Subtle lane-switch banking roll
    this.camera.rotation.z = -this.player.laneTilt * 0.22;
  }

  _loop(now) {
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(rawDt, 0.05);
    this.elapsed += dt;

    if (this.state === GAME_STATE.START) {
      this.world.update(dt, 9.5);
      this.player.updateIdle(dt, this.elapsed);
    } else if (this.state === GAME_STATE.PLAYING) {
      // Gradual speed ramp
      this.speed = Math.min(MAX_SPEED, BASE_SPEED + this.distance * 0.022);

      const frameDist = this.speed * dt;
      this.distance += frameDist;
      this.score += frameDist * 1.25;

      // Speed-up milestone callouts
      if (this.distance >= this.nextMilestone) {
        this.nextMilestone += 150;
        this.sound.playSpeedUp();
        this._showSpeedBanner('SPEED UP!');
      }

      // Combo decay for can collection chime
      if (this.canComboTimer > 0) {
        this.canComboTimer -= dt;
        if (this.canComboTimer <= 0) {
          this.canCombo = 0;
        }
      }

      this.world.update(dt, this.speed);
      this.player.update(dt, this.speed);

      const { cansCollected, hitObstacle } = this.obstacles.update(
        dt,
        this.speed,
        this.player,
        true
      );

      if (cansCollected > 0) {
        this.cans += cansCollected;
        this.score += cansCollected * 10;
        this.canCombo += cansCollected;
        this.canComboTimer = 1.1;
        this.sound.playCanCollect(this.canCombo);
      }

      if (hitObstacle) {
        this._triggerCrash();
      } else {
        this._updateHUD();
      }
    } else if (this.state === GAME_STATE.STUMBLING) {
      this.world.update(dt, 4.0);
      this.player.update(dt, 0);
      this.obstacles.update(dt, 4.0, this.player, false);

      this.stumbleSequenceTimer -= dt;
      if (this.stumbleSequenceTimer <= 0) {
        this._finishGameOver();
      }
    } else if (this.state === GAME_STATE.GAMEOVER) {
      this.world.update(dt, 2.5);
    }

    this._updateCamera(dt);
    this.renderer.render(this.scene, this.camera);

    requestAnimationFrame(this._loop);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new Game();
});
