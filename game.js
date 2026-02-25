// ============================================================
//  하늘의 전사 - Sky Shooter Game
//  Vanilla JS + Canvas 2D
// ============================================================

const canvas  = document.getElementById('gameCanvas');
const ctx     = canvas.getContext('2d');

// ── 화면 크기 설정 ──────────────────────────────────────────
function resizeCanvas() {
  canvas.width  = Math.min(window.innerWidth, 520);
  canvas.height = window.innerHeight - 54;
}
resizeCanvas();
window.addEventListener('resize', () => { resizeCanvas(); });

// ── 상수 ─────────────────────────────────────────────────────
const W = () => canvas.width;
const H = () => canvas.height;

// ── 게임 상태 ────────────────────────────────────────────────
let state = 'start';   // start | playing | paused | gameover
let score = 0;
let highScore = parseInt(localStorage.getItem('skyHighScore') || '0');
let level = 1;
let lives = 3;
let bombs = 3;
let frameCount = 0;
let enemySpawnRate = 90;

// ── 키 입력 ──────────────────────────────────────────────────
const keys = {};
document.addEventListener('keydown', e => {
  keys[e.code] = true;

  if (e.code === 'KeyP' && state === 'playing')  togglePause();
  if (e.code === 'KeyP' && state === 'paused')   togglePause();
  if (e.code === 'Space') e.preventDefault();

  // 폭탄 사용 (B키)
  if (e.code === 'KeyB' && state === 'playing' && bombs > 0) useBomb();
});
document.addEventListener('keyup', e => { keys[e.code] = false; });

// ── 오브젝트 풀 ──────────────────────────────────────────────
let player, bullets, enemies, enemyBullets, particles, stars, powerUps;

// ── 별 배경 ──────────────────────────────────────────────────
function createStars() {
  stars = Array.from({ length: 120 }, () => ({
    x: Math.random() * W(),
    y: Math.random() * H(),
    r: Math.random() * 1.5 + 0.3,
    speed: Math.random() * 0.8 + 0.2,
    alpha: Math.random() * 0.8 + 0.2,
  }));
}

// ── 플레이어 ─────────────────────────────────────────────────
function createPlayer() {
  return {
    x: W() / 2,
    y: H() - 100,
    w: 36, h: 36,
    speed: 5,
    shootCooldown: 0,
    shootInterval: 12,
    invincible: 0,
    trail: [],
  };
}

// ── 적 생성 ──────────────────────────────────────────────────
const ENEMY_TYPES = [
  { color: '#ff4444', hp: 1, speed: 1.8, score: 10, size: 28, shoot: false },
  { color: '#ff9900', hp: 2, speed: 1.2, score: 20, size: 34, shoot: true,  shootInterval: 120 },
  { color: '#cc00ff', hp: 3, speed: 0.9, score: 40, size: 42, shoot: true,  shootInterval: 80  },
  { color: '#00ffcc', hp: 5, speed: 0.6, score: 80, size: 52, shoot: true,  shootInterval: 60  },
];

function spawnEnemy() {
  const t = level >= 4 ? ENEMY_TYPES[3]
          : level >= 3 ? ENEMY_TYPES[Math.floor(Math.random() * 3)]
          : level >= 2 ? ENEMY_TYPES[Math.floor(Math.random() * 2)]
          : ENEMY_TYPES[0];

  const type = { ...t };
  const margin = type.size;

  let pattern = Math.random();
  enemies.push({
    x: margin + Math.random() * (W() - margin * 2),
    y: -type.size,
    w: type.size, h: type.size,
    hp: type.hp, maxHp: type.hp,
    speed: type.speed + (level - 1) * 0.15,
    color: type.color,
    scoreVal: type.score * level,
    shoot: type.shoot,
    shootTimer: Math.random() * (type.shootInterval || 120),
    shootInterval: type.shootInterval || 120,
    dx: pattern < 0.3 ? (Math.random() > 0.5 ? 1 : -1) * 0.8 : 0,
    wobble: pattern < 0.3 ? 0 : 0,
    wobbleAmp: 1.2,
    angle: 0,
  });
}

// ── 파워업 생성 ───────────────────────────────────────────────
function spawnPowerUp(x, y) {
  if (Math.random() > 0.18) return;
  const types = ['heart', 'bomb', 'rapid'];
  powerUps.push({
    x, y,
    type: types[Math.floor(Math.random() * types.length)],
    vy: 1.2,
    r: 14,
    age: 0,
  });
}

// ── 총알 발사 ────────────────────────────────────────────────
function playerShoot() {
  const spread = level >= 3 ? [-6, 0, 6] : level >= 2 ? [-5, 5] : [0];
  spread.forEach(dx => {
    bullets.push({
      x: player.x + dx, y: player.y - player.h / 2,
      w: 4, h: 14,
      vy: -12,
      color: '#00cfff',
    });
  });
}

function enemyShoot(enemy) {
  const dx = player.x - enemy.x;
  const dy = player.y - enemy.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  enemyBullets.push({
    x: enemy.x, y: enemy.y + enemy.h / 2,
    w: 6, h: 6,
    vx: (dx / dist) * 3.5,
    vy: (dy / dist) * 3.5,
    color: enemy.color,
  });
}

// ── 파티클 폭발 ──────────────────────────────────────────────
function explode(x, y, color, count = 16) {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
    const speed = Math.random() * 4 + 1;
    particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      r: Math.random() * 5 + 2,
      color,
      alpha: 1,
      decay: Math.random() * 0.025 + 0.015,
    });
  }
}

// ── 충돌 감지 ────────────────────────────────────────────────
function rectsOverlap(a, b) {
  return (
    Math.abs(a.x - b.x) < (a.w + b.w) / 2 &&
    Math.abs(a.y - b.y) < (a.h + b.h) / 2
  );
}

function circleRect(cx, cy, cr, rx, ry, rw, rh) {
  return (
    cx > rx - rw / 2 - cr && cx < rx + rw / 2 + cr &&
    cy > ry - rh / 2 - cr && cy < ry + rh / 2 + cr
  );
}

// ── 폭탄 사용 ────────────────────────────────────────────────
function useBomb() {
  bombs--;
  updateHUD();
  enemies.forEach(e => {
    explode(e.x, e.y, e.color, 20);
    score += e.scoreVal;
  });
  enemies = [];
  enemyBullets = [];
  updateHUD();
  screenShake(12);
}

// ── 화면 흔들기 ──────────────────────────────────────────────
let shakeFrames = 0, shakeAmt = 0;
function screenShake(amt) {
  shakeFrames = 12;
  shakeAmt = amt;
}

// ── HUD 업데이트 ─────────────────────────────────────────────
function updateHUD() {
  document.getElementById('livesDisplay').textContent = lives;
  document.getElementById('scoreDisplay').textContent = score;
  document.getElementById('levelDisplay').textContent = level;
  document.getElementById('bombDisplay').textContent = bombs;
}

// ── 게임 초기화 ──────────────────────────────────────────────
function initGame() {
  score = 0; level = 1; lives = 3; bombs = 3; frameCount = 0;
  enemySpawnRate = 90;
  player = createPlayer();
  bullets = []; enemies = []; enemyBullets = [];
  particles = []; powerUps = [];
  createStars();
  updateHUD();
}

// ── 메인 루프 ────────────────────────────────────────────────
function gameLoop() {
  requestAnimationFrame(gameLoop);
  if (state !== 'playing') return;

  frameCount++;

  // 레벨 업
  const newLevel = Math.floor(score / 300) + 1;
  if (newLevel !== level) {
    level = newLevel;
    enemySpawnRate = Math.max(30, 90 - (level - 1) * 10);
    updateHUD();
  }

  // 적 스폰
  if (frameCount % enemySpawnRate === 0) spawnEnemy();

  update();
  draw();
}

// ── 업데이트 ─────────────────────────────────────────────────
function update() {
  movePlayer();
  moveBullets();
  moveEnemies();
  moveEnemyBullets();
  moveParticles();
  movePowerUps();
  checkCollisions();
  if (shakeFrames > 0) shakeFrames--;
}

function movePlayer() {
  const spd = player.speed;

  if (keys['ArrowLeft']  || keys['KeyA']) player.x -= spd;
  if (keys['ArrowRight'] || keys['KeyD']) player.x += spd;
  if (keys['ArrowUp']    || keys['KeyW']) player.y -= spd;
  if (keys['ArrowDown']  || keys['KeyS']) player.y += spd;

  player.x = Math.max(player.w / 2, Math.min(W() - player.w / 2, player.x));
  player.y = Math.max(54 + player.h / 2, Math.min(H() + 54 - player.h / 2, player.y));

  // 슈팅
  if (player.shootCooldown > 0) player.shootCooldown--;
  if ((keys['Space'] || keys['KeyZ']) && player.shootCooldown === 0) {
    playerShoot();
    player.shootCooldown = Math.max(6, player.shootInterval - (level - 1) * 2);
  }

  if (player.invincible > 0) player.invincible--;

  // 트레일
  player.trail.unshift({ x: player.x, y: player.y });
  if (player.trail.length > 10) player.trail.pop();
}

function moveBullets() {
  bullets = bullets.filter(b => {
    b.y += b.vy;
    return b.y > -b.h;
  });
}

function moveEnemies() {
  enemies = enemies.filter(e => {
    e.y += e.speed;
    e.x += e.dx;
    e.angle += 0.04;

    if (e.x < e.w / 2 || e.x > W() - e.w / 2) e.dx *= -1;

    // 적 총알
    if (e.shoot) {
      e.shootTimer--;
      if (e.shootTimer <= 0) {
        enemyShoot(e);
        e.shootTimer = e.shootInterval;
      }
    }
    return e.y < H() + e.h + 60;
  });
}

function moveEnemyBullets() {
  enemyBullets = enemyBullets.filter(b => {
    b.x += b.vx;
    b.y += b.vy;
    return b.y < H() + 20 && b.y > -20 && b.x > -20 && b.x < W() + 20;
  });
}

function moveParticles() {
  particles = particles.filter(p => {
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.08;
    p.alpha -= p.decay;
    p.r *= 0.97;
    return p.alpha > 0;
  });
}

function movePowerUps() {
  powerUps = powerUps.filter(p => {
    p.y += p.vy;
    p.age++;
    return p.y < H() + 30;
  });
}

function checkCollisions() {
  // 플레이어 총알 vs 적
  bullets.forEach(b => {
    enemies.forEach(e => {
      if (!b.dead && rectsOverlap(
        { x: b.x, y: b.y, w: b.w, h: b.h },
        { x: e.x, y: e.y, w: e.w, h: e.h }
      )) {
        b.dead = true;
        e.hp--;
        explode(b.x, b.y, '#ffffff', 5);
        if (e.hp <= 0) {
          explode(e.x, e.y, e.color, 20);
          score += e.scoreVal;
          spawnPowerUp(e.x, e.y);
          e.dead = true;
          updateHUD();
        }
      }
    });
  });
  bullets      = bullets.filter(b => !b.dead);
  enemies      = enemies.filter(e => !e.dead);

  // 적 총알 vs 플레이어
  if (player.invincible === 0) {
    enemyBullets = enemyBullets.filter(b => {
      if (circleRect(b.x, b.y, b.w / 2, player.x, player.y, player.w - 8, player.h - 8)) {
        hitPlayer();
        return false;
      }
      return true;
    });
  }

  // 적 vs 플레이어
  if (player.invincible === 0) {
    enemies.forEach(e => {
      if (rectsOverlap(
        { x: e.x, y: e.y, w: e.w - 6, h: e.h - 6 },
        { x: player.x, y: player.y, w: player.w - 8, h: player.h - 8 }
      )) {
        explode(e.x, e.y, e.color, 20);
        e.dead = true;
        hitPlayer();
      }
    });
    enemies = enemies.filter(e => !e.dead);
  }

  // 플레이어 vs 파워업
  powerUps = powerUps.filter(p => {
    if (circleRect(p.x, p.y, p.r, player.x, player.y, player.w, player.h)) {
      applyPowerUp(p.type);
      explode(p.x, p.y, '#ffd700', 14);
      return false;
    }
    return true;
  });
}

function hitPlayer() {
  lives--;
  player.invincible = 120;
  screenShake(8);
  explode(player.x, player.y, '#ff6666', 16);
  updateHUD();

  if (lives <= 0) gameOver();
}

function applyPowerUp(type) {
  if (type === 'heart') { lives = Math.min(lives + 1, 5); }
  else if (type === 'bomb')  { bombs = Math.min(bombs + 1, 9); }
  else if (type === 'rapid') { player.shootInterval = Math.max(4, player.shootInterval - 2); }
  updateHUD();
}

// ── 그리기 ───────────────────────────────────────────────────
function draw() {
  // 화면 흔들기
  ctx.save();
  if (shakeFrames > 0) {
    ctx.translate(
      (Math.random() - 0.5) * shakeAmt,
      (Math.random() - 0.5) * shakeAmt
    );
  }

  // 배경
  ctx.fillStyle = '#06061a';
  ctx.fillRect(0, 0, W(), H());

  drawStars();
  drawPowerUps();
  drawParticles();
  drawEnemies();
  drawBullets();
  drawEnemyBullets();
  drawPlayer();

  ctx.restore();
}

function drawStars() {
  stars.forEach(s => {
    s.y += s.speed;
    if (s.y > H()) { s.y = 0; s.x = Math.random() * W(); }
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(200,220,255,${s.alpha})`;
    ctx.fill();
  });
}

function drawPlayer() {
  // 트레일
  player.trail.forEach((t, i) => {
    const alpha = (1 - i / player.trail.length) * 0.3;
    ctx.beginPath();
    ctx.arc(t.x, t.y + player.h / 2, 4 - i * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(0,180,255,${alpha})`;
    ctx.fill();
  });

  if (player.invincible > 0 && Math.floor(player.invincible / 6) % 2 === 0) return;

  const px = player.x, py = player.y;
  const hw = player.w / 2, hh = player.h / 2;

  // 엔진 화염
  const grad = ctx.createLinearGradient(px, py + hh, px, py + hh + 18);
  grad.addColorStop(0, 'rgba(255,180,0,0.9)');
  grad.addColorStop(0.5, 'rgba(255,80,0,0.6)');
  grad.addColorStop(1, 'rgba(255,40,0,0)');
  ctx.beginPath();
  ctx.moveTo(px - 6, py + hh);
  ctx.lineTo(px, py + hh + 14 + Math.sin(frameCount * 0.3) * 4);
  ctx.lineTo(px + 6, py + hh);
  ctx.fillStyle = grad;
  ctx.fill();

  // 비행기 몸체
  ctx.save();
  ctx.translate(px, py);

  // 날개
  ctx.beginPath();
  ctx.moveTo(0, 6);
  ctx.lineTo(-hw - 4, hh);
  ctx.lineTo(-hw + 4, hh);
  ctx.lineTo(0, 2);
  ctx.lineTo(hw - 4, hh);
  ctx.lineTo(hw + 4, hh);
  ctx.closePath();
  ctx.fillStyle = '#1188ff';
  ctx.fill();

  // 기체
  ctx.beginPath();
  ctx.moveTo(0, -hh);
  ctx.lineTo(-10, hh - 4);
  ctx.lineTo(10, hh - 4);
  ctx.closePath();
  const bodyGrad = ctx.createLinearGradient(-10, -hh, 10, hh);
  bodyGrad.addColorStop(0, '#00cfff');
  bodyGrad.addColorStop(1, '#0055cc');
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // 조종석
  ctx.beginPath();
  ctx.arc(0, -4, 6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(150,230,255,0.7)';
  ctx.fill();

  ctx.restore();
}

function drawBullets() {
  bullets.forEach(b => {
    const grad = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    grad.addColorStop(0, '#00ffff');
    grad.addColorStop(1, 'rgba(0,100,255,0.2)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, 3);
    ctx.fill();
  });
}

function drawEnemies() {
  enemies.forEach(e => {
    ctx.save();
    ctx.translate(e.x, e.y);

    // HP 바
    const barW = e.w + 8;
    ctx.fillStyle = '#333';
    ctx.fillRect(-barW / 2, -e.h / 2 - 8, barW, 4);
    ctx.fillStyle = e.hp / e.maxHp > 0.5 ? '#44ff44' : '#ff4444';
    ctx.fillRect(-barW / 2, -e.h / 2 - 8, barW * (e.hp / e.maxHp), 4);

    // 적 비행기 (아래를 향함)
    ctx.rotate(Math.PI);
    const hw = e.w / 2, hh = e.h / 2;

    // 날개
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.lineTo(-hw - 4, hh);
    ctx.lineTo(-hw + 4, hh);
    ctx.lineTo(0, 0);
    ctx.lineTo(hw - 4, hh);
    ctx.lineTo(hw + 4, hh);
    ctx.closePath();
    ctx.fillStyle = e.color + 'aa';
    ctx.fill();

    // 기체
    ctx.beginPath();
    ctx.moveTo(0, -hh);
    ctx.lineTo(-e.w * 0.3, hh - 4);
    ctx.lineTo(e.w * 0.3, hh - 4);
    ctx.closePath();
    ctx.fillStyle = e.color;
    ctx.fill();

    ctx.restore();
  });
}

function drawEnemyBullets() {
  enemyBullets.forEach(b => {
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.w / 2, 0, Math.PI * 2);
    const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.w);
    g.addColorStop(0, '#fff');
    g.addColorStop(0.5, b.color);
    g.addColorStop(1, 'transparent');
    ctx.fillStyle = g;
    ctx.fill();
  });
}

function drawParticles() {
  particles.forEach(p => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(0, p.r), 0, Math.PI * 2);
    ctx.fillStyle = p.color + Math.floor(p.alpha * 255).toString(16).padStart(2, '0');
    ctx.fill();
  });
}

function drawPowerUps() {
  powerUps.forEach(p => {
    const pulse = Math.sin(p.age * 0.1) * 2;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.beginPath();
    ctx.arc(0, 0, p.r + pulse, 0, Math.PI * 2);

    let color = '#ffd700';
    let icon  = '❤️';
    if (p.type === 'bomb')  { color = '#ff6600'; icon = '💣'; }
    if (p.type === 'rapid') { color = '#00ffcc'; icon = '⚡'; }

    ctx.fillStyle = color + '33';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = `${p.r + 2}px serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(icon, 0, 1);
    ctx.restore();
  });
}

// ── 게임 오버 ────────────────────────────────────────────────
function gameOver() {
  state = 'gameover';

  if (score > highScore) {
    highScore = score;
    localStorage.setItem('skyHighScore', highScore);
  }

  document.getElementById('finalScore').textContent    = score;
  document.getElementById('finalHighScore').textContent = highScore;
  document.getElementById('finalLevel').textContent    = level;

  document.getElementById('gameScreen').classList.add('hidden');
  document.getElementById('gameOverScreen').classList.remove('hidden');
}

// ── 일시정지 ─────────────────────────────────────────────────
function togglePause() {
  if (state === 'playing') {
    state = 'paused';
    document.getElementById('pauseOverlay').classList.remove('hidden');
  } else if (state === 'paused') {
    state = 'playing';
    document.getElementById('pauseOverlay').classList.add('hidden');
  }
}

// ── 화면 전환 ────────────────────────────────────────────────
function showScreen(id) {
  ['startScreen', 'gameScreen', 'gameOverScreen'].forEach(s => {
    document.getElementById(s).classList.add('hidden');
  });
  document.getElementById(id).classList.remove('hidden');
}

function startGame() {
  initGame();
  showScreen('gameScreen');
  state = 'playing';
}

// ── 버튼 이벤트 ──────────────────────────────────────────────
document.getElementById('startBtn').addEventListener('click', startGame);
document.getElementById('retryBtn').addEventListener('click', startGame);
document.getElementById('menuBtn').addEventListener('click', () => {
  state = 'start';
  showScreen('startScreen');
  document.getElementById('highScoreDisplay').textContent = highScore;
});
document.getElementById('quitBtn').addEventListener('click', () => {
  state = 'start';
  document.getElementById('pauseOverlay').classList.add('hidden');
  showScreen('startScreen');
  document.getElementById('highScoreDisplay').textContent = highScore;
});
document.getElementById('resumeBtn').addEventListener('click', togglePause);
document.getElementById('helpBtn').addEventListener('click', () => {
  document.getElementById('helpBox').classList.toggle('hidden');
});

// 터치 조작 (모바일)
let touchStartX = 0, touchStartY = 0;
canvas.addEventListener('touchstart', e => {
  touchStartX = e.touches[0].clientX;
  touchStartY = e.touches[0].clientY;
  keys['Space'] = true;
}, { passive: true });
canvas.addEventListener('touchend', () => { keys['Space'] = false; }, { passive: true });
canvas.addEventListener('touchmove', e => {
  const dx = e.touches[0].clientX - touchStartX;
  const dy = e.touches[0].clientY - touchStartY;
  touchStartX = e.touches[0].clientX;
  touchStartY = e.touches[0].clientY;
  if (player) {
    player.x += dx * 1.2;
    player.y += dy * 1.2;
  }
}, { passive: true });

// ── 시작 ─────────────────────────────────────────────────────
document.getElementById('highScoreDisplay').textContent = highScore;
createStars();
gameLoop();
