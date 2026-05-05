const canvas = document.querySelector("#game");
const ctx = canvas.getContext("2d");

const levelEl = document.querySelector("#level");
const scoreEl = document.querySelector("#score");
const coinsEl = document.querySelector("#coins");
const livesEl = document.querySelector("#lives");
const speedEl = document.querySelector("#speed");
const powerEl = document.querySelector("#power");
const gunEl = document.querySelector("#gun");
const overlay = document.querySelector("#overlay");
const startBtn = document.querySelector("#startBtn");
const jumpBtn = document.querySelector("#jumpBtn");
const slideBtn = document.querySelector("#slideBtn");
const shootBtn = document.querySelector("#shootBtn");

const W = canvas.width;
const H = canvas.height;
const GROUND = 560;
const BASE_SPEED = 330;
const TOTAL_LEVELS = 5;
const GUN_COOLDOWN = 10;
const MAX_LIVES = 3;
const BOSS_FLEE_DURATION = 1.25;
const keys = new Set();

let state;
let lastTime = 0;
let animationId = 0;
let audioCtx;

function ensureAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === "suspended") audioCtx.resume();
}

function playTone({ frequency, duration = 0.12, type = "sine", volume = 0.08, slideTo }) {
  if (!audioCtx) return;

  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, now);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

function playSound(name) {
  if (!audioCtx) return;
  if (name === "start") {
    playTone({ frequency: 220, slideTo: 440, duration: 0.18, type: "sawtooth", volume: 0.055 });
    setTimeout(() => playTone({ frequency: 660, duration: 0.08, type: "triangle", volume: 0.05 }), 90);
  }
  if (name === "jump") playTone({ frequency: 360, slideTo: 760, duration: 0.14, type: "triangle", volume: 0.06 });
  if (name === "slide") playTone({ frequency: 180, slideTo: 90, duration: 0.16, type: "sawtooth", volume: 0.045 });
  if (name === "coin") playTone({ frequency: 880, slideTo: 1320, duration: 0.09, type: "sine", volume: 0.055 });
  if (name === "heal") {
    playTone({ frequency: 420, duration: 0.09, type: "triangle", volume: 0.052 });
    setTimeout(() => playTone({ frequency: 840, duration: 0.12, type: "sine", volume: 0.052 }), 75);
  }
  if (name === "power") {
    playTone({ frequency: 520, duration: 0.08, type: "triangle", volume: 0.05 });
    setTimeout(() => playTone({ frequency: 1040, duration: 0.1, type: "triangle", volume: 0.05 }), 70);
  }
  if (name === "shield") playTone({ frequency: 210, slideTo: 620, duration: 0.2, type: "square", volume: 0.05 });
  if (name === "hit") playTone({ frequency: 140, slideTo: 55, duration: 0.24, type: "sawtooth", volume: 0.07 });
  if (name === "boss") playTone({ frequency: 90, slideTo: 180, duration: 0.34, type: "sawtooth", volume: 0.075 });
  if (name === "flee") {
    playTone({ frequency: 720, slideTo: 260, duration: 0.14, type: "square", volume: 0.052 });
    setTimeout(() => playTone({ frequency: 520, slideTo: 180, duration: 0.14, type: "square", volume: 0.044 }), 80);
  }
  if (name === "attack") playTone({ frequency: 720, slideTo: 260, duration: 0.12, type: "square", volume: 0.052 });
  if (name === "gun") playTone({ frequency: 150, slideTo: 1100, duration: 0.1, type: "square", volume: 0.068 });
  if (name === "level") {
    playTone({ frequency: 330, duration: 0.09, type: "triangle", volume: 0.055 });
    setTimeout(() => playTone({ frequency: 550, duration: 0.1, type: "triangle", volume: 0.055 }), 80);
  }
  if (name === "win") {
    playTone({ frequency: 440, duration: 0.1, type: "triangle", volume: 0.06 });
    setTimeout(() => playTone({ frequency: 660, duration: 0.1, type: "triangle", volume: 0.06 }), 80);
    setTimeout(() => playTone({ frequency: 990, duration: 0.16, type: "triangle", volume: 0.06 }), 160);
  }
}

function resetGame() {
  state = {
    mode: "ready",
    phase: "run",
    level: 1,
    time: 0,
    levelTime: 0,
    distance: 0,
    score: 0,
    coins: 0,
    maxLives: MAX_LIVES,
    lives: MAX_LIVES,
    combo: 0,
    speed: BASE_SPEED,
    spawnTimer: 0,
    coinTimer: 0,
    powerTimer: 2.4,
    fleeTimer: 0,
    bossAttackTimer: 1.2,
    attackPowerTimer: 0.9,
    shake: 0,
    message: "",
    shieldTime: 0,
    magnetTime: 0,
    slowTime: 0,
    gunCooldown: 0,
    boss: makeBoss(1),
    runner: {
      x: 170,
      y: GROUND - 86,
      w: 54,
      h: 86,
      vy: 0,
      jumps: 0,
      sliding: false,
      slideTime: 0,
      invincible: 0,
    },
    obstacles: [],
    pickups: [],
    powerups: [],
    attacks: [],
    attackPowerups: [],
    shots: [],
    particles: [],
  };
  syncHud();
}

function levelConfig(level) {
  const final = level === TOTAL_LEVELS;
  return {
    finishDistance: 2600 + level * 520,
    bossHp: final ? 680 : 200 + level * 70,
    bossW: final ? 190 : 120 + level * 8,
    bossH: final ? 210 : 145 + level * 9,
    bossX: final ? 930 : 980,
    bossY: final ? 176 : 230 - level * 4,
    attackMin: final ? 0.48 : Math.max(0.52, 0.9 - level * 0.07),
    attackMax: final ? 0.82 : Math.max(0.78, 1.34 - level * 0.08),
    powerMin: final ? 0.92 : Math.max(0.82, 1.14 - level * 0.05),
    powerMax: final ? 1.32 : Math.max(1.05, 1.58 - level * 0.06),
    attackSpeedBonus: final ? 190 : level * 34,
  };
}

function makeBoss(level) {
  const config = levelConfig(level);
  return {
    x: config.bossX,
    y: config.bossY,
    w: config.bossW,
    h: config.bossH,
    hp: config.bossHp,
    maxHp: config.bossHp,
    final: level === TOTAL_LEVELS,
  };
}

function startGame() {
  ensureAudio();
  resetGame();
  state.mode = "playing";
  overlay.classList.add("is-hidden");
  lastTime = performance.now();
  cancelAnimationFrame(animationId);
  animationId = requestAnimationFrame(loop);
  playSound("start");
}

function endGame() {
  state.mode = "ended";
  state.message =
    state.phase === "won"
      ? `五关通关 · ${Math.floor(state.score)} 分 · ${state.coins} 枚金币`
      : `本轮 ${Math.floor(state.score)} 分 · ${state.coins} 枚金币`;
  overlay.querySelector("h1").textContent = state.phase === "won" ? "最终 Boss 已击破" : "再跑一轮";
  overlay.querySelector(".eyebrow").textContent = state.phase === "won" ? "ALL ROOFS CLEARED" : "RUN COMPLETE";
  overlay.querySelector(".copy").textContent = state.message;
  startBtn.textContent = "重新开始";
  overlay.classList.remove("is-hidden");
}

function jump() {
  if (state.mode !== "playing") {
    startGame();
    return;
  }

  const runner = state.runner;
  if (runner.jumps >= 2 || runner.sliding) return;

  runner.vy = runner.jumps === 0 ? -780 : -660;
  runner.jumps += 1;
  playSound("jump");
  burst(runner.x + 20, runner.y + runner.h, "#2fffc8", 10);
}

function slide() {
  if (state.mode !== "playing") return;
  const runner = state.runner;
  if (runner.jumps > 0) return;

  runner.sliding = true;
  runner.slideTime = 0.52;
  playSound("slide");
  burst(runner.x + 24, GROUND - 8, "#ffbf3f", 7);
}

function shootGun() {
  if (state.mode !== "playing" || state.phase !== "boss" || state.gunCooldown > 0) return;

  state.gunCooldown = GUN_COOLDOWN;
  const damage = state.boss.final ? 42 : 34;
  const startX = state.runner.x + state.runner.w + 24;
  const startY = state.runner.y + state.runner.h * 0.45;
  const targetX = state.boss.x + state.boss.w * 0.46;
  const targetY = state.boss.y + state.boss.h * 0.52;
  const dx = targetX - startX;
  const dy = targetY - startY;
  const distance = Math.max(1, Math.hypot(dx, dy));
  state.shots.push({
    x: startX,
    y: startY,
    w: 34,
    h: 10,
    vx: (dx / distance) * 980,
    vy: (dy / distance) * 980,
    damage,
    kind: "gun",
    hit: false,
  });
  playSound("gun");
  syncHud();
  burst(startX, startY, "#f6f7eb", 10);
}

function burst(x, y, color, count) {
  for (let i = 0; i < count; i += 1) {
    state.particles.push({
      x,
      y,
      vx: rand(-160, 120),
      vy: rand(-220, -40),
      life: rand(0.24, 0.58),
      max: 0.58,
      color,
      size: rand(2, 5),
    });
  }
}

function spawnObstacle() {
  const roll = Math.random();
  const kind = roll < 0.42 ? "barrier" : roll < 0.7 ? "groundBeast" : "flyingBeast";
  const width = kind === "barrier" ? rand(38, 60) : rand(46, 66);
  const height = kind === "barrier" ? rand(48, 78) : kind === "groundBeast" ? rand(42, 58) : rand(38, 50);
  const lowFlight = Math.random() < 0.7;
  state.obstacles.push({
    x: W + 40,
    y: kind === "flyingBeast" ? (lowFlight ? GROUND - 112 : GROUND - 210) : GROUND - height,
    w: width,
    h: height,
    kind,
    floatOffset: rand(0, Math.PI * 2),
    passed: false,
  });
}

function spawnCoinLine() {
  const baseY = Math.random() < 0.48 ? GROUND - 150 : GROUND - 250;
  const count = Math.floor(rand(3, 6));
  for (let i = 0; i < count; i += 1) {
    state.pickups.push({
      x: W + 80 + i * 42,
      y: baseY + Math.sin(i) * 12,
      r: 13,
      taken: false,
    });
  }
}

function spawnPowerup() {
  const types = state.lives < state.maxLives ? ["heal", "shield", "magnet", "slow"] : ["shield", "magnet", "slow", "heal"];
  const type = types[Math.floor(rand(0, types.length))];
  state.powerups.push({
    x: state.phase === "boss" ? W - 90 : W + 80,
    y: rand(GROUND - 260, GROUND - 150),
    r: 17,
    type,
    taken: false,
  });
}

function spawnAttackPowerup() {
  const types = ["bolt", "blade", "bomb"];
  const type = types[Math.floor(rand(0, types.length))];
  state.attackPowerups.push({
    x: state.phase === "boss" ? W - 120 : W + 70,
    y: rand(GROUND - 280, GROUND - 130),
    r: type === "bomb" ? 19 : 16,
    type,
    taken: false,
  });
}

function spawnBossAttack() {
  const config = levelConfig(state.level);
  const low = Math.random() < 0.55;
  state.attacks.push({
    x: state.boss.x - 22,
    y: low ? GROUND - 58 : GROUND - 166,
    w: low ? 54 : 42,
    h: low ? 44 : 42,
    kind: low ? "spark" : "orb",
    speed: (low ? rand(420, 520) : rand(360, 460)) + config.attackSpeedBonus,
    floatOffset: rand(0, Math.PI * 2),
  });
}

function triggerBossFlee() {
  state.phase = "flee";
  state.levelTime = 0;
  state.fleeTimer = BOSS_FLEE_DURATION;
  state.spawnTimer = 99;
  state.coinTimer = 99;
  state.powerTimer = 99;
  state.shake = 8;
  state.message = "Boss 要来了";
  playSound("flee");

  if (!state.obstacles.some((obstacle) => obstacle.kind !== "barrier")) {
    for (let i = 0; i < 4; i += 1) {
      const kind = i % 2 === 0 ? "groundBeast" : "flyingBeast";
      const width = kind === "groundBeast" ? 54 : 48;
      const height = kind === "groundBeast" ? 50 : 42;
      state.obstacles.push({
        x: W - 110 - i * 95,
        y: kind === "flyingBeast" ? GROUND - 170 - i * 8 : GROUND - height,
        w: width,
        h: height,
        kind,
        floatOffset: rand(0, Math.PI * 2),
        passed: true,
      });
    }
  }

  for (const obstacle of state.obstacles) {
    if (obstacle.kind === "barrier") {
      obstacle.x = -140;
      burst(obstacle.x + obstacle.w / 2, obstacle.y + obstacle.h / 2, "#ffbf3f", 6);
      continue;
    }
    obstacle.fleeing = true;
    obstacle.vx = rand(640, 980);
    obstacle.vy = obstacle.kind === "flyingBeast" ? rand(-90, -35) : rand(-40, 25);
    obstacle.panic = rand(0, Math.PI * 2);
  }

  burst(W - 140, GROUND - 120, "#ffbf3f", 24);
}

function enterBossFight() {
  state.phase = "boss";
  state.levelTime = 0;
  state.boss = makeBoss(state.level);
  state.obstacles = [];
  state.pickups = [];
  state.powerups = [];
  state.attacks = [];
  state.attackPowerups = [];
  state.bossAttackTimer = 1.1;
  state.attackPowerTimer = 0.45;
  state.powerTimer = 2.4;
  state.shake = 10;
  playSound("boss");
  burst(W - 210, GROUND - 140, "#4cc9f0", 36);
}

function enterNextLevel() {
  state.level += 1;
  state.phase = "run";
  state.levelTime = 0;
  state.distance = 0;
  state.speed = BASE_SPEED + (state.level - 1) * 26;
  state.spawnTimer = 0.65;
  state.coinTimer = 0.8;
  state.powerTimer = 2.2;
  state.boss = makeBoss(state.level);
  state.attacks = [];
  state.attackPowerups = [];
  state.shots = [];
  state.obstacles = [];
  state.pickups = [];
  state.powerups = [];
  playSound("level");
  burst(state.runner.x + state.runner.w, state.runner.y + state.runner.h / 2, "#2fffc8", 34);
}

function update(dt) {
  if (state.mode !== "playing") return;

  const runner = state.runner;
  state.time += dt;
  state.levelTime += dt;
  if (state.phase === "run") state.distance += state.speed * dt;
  if (state.phase === "run") state.speed += 4.4 * dt;
  state.score += dt * (state.speed * 0.08 + state.combo * 4);
  state.spawnTimer -= dt;
  state.coinTimer -= dt;
  state.powerTimer -= dt;
  state.bossAttackTimer -= dt;
  state.attackPowerTimer -= dt;
  state.shake = Math.max(0, state.shake - dt * 16);
  state.shieldTime = Math.max(0, state.shieldTime - dt);
  state.magnetTime = Math.max(0, state.magnetTime - dt);
  state.slowTime = Math.max(0, state.slowTime - dt);
  state.gunCooldown = Math.max(0, state.gunCooldown - dt);
  runner.invincible = Math.max(0, runner.invincible - dt);
  const fieldSpeed = state.speed * (state.slowTime > 0 ? 0.68 : 1);
  const config = levelConfig(state.level);

  if (state.phase === "run" && state.distance >= config.finishDistance) triggerBossFlee();

  if (state.phase === "flee") {
    state.fleeTimer -= dt;
    state.speed = Math.max(BASE_SPEED, state.speed - 48 * dt);
    if (state.fleeTimer <= 0) enterBossFight();
  }

  if (state.phase === "run" && state.spawnTimer <= 0) {
    spawnObstacle();
    state.spawnTimer = rand(1.02, 1.6) * Math.max(0.68, 1.08 - state.level * 0.045 - state.levelTime * 0.003);
  }

  if (state.phase === "run" && state.coinTimer <= 0) {
    spawnCoinLine();
    state.coinTimer = rand(1.15, 1.85);
  }

  if (state.phase === "run" && state.powerTimer <= 0) {
    spawnPowerup();
    state.powerTimer = rand(4.6, 6.8);
  }

  if (state.phase === "boss" && state.bossAttackTimer <= 0) {
    spawnBossAttack();
    state.bossAttackTimer = rand(config.attackMin, config.attackMax);
  }

  if (state.phase === "boss" && state.attackPowerTimer <= 0) {
    spawnAttackPowerup();
    state.attackPowerTimer = rand(config.powerMin, config.powerMax);
  }

  if (state.phase === "boss" && state.powerTimer <= 0) {
    spawnPowerup();
    state.powerTimer = rand(5.4, 7.8);
  }

  runner.vy += 2200 * dt;
  runner.y += runner.vy * dt;

  const targetHeight = runner.sliding ? 48 : 86;
  if (runner.h !== targetHeight) {
    const bottom = runner.y + runner.h;
    runner.h += (targetHeight - runner.h) * Math.min(1, dt * 18);
    runner.y = bottom - runner.h;
  }

  if (runner.y + runner.h >= GROUND) {
    runner.y = GROUND - runner.h;
    runner.vy = 0;
    runner.jumps = 0;
  }

  if (runner.sliding) {
    runner.slideTime -= dt;
    if (runner.slideTime <= 0) runner.sliding = false;
  }

  for (const obstacle of state.obstacles) {
    if (obstacle.fleeing) {
      obstacle.x += obstacle.vx * dt;
      obstacle.y += obstacle.vy * dt + Math.sin(state.time * 16 + obstacle.panic) * 34 * dt;
    } else {
      obstacle.x -= fieldSpeed * dt;
    }
    if (obstacle.kind === "flyingBeast") {
      obstacle.y += Math.sin(state.time * 3.4 + obstacle.floatOffset) * 18 * dt;
    }
    if (!obstacle.fleeing && !obstacle.passed && obstacle.x + obstacle.w < runner.x) {
      obstacle.passed = true;
      state.combo += 1;
      state.score += 28 + state.combo * 2;
    }
    if (!obstacle.fleeing && rectsOverlap(hitBox(runner), obstacle)) {
      if (takeDamage()) {
        obstacle.x = -120;
      }
    }
  }

  for (const pickup of state.pickups) {
    pickup.x -= fieldSpeed * dt;
    if (state.magnetTime > 0) {
      const dx = runner.x + runner.w / 2 - pickup.x;
      const dy = runner.y + runner.h / 2 - pickup.y;
      const distance = Math.hypot(dx, dy);
      if (distance < 260) {
        pickup.x += (dx / Math.max(1, distance)) * 520 * dt;
        pickup.y += (dy / Math.max(1, distance)) * 520 * dt;
      }
    }
    if (!pickup.taken && circleRectOverlap(pickup, hitBox(runner))) {
      pickup.taken = true;
      state.coins += 1;
      state.combo += 1;
      state.score += 80 + state.combo * 5;
      playSound("coin");
      burst(pickup.x, pickup.y, "#ffbf3f", 12);
    }
  }

  for (const powerup of state.powerups) {
    powerup.x -= fieldSpeed * dt;
    powerup.y += Math.sin(state.time * 4 + powerup.x * 0.01) * 10 * dt;
    if (!powerup.taken && circleRectOverlap(powerup, hitBox(runner))) {
      powerup.taken = true;
      applyPowerup(powerup.type);
      state.combo += 2;
      state.score += 140;
      if (powerup.type !== "heal") playSound("power");
      burst(powerup.x, powerup.y, powerColor(powerup.type), 18);
    }
  }

  for (const attackPowerup of state.attackPowerups) {
    attackPowerup.x -= fieldSpeed * 0.72 * dt;
    attackPowerup.y += Math.sin(state.time * 5 + attackPowerup.x * 0.012) * 14 * dt;
    if (!attackPowerup.taken && circleRectOverlap(attackPowerup, hitBox(runner))) {
      attackPowerup.taken = true;
      fireBossShot(attackPowerup.type);
      state.combo += 3;
      state.score += 180;
      playSound("attack");
      burst(attackPowerup.x, attackPowerup.y, attackPowerColor(attackPowerup.type), 20);
    }
  }

  for (const attack of state.attacks) {
    attack.x -= attack.speed * dt;
    if (attack.kind === "orb") {
      attack.y += Math.sin(state.time * 5 + attack.floatOffset) * 28 * dt;
    }
    if (rectsOverlap(hitBox(runner), attack)) {
      if (takeDamage()) {
        attack.x = -120;
      }
    }
  }

  for (const shot of state.shots) {
    shot.x += shot.vx * dt;
    shot.y += shot.vy * dt;
    if (!shot.hit && rectsOverlap(shot, state.boss)) {
      shot.hit = true;
      state.boss.hp = Math.max(0, state.boss.hp - shot.damage);
      state.score += shot.damage * 10;
      state.shake = 5;
      burst(shot.x + shot.w, shot.y + shot.h / 2, attackPowerColor(shot.kind), 18);
      if (state.boss.hp <= 0) {
        state.score += state.boss.final ? 2000 : 900 + state.level * 180;
        playSound("win");
        burst(state.boss.x + state.boss.w / 2, state.boss.y + state.boss.h / 2, "#ffbf3f", 70);
        if (state.level >= TOTAL_LEVELS) {
          state.phase = "won";
          endGame();
        } else {
          enterNextLevel();
        }
      }
    }
  }

  for (const particle of state.particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vy += 760 * dt;
    particle.life -= dt;
  }

  state.obstacles = state.obstacles.filter((o) => o.x + o.w > -80 && o.x < W + 220);
  state.pickups = state.pickups.filter((p) => p.x > -80 && !p.taken);
  state.powerups = state.powerups.filter((p) => p.x > -80 && !p.taken);
  state.attacks = state.attacks.filter((a) => a.x + a.w > -80);
  state.attackPowerups = state.attackPowerups.filter((p) => p.x > -80 && !p.taken);
  state.shots = state.shots.filter((s) => s.x < W + 160 && !s.hit);
  state.particles = state.particles.filter((p) => p.life > 0);

  syncHud();
}

function syncHud() {
  levelEl.textContent = `${state.level}/${TOTAL_LEVELS}`;
  scoreEl.textContent = Math.floor(state.score).toString();
  coinsEl.textContent = state.coins.toString();
  livesEl.textContent = `${state.lives}/${state.maxLives}`;
  speedEl.textContent = `${(state.speed / BASE_SPEED).toFixed(1)}x`;
  powerEl.textContent = activePowerText();
  gunEl.textContent = state.gunCooldown > 0 ? `${Math.ceil(state.gunCooldown)}s` : "READY";
}

function applyPowerup(type) {
  if (type === "heal") {
    state.lives = Math.min(state.maxLives, state.lives + 1);
    playSound("heal");
  }
  if (type === "shield") state.shieldTime = 9;
  if (type === "magnet") state.magnetTime = 8;
  if (type === "slow") state.slowTime = 6;
}

function activePowerText() {
  if (state.phase === "boss") return `B ${Math.ceil(state.boss.hp)}`;
  if (state.phase === "flee") return "逃!";
  if (state.shieldTime > 0) return `盾 ${Math.ceil(state.shieldTime)}`;
  if (state.magnetTime > 0) return `吸 ${Math.ceil(state.magnetTime)}`;
  if (state.slowTime > 0) return `慢 ${Math.ceil(state.slowTime)}`;
  return "-";
}

function takeDamage() {
  const runner = state.runner;
  if (runner.invincible > 0) return true;

  if (state.shieldTime > 0) {
    state.shieldTime = 0;
    runner.invincible = 0.55;
    state.shake = 7;
    state.score += 90;
    playSound("shield");
    burst(runner.x + runner.w, runner.y + runner.h / 2, "#2fffc8", 24);
    return true;
  }

  state.lives -= 1;
  state.combo = 0;
  runner.invincible = 1.35;
  state.shake = 12;
  playSound("hit");
  burst(runner.x + runner.w, runner.y + runner.h / 2, "#4cc9f0", 22);

  if (state.lives <= 0) {
    endGame();
  }

  return true;
}

function fireBossShot(type) {
  const damage = type === "bomb" ? 34 : type === "blade" ? 24 : 18;
  const startX = state.runner.x + state.runner.w;
  const startY = state.runner.y + state.runner.h * 0.42;
  const targetX = state.boss.x + state.boss.w * 0.42;
  const targetY = state.boss.y + state.boss.h * 0.5;
  const dx = targetX - startX;
  const dy = targetY - startY;
  const distance = Math.max(1, Math.hypot(dx, dy));
  const speed = type === "blade" ? 820 : 700;
  state.shots.push({
    x: startX,
    y: startY,
    w: type === "bomb" ? 30 : 24,
    h: type === "bomb" ? 30 : 12,
    vx: (dx / distance) * speed,
    vy: (dy / distance) * speed,
    damage,
    kind: type,
    hit: false,
  });
}

function hitBox(runner) {
  return {
    x: runner.x + 14,
    y: runner.y + 11,
    w: runner.w - 27,
    h: runner.h - 18,
  };
}

function draw() {
  const shakeX = state.shake ? rand(-state.shake, state.shake) : 0;
  const shakeY = state.shake ? rand(-state.shake, state.shake) : 0;

  ctx.save();
  ctx.translate(shakeX, shakeY);
  drawSky();
  drawCity();
  drawFinishGate();
  drawTrack();
  drawPickups();
  drawPowerups();
  drawAttackPowerups();
  drawObstacles();
  drawBoss();
  drawBossAttacks();
  drawShots();
  drawRunner();
  drawParticles();
  drawVignette();
  ctx.restore();
}

function drawSky() {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "#071013");
  grad.addColorStop(0.46, "#10262a");
  grad.addColorStop(1, "#2b111a");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = "rgba(47,255,200,0.10)";
  ctx.lineWidth = 1;
  for (let x = -120; x < W + 120; x += 72) {
    const offset = (state.distance * 0.08) % 72;
    ctx.beginPath();
    ctx.moveTo(x - offset, 0);
    ctx.lineTo(x - offset + 260, H);
    ctx.stroke();
  }

  const sunX = 920 - (state.distance * 0.018) % 240;
  ctx.fillStyle = "rgba(255,191,63,0.16)";
  ctx.beginPath();
  ctx.arc(sunX, 160, 74, 0, Math.PI * 2);
  ctx.fill();
}

function drawCity() {
  drawBuildings(0.18, 390, "#132b30", "rgba(76,201,240,0.32)");
  drawBuildings(0.38, 470, "#0d2024", "rgba(47,255,200,0.28)");
}

function drawBuildings(layerSpeed, baseY, color, windowColor) {
  const offset = (state.distance * layerSpeed) % 190;
  for (let x = -190; x < W + 190; x += 190) {
    const bx = x - offset;
    const h = 90 + ((x * 13) % 180);
    ctx.fillStyle = color;
    ctx.fillRect(bx, baseY - h, 134, h);
    ctx.fillStyle = windowColor;
    for (let yy = baseY - h + 18; yy < baseY - 16; yy += 26) {
      ctx.fillRect(bx + 18, yy, 16, 5);
      ctx.fillRect(bx + 58, yy, 16, 5);
      ctx.fillRect(bx + 98, yy, 16, 5);
    }
  }
}

function drawTrack() {
  ctx.fillStyle = "#081113";
  ctx.fillRect(0, GROUND, W, H - GROUND);

  ctx.fillStyle = "#17272a";
  ctx.beginPath();
  ctx.moveTo(0, GROUND);
  ctx.lineTo(W, GROUND);
  ctx.lineTo(W, GROUND + 56);
  ctx.lineTo(0, GROUND + 86);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "rgba(47,255,200,0.52)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, GROUND + 2);
  ctx.lineTo(W, GROUND + 2);
  ctx.stroke();

  const dashOffset = (state.distance * 0.85) % 92;
  for (let x = -92; x < W + 92; x += 92) {
    ctx.fillStyle = "rgba(246,247,235,0.18)";
    ctx.fillRect(x - dashOffset, GROUND + 44, 48, 5);
  }
}

function drawFinishGate() {
  if (state.phase !== "run") return;

  const gateX = W + 90 - (levelConfig(state.level).finishDistance - state.distance);
  if (gateX < -140 || gateX > W + 140) return;

  ctx.fillStyle = "rgba(47,255,200,0.18)";
  ctx.fillRect(gateX, GROUND - 250, 28, 250);
  ctx.fillRect(gateX + 98, GROUND - 250, 28, 250);
  ctx.fillRect(gateX, GROUND - 250, 126, 24);

  ctx.strokeStyle = "#2fffc8";
  ctx.lineWidth = 4;
  ctx.strokeRect(gateX, GROUND - 250, 126, 250);

  ctx.fillStyle = "#f6f7eb";
  ctx.font = "700 24px Rajdhani, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(`LEVEL ${state.level}`, gateX + 63, GROUND - 298);
  ctx.fillText("FINISH", gateX + 63, GROUND - 270);
}

function drawTinyBolt(x, y, scale = 1) {
  ctx.beginPath();
  ctx.moveTo(x + 5 * scale, y);
  ctx.lineTo(x - 2 * scale, y + 12 * scale);
  ctx.lineTo(x + 4 * scale, y + 12 * scale);
  ctx.lineTo(x - 5 * scale, y + 28 * scale);
  ctx.lineTo(x + 11 * scale, y + 9 * scale);
  ctx.lineTo(x + 4 * scale, y + 9 * scale);
  ctx.closePath();
}

function drawRunner() {
  const r = state.runner;
  const stride = Math.sin(state.time * 18) * 8;
  const blink = r.invincible > 0 && Math.floor(state.time * 18) % 2 === 0;

  ctx.save();
  ctx.translate(r.x, r.y);
  if (blink) ctx.globalAlpha = 0.48;

  ctx.fillStyle = "rgba(47,255,200,0.24)";
  ctx.beginPath();
  ctx.ellipse(30, r.h + 11, 48, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#11181b";
  roundedRect(17, 36, 25, r.h - 34, 8);
  ctx.fill();

  ctx.fillStyle = "#ff4f6d";
  roundedRect(11, 40, 37, 31, 7);
  ctx.fill();

  ctx.fillStyle = "#2fffc8";
  roundedRect(14, 44, 30, 8, 3);
  ctx.fill();

  ctx.fillStyle = "#f6f7eb";
  roundedRect(13, 8, 32, 31, 8);
  ctx.fill();

  ctx.fillStyle = "#071013";
  roundedRect(12, 5, 36, 15, 7);
  ctx.fill();
  ctx.fillRect(8, 15, 15, 10);
  ctx.fillRect(31, 4, 20, 8);

  ctx.fillStyle = "#ffbf3f";
  roundedRect(19, 21, 24, 9, 4);
  ctx.fill();
  ctx.fillStyle = "#071013";
  ctx.fillRect(31, 23, 9, 3);

  ctx.strokeStyle = "#071013";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(27, 33);
  ctx.lineTo(36, 33);
  ctx.stroke();

  ctx.strokeStyle = "#2fffc8";
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(22, r.h - 26);
  ctx.lineTo(11 + stride, r.h + 4);
  ctx.moveTo(38, r.h - 24);
  ctx.lineTo(56 - stride, r.h + 4);
  ctx.moveTo(15, 54);
  ctx.lineTo(1 - stride * 0.4, 70);
  ctx.moveTo(42, 54);
  ctx.lineTo(62 + stride * 0.45, 67);
  ctx.stroke();

  ctx.fillStyle = "#f6f7eb";
  roundedRect(46, 56, 36, 8, 2);
  ctx.fill();
  ctx.fillStyle = "#071013";
  ctx.fillRect(76, 58, 13, 4);
  ctx.fillStyle = "#ffbf3f";
  ctx.fillRect(62, 53, 8, 4);

  ctx.fillStyle = "#4cc9f0";
  drawTinyBolt(30, 46, 0.62);
  ctx.fill();

  if (state.shieldTime > 0) {
    ctx.strokeStyle = "rgba(47,255,200,0.72)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(28, r.h / 2 + 8, 42, r.h / 2 + 18, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (r.invincible > 0 && state.shieldTime <= 0) {
    ctx.strokeStyle = "rgba(246,247,235,0.38)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(30, r.h / 2 + 8, 37, r.h / 2 + 15, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

function drawObstacles() {
  for (const obstacle of state.obstacles) {
    if (obstacle.kind === "barrier") {
      ctx.fillStyle = "#ffbf3f";
      roundedRect(obstacle.x, obstacle.y, obstacle.w, obstacle.h, 5);
      ctx.fill();
      ctx.fillStyle = "rgba(7,16,19,0.44)";
      for (let y = obstacle.y + 12; y < obstacle.y + obstacle.h - 8; y += 18) {
        ctx.fillRect(obstacle.x + 8, y, obstacle.w - 16, 5);
      }
    } else if (obstacle.kind === "groundBeast") {
      drawMonster(obstacle, false);
    } else {
      drawMonster(obstacle, true);
      ctx.strokeStyle = "rgba(76,201,240,0.35)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(obstacle.x + obstacle.w / 2, obstacle.y + obstacle.h + 6);
      ctx.lineTo(obstacle.x + obstacle.w / 2, obstacle.y + obstacle.h + 42);
      ctx.stroke();
    }
  }
}

function drawBoss() {
  if (state.phase !== "boss" && state.phase !== "won") return;

  const boss = state.boss;
  const bob = Math.sin(state.time * 2.4) * 8;
  const x = boss.x;
  const y = boss.y + bob;

  ctx.fillStyle = "rgba(76,201,240,0.18)";
  ctx.beginPath();
  ctx.ellipse(x + boss.w / 2, GROUND + 18, 82, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = boss.final ? "#3b2430" : "#24363a";
  roundedRect(x, y, boss.w, boss.h, 16);
  ctx.fill();

  ctx.fillStyle = boss.final ? "#ffbf3f" : "#4cc9f0";
  roundedRect(x + 18, y + 18, boss.w - 36, 44, 10);
  ctx.fill();

  ctx.fillStyle = "#071013";
  ctx.beginPath();
  ctx.arc(x + 46, y + 40, 8, 0, Math.PI * 2);
  ctx.arc(x + 86, y + 40, 8, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = boss.final ? "#ff4f6d" : "#ffbf3f";
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x + 8, y + 78);
  ctx.lineTo(x - 22, y + 116);
  ctx.moveTo(x + boss.w - 8, y + 78);
  ctx.lineTo(x + boss.w + 24, y + 112);
  ctx.stroke();

  if (boss.final) {
    ctx.strokeStyle = "#4cc9f0";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x + 32, y - 4);
    ctx.lineTo(x + 18, y - 36);
    ctx.moveTo(x + boss.w - 32, y - 4);
    ctx.lineTo(x + boss.w - 18, y - 36);
    ctx.stroke();
  }

  ctx.fillStyle = "rgba(7,16,19,0.72)";
  roundedRect(x - 12, y - 28, boss.w + 24, 14, 7);
  ctx.fill();
  ctx.fillStyle = "#ffbf3f";
  roundedRect(x - 10, y - 26, (boss.w + 20) * (boss.hp / boss.maxHp), 10, 5);
  ctx.fill();
}

function drawBossAttacks() {
  for (const attack of state.attacks) {
    if (attack.kind === "spark") {
      ctx.fillStyle = "#4cc9f0";
      roundedRect(attack.x, attack.y, attack.w, attack.h, 8);
      ctx.fill();
      ctx.fillStyle = "rgba(7,16,19,0.5)";
      ctx.fillRect(attack.x + 8, attack.y + 17, attack.w - 16, 7);
    } else {
      ctx.fillStyle = "#f6f7eb";
      ctx.beginPath();
      ctx.arc(attack.x + attack.w / 2, attack.y + attack.h / 2, attack.w / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#4cc9f0";
      ctx.lineWidth = 4;
      ctx.stroke();
    }
  }
}

function drawShots() {
  for (const shot of state.shots) {
    ctx.fillStyle = attackPowerColor(shot.kind);
    if (shot.kind === "bomb") {
      ctx.beginPath();
      ctx.arc(shot.x + shot.w / 2, shot.y + shot.h / 2, shot.w / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      roundedRect(shot.x, shot.y, shot.w, shot.h, 6);
      ctx.fill();
    }
    ctx.fillStyle = "rgba(246,247,235,0.42)";
    ctx.fillRect(shot.x - 28, shot.y + shot.h / 2 - 2, 24, 4);
  }
}

function drawMonster(monster, flying) {
  const bob = flying ? Math.sin(state.time * 8 + monster.floatOffset) * 3 : 0;
  const x = monster.x;
  const y = monster.y + bob;
  ctx.fillStyle = flying ? "#4cc9f0" : "#7ad66d";
  roundedRect(x, y, monster.w, monster.h, 10);
  ctx.fill();

  ctx.fillStyle = "#071013";
  ctx.beginPath();
  ctx.arc(x + monster.w * 0.34, y + monster.h * 0.36, 4, 0, Math.PI * 2);
  ctx.arc(x + monster.w * 0.68, y + monster.h * 0.36, 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#071013";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x + monster.w * 0.28, y + monster.h * 0.68);
  ctx.lineTo(x + monster.w * 0.72, y + monster.h * 0.68);
  ctx.stroke();

  if (!flying) {
    ctx.strokeStyle = "#2fffc8";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x + 10, y + monster.h);
    ctx.lineTo(x + 4, y + monster.h + 10);
    ctx.moveTo(x + monster.w - 10, y + monster.h);
    ctx.lineTo(x + monster.w - 2, y + monster.h + 10);
    ctx.stroke();
  }
}

function drawPickups() {
  for (const pickup of state.pickups) {
    ctx.save();
    ctx.translate(pickup.x, pickup.y);
    ctx.rotate(state.time * 5);
    ctx.fillStyle = "#ffbf3f";
    ctx.beginPath();
    ctx.ellipse(0, 0, pickup.r * 0.72, pickup.r, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(246,247,235,0.78)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
}

function drawPowerups() {
  for (const powerup of state.powerups) {
    ctx.save();
    ctx.translate(powerup.x, powerup.y);
    ctx.rotate(Math.sin(state.time * 3) * 0.18);
    ctx.fillStyle = powerColor(powerup.type);
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const angle = (Math.PI * 2 * i) / 6;
      const radius = i % 2 === 0 ? powerup.r : powerup.r * 0.72;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(246,247,235,0.82)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#071013";
    ctx.font = "700 15px Rajdhani, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(powerLabel(powerup.type), 0, 1);
    ctx.restore();
  }
}

function drawAttackPowerups() {
  for (const powerup of state.attackPowerups) {
    ctx.save();
    ctx.translate(powerup.x, powerup.y);
    ctx.rotate(state.time * 3);
    ctx.fillStyle = attackPowerColor(powerup.type);
    ctx.beginPath();
    ctx.moveTo(0, -powerup.r);
    ctx.lineTo(powerup.r * 0.78, -powerup.r * 0.12);
    ctx.lineTo(powerup.r * 0.34, powerup.r);
    ctx.lineTo(-powerup.r * 0.34, powerup.r);
    ctx.lineTo(-powerup.r * 0.78, -powerup.r * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(246,247,235,0.88)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#071013";
    ctx.font = "700 14px Rajdhani, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(attackPowerLabel(powerup.type), 0, 1);
    ctx.restore();
  }
}

function powerColor(type) {
  if (type === "heal") return "#ff4f6d";
  if (type === "shield") return "#2fffc8";
  if (type === "magnet") return "#ffbf3f";
  return "#4cc9f0";
}

function powerLabel(type) {
  if (type === "heal") return "+";
  if (type === "shield") return "S";
  if (type === "magnet") return "M";
  return "T";
}

function attackPowerColor(type) {
  if (type === "gun") return "#f6f7eb";
  if (type === "bolt") return "#f6f7eb";
  if (type === "blade") return "#2fffc8";
  return "#ffbf3f";
}

function attackPowerLabel(type) {
  if (type === "bolt") return "L";
  if (type === "blade") return "X";
  return "B";
}

function drawParticles() {
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, p.size, p.size);
    ctx.globalAlpha = 1;
  }
}

function drawVignette() {
  const grad = ctx.createRadialGradient(W / 2, H / 2, 120, W / 2, H / 2, 760);
  grad.addColorStop(0, "rgba(0,0,0,0)");
  grad.addColorStop(1, "rgba(0,0,0,0.44)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
}

function roundedRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function circleRectOverlap(circle, rect) {
  const nearestX = clamp(circle.x, rect.x, rect.x + rect.w);
  const nearestY = clamp(circle.y, rect.y, rect.y + rect.h);
  const dx = circle.x - nearestX;
  const dy = circle.y - nearestY;
  return dx * dx + dy * dy < circle.r * circle.r;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function rand(min, max) {
  return Math.random() * (max - min) + min;
}

function loop(now) {
  const dt = Math.min(0.033, (now - lastTime) / 1000 || 0);
  lastTime = now;
  update(dt);
  draw();
  animationId = requestAnimationFrame(loop);
}

window.addEventListener("keydown", (event) => {
  if (event.code === "Space" || event.code === "ArrowUp" || event.code === "KeyW") {
    event.preventDefault();
    if (!keys.has(event.code)) jump();
  }
  if (event.code === "ArrowDown" || event.code === "KeyS") {
    event.preventDefault();
    if (!keys.has(event.code)) slide();
  }
  if (event.code === "KeyF" || event.code === "Enter") {
    event.preventDefault();
    if (!keys.has(event.code)) shootGun();
  }
  keys.add(event.code);
});

window.addEventListener("keyup", (event) => keys.delete(event.code));

canvas.addEventListener("pointerdown", jump);
startBtn.addEventListener("click", startGame);
jumpBtn.addEventListener("click", jump);
slideBtn.addEventListener("click", slide);
shootBtn.addEventListener("click", shootGun);

resetGame();
draw();
