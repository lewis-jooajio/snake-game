import { useRef, useEffect, useState } from 'react';
import styles from './SnakeGame.module.css';

const COLS = 26, ROWS = 26, CELL = 26;
const W = COLS * CELL, H = ROWS * CELL;
const TODAY = new Date().toISOString().slice(0, 10);
const RANK_KEY = `jio_snake_${TODAY}`;

function loadRankings() {
  try { return JSON.parse(localStorage.getItem(RANK_KEY) || '[]'); }
  catch { return []; }
}

function saveRankingEntry(name, score, level) {
  const updated = [...loadRankings(), { name, score, level }]
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  localStorage.setItem(RANK_KEY, JSON.stringify(updated));
  return updated;
}

function snkSpd(l) { return Math.max(110, 220 - l * 14); }
function aplSpd(l) { return 0.5 + (l - 1) * 0.28; }
function maxApl(l) { return 15 * l; }
function spwnMs(l) { return Math.max(1800, 5500 - l * 380); }

function rRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

const MEDALS = ['🥇', '🥈', '🥉'];

export default function SnakeGame() {
  const canvasRef = useRef(null);
  const actRef = useRef({});
  const rafRef = useRef(null);
  const nameInputRef = useRef(null);
  const [ui, setUi] = useState({ score: 0, lives: 3, level: 1, state: 'idle' });
  const [rankings, setRankings] = useState(loadRankings);
  const [nameInput, setNameInput] = useState('');
  const [nameSaved, setNameSaved] = useState(false);

  const isQualified = ui.state === 'gameover' &&
    (rankings.length < 3 || ui.score >= (rankings[rankings.length - 1]?.score ?? 0));

  useEffect(() => {
    if (isQualified && !nameSaved) {
      setTimeout(() => nameInputRef.current?.focus(), 50);
    }
  }, [isQualified, nameSaved]);

  function handleSubmitName(e) {
    e?.preventDefault();
    const name = nameInput.trim() || '익명';
    const updated = saveRankingEntry(name, ui.score, ui.level);
    setRankings(updated);
    setNameSaved(true);
  }

  useEffect(() => {
    const s = {
      snake: [], dir: { x: 1, y: 0 }, nextDir: { x: 1, y: 0 },
      apples: [], appleId: 0, grow: 0,
      score: 0, lives: 3, level: 1,
      gameTime: 0, snkTimer: 0, spwnTimer: 0, lastTs: 0,
      state: 'idle',
      invincible: false, invincibleEnd: 0,
      deathFlash: 0, levelFlash: 0,
      popups: [],
      boosting: false,
      snakeHue: 120, poisonTimer: 0, pineappleTimer: 0, wasReviving: false,
    };

    function spawnApple(type = 'apple') {
      const h = s.snake[0];
      const hx = h ? h.x * CELL + CELL / 2 : W / 2;
      const hy = h ? h.y * CELL + CELL / 2 : H / 2;
      let x, y, t = 0;
      do {
        const e = Math.floor(Math.random() * 4);
        if (e === 0) { x = Math.random() * W; y = -CELL; }
        else if (e === 1) { x = W + CELL; y = Math.random() * H; }
        else if (e === 2) { x = Math.random() * W; y = H + CELL; }
        else { x = -CELL; y = Math.random() * H; }
        t++;
      } while (Math.hypot(x - hx, y - hy) < 200 && t < 10);
      s.apples.push({ id: s.appleId++, x, y, scale: 0, type });
    }

    function startGame() {
      Object.assign(s, {
        snake: [{ x: 13, y: 13 }, { x: 12, y: 13 }, { x: 11, y: 13 }],
        dir: { x: 1, y: 0 }, nextDir: { x: 1, y: 0 },
        apples: [], appleId: 0, grow: 0,
        score: 0, lives: 3, level: 1,
        gameTime: 0, snkTimer: 0, spwnTimer: 0, lastTs: 0,
        state: 'ready',
        invincible: false, deathFlash: 0, levelFlash: 0,
        popups: [],
        boosting: false,
        snakeHue: 120, poisonTimer: 0, pineappleTimer: 0, wasReviving: false,
      });
      for (let i = 0; i < 15; i++) spawnApple('apple');
      setUi({ score: 0, lives: 3, level: 1, state: 'ready' });
      setNameSaved(false);
      setNameInput('');
    }
    actRef.current.startGame = startGame;

    actRef.current.dir = (dir) => {
      if (s.state === 'ready') {
        s.state = 'playing';
        if (s.wasReviving) {
          s.invincible = true;
          s.invincibleEnd = performance.now() + 2500;
          s.wasReviving = false;
        }
        setUi(prev => ({ ...prev, state: 'playing' }));
        return;
      }
      if (s.state !== 'playing') return;
      const d = s.dir;
      if (dir === 'up' && d.y !== 1) s.nextDir = { x: 0, y: -1 };
      else if (dir === 'down' && d.y !== -1) s.nextDir = { x: 0, y: 1 };
      else if (dir === 'left' && d.x !== 1) s.nextDir = { x: -1, y: 0 };
      else if (dir === 'right' && d.x !== -1) s.nextDir = { x: 1, y: 0 };
    };

    function moveSnake() {
      s.dir = { ...s.nextDir };
      const h = s.snake[0];
      const nx = h.x + s.dir.x, ny = h.y + s.dir.y;

      if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) {
        if (!s.invincible) die(); return;
      }
      const bodyCheck = s.grow > 0 ? s.snake.slice(1) : s.snake.slice(1, -1);
      if (bodyCheck.some(seg => seg.x === nx && seg.y === ny)) {
        if (!s.invincible) die(); return;
      }

      if (s.grow > 0) {
        s.snake = [{ x: nx, y: ny }, ...s.snake];
        s.grow--;
      } else {
        s.snake = [{ x: nx, y: ny }, ...s.snake.slice(0, -1)];
      }
    }

    function die() {
      s.lives--;
      s.deathFlash = 700;
      setUi(prev => ({ ...prev, lives: s.lives }));

      if (s.lives <= 0) {
        s.state = 'gameover';
        setUi(prev => ({ ...prev, state: 'gameover' }));
      } else {
        s.state = 'dying';
        setUi(prev => ({ ...prev, state: 'dying' }));
        setTimeout(() => {
          if (s.state === 'dying') {
            s.snake = [{ x: 13, y: 13 }, { x: 12, y: 13 }, { x: 11, y: 13 }];
            s.dir = { x: 1, y: 0 }; s.nextDir = { x: 1, y: 0 }; s.grow = 0;
            s.wasReviving = true;
            s.state = 'ready';
            setUi(prev => ({ ...prev, state: 'ready' }));
          }
        }, 1500);
      }
    }

    function render(ctx, ts) {
      ctx.fillStyle = '#0a0e1a';
      ctx.fillRect(0, 0, W, H);

      if (s.deathFlash > 0) {
        ctx.fillStyle = `rgba(220,30,55,${(s.deathFlash / 700) * 0.5})`;
        ctx.fillRect(0, 0, W, H);
      }
      if (s.levelFlash > 0) {
        ctx.fillStyle = `rgba(80,200,255,${(s.levelFlash / 500) * 0.18})`;
        ctx.fillRect(0, 0, W, H);
      }

      ctx.strokeStyle = 'rgba(255,255,255,0.035)';
      ctx.lineWidth = 0.5;
      for (let i = 0; i <= COLS; i++) {
        ctx.beginPath(); ctx.moveTo(i * CELL, 0); ctx.lineTo(i * CELL, H); ctx.stroke();
      }
      for (let j = 0; j <= ROWS; j++) {
        ctx.beginPath(); ctx.moveTo(0, j * CELL); ctx.lineTo(W, j * CELL); ctx.stroke();
      }

      s.apples.forEach(a => {
        const r = CELL * 0.42 * a.scale;
        if (r < 1) return;

        if (a.type === 'poison') {
          // 보라색 독사과
          const glow = ctx.createRadialGradient(a.x, a.y, 0, a.x, a.y, r * 3);
          glow.addColorStop(0, 'rgba(156,39,176,0.3)');
          glow.addColorStop(1, 'transparent');
          ctx.fillStyle = glow;
          ctx.beginPath(); ctx.arc(a.x, a.y, r * 3, 0, Math.PI * 2); ctx.fill();

          const bg = ctx.createRadialGradient(a.x - r * 0.3, a.y - r * 0.35, 0, a.x, a.y, r);
          bg.addColorStop(0, '#e040fb');
          bg.addColorStop(0.55, '#9c27b0');
          bg.addColorStop(1, '#4a0072');
          ctx.fillStyle = bg;
          ctx.beginPath(); ctx.arc(a.x, a.y, r, 0, Math.PI * 2); ctx.fill();

          ctx.fillStyle = 'rgba(255,255,255,0.35)';
          ctx.beginPath();
          ctx.ellipse(a.x - r * 0.3, a.y - r * 0.3, r * 0.26, r * 0.18, -0.7, 0, Math.PI * 2);
          ctx.fill();

          ctx.save();
          ctx.strokeStyle = '#5c3d11'; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(a.x, a.y - r);
          ctx.quadraticCurveTo(a.x + 4, a.y - r - 7, a.x + 3, a.y - r - 9);
          ctx.stroke();
          ctx.fillStyle = '#7b1fa2';
          ctx.beginPath();
          ctx.ellipse(a.x + 5, a.y - r - 5, 5, 2.5, 0.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

        } else if (a.type === 'pineapple') {
          // 파인애플
          ctx.save();
          const pglow = ctx.createRadialGradient(a.x, a.y, 0, a.x, a.y, r * 3);
          pglow.addColorStop(0, 'rgba(253,216,53,0.28)');
          pglow.addColorStop(1, 'transparent');
          ctx.fillStyle = pglow;
          ctx.beginPath(); ctx.arc(a.x, a.y, r * 3, 0, Math.PI * 2); ctx.fill();

          const pbg = ctx.createRadialGradient(a.x - r * 0.3, a.y - r * 0.3, 0, a.x, a.y + r * 0.1, r * 1.1);
          pbg.addColorStop(0, '#fff9c4');
          pbg.addColorStop(0.5, '#fdd835');
          pbg.addColorStop(1, '#e65100');
          ctx.fillStyle = pbg;
          ctx.beginPath();
          ctx.ellipse(a.x, a.y + r * 0.05, r * 0.88, r * 1.05, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.save();
          ctx.beginPath();
          ctx.ellipse(a.x, a.y + r * 0.05, r * 0.88, r * 1.05, 0, 0, Math.PI * 2);
          ctx.clip();
          ctx.strokeStyle = 'rgba(121,85,72,0.4)';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          for (let d = -r * 2; d < r * 2; d += r * 0.42) {
            ctx.moveTo(a.x - r, a.y + d); ctx.lineTo(a.x + r, a.y + d - r * 0.9);
            ctx.moveTo(a.x - r, a.y + d); ctx.lineTo(a.x + r, a.y + d + r * 0.9);
          }
          ctx.stroke();
          ctx.restore();

          ctx.fillStyle = 'rgba(255,255,255,0.3)';
          ctx.beginPath();
          ctx.ellipse(a.x - r * 0.28, a.y - r * 0.25, r * 0.24, r * 0.15, -0.7, 0, Math.PI * 2);
          ctx.fill();

          const leafY = a.y - r * 1.0;
          ctx.fillStyle = '#33691e';
          ctx.beginPath();
          ctx.moveTo(a.x - r * 0.08, leafY); ctx.lineTo(a.x, leafY - r * 0.85); ctx.lineTo(a.x + r * 0.08, leafY);
          ctx.moveTo(a.x - r * 0.32, leafY + r * 0.08); ctx.lineTo(a.x - r * 0.2, leafY - r * 0.55); ctx.lineTo(a.x - r * 0.1, leafY + r * 0.08);
          ctx.moveTo(a.x + r * 0.1, leafY + r * 0.08); ctx.lineTo(a.x + r * 0.2, leafY - r * 0.55); ctx.lineTo(a.x + r * 0.32, leafY + r * 0.08);
          ctx.moveTo(a.x - r * 0.54, leafY + r * 0.18); ctx.lineTo(a.x - r * 0.38, leafY - r * 0.3); ctx.lineTo(a.x - r * 0.22, leafY + r * 0.18);
          ctx.moveTo(a.x + r * 0.22, leafY + r * 0.18); ctx.lineTo(a.x + r * 0.38, leafY - r * 0.3); ctx.lineTo(a.x + r * 0.54, leafY + r * 0.18);
          ctx.fill();
          ctx.restore();

        } else {
          // 일반 빨간 사과
          const glow = ctx.createRadialGradient(a.x, a.y, 0, a.x, a.y, r * 3);
          glow.addColorStop(0, 'rgba(255,50,50,0.25)');
          glow.addColorStop(1, 'transparent');
          ctx.fillStyle = glow;
          ctx.beginPath(); ctx.arc(a.x, a.y, r * 3, 0, Math.PI * 2); ctx.fill();

          const bg = ctx.createRadialGradient(a.x - r * 0.3, a.y - r * 0.35, 0, a.x, a.y, r);
          bg.addColorStop(0, '#ff5252');
          bg.addColorStop(0.55, '#e62929');
          bg.addColorStop(1, '#7a0000');
          ctx.fillStyle = bg;
          ctx.beginPath(); ctx.arc(a.x, a.y, r, 0, Math.PI * 2); ctx.fill();

          ctx.fillStyle = 'rgba(255,255,255,0.4)';
          ctx.beginPath();
          ctx.ellipse(a.x - r * 0.3, a.y - r * 0.3, r * 0.26, r * 0.18, -0.7, 0, Math.PI * 2);
          ctx.fill();

          ctx.save();
          ctx.strokeStyle = '#5c3d11'; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(a.x, a.y - r);
          ctx.quadraticCurveTo(a.x + 4, a.y - r - 7, a.x + 3, a.y - r - 9);
          ctx.stroke();
          ctx.fillStyle = '#2d9922';
          ctx.beginPath();
          ctx.ellipse(a.x + 5, a.y - r - 5, 5, 2.5, 0.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      });

      const isDying = s.state === 'dying';
      const isInv = s.invincible;
      const blinkOn = isInv ? Math.sin(ts * 0.013) > 0 : true;

      s.snake.forEach((seg, i) => {
        const px = seg.x * CELL, py = seg.y * CELL;
        const pad = 2, rad = i === 0 ? 7 : 5;

        let color;
        if (isDying || s.deathFlash > 400) {
          color = `rgba(255,65,65,${0.95 - i * 0.012})`;
        } else if (isInv) {
          color = blinkOn
            ? `rgba(80,195,255,${0.9 - i * 0.01})`
            : `rgba(30,130,220,${0.65 - i * 0.008})`;
        } else if (i === 0) {
          color = s.boosting ? '#ffb300' : `hsl(${s.snakeHue}, 75%, 60%)`;
        } else {
          const t = i / s.snake.length;
          color = `hsla(${s.snakeHue}, 65%, ${Math.round(55 - t * 20)}%, ${1 - t * 0.22})`;
        }

        ctx.fillStyle = color;
        rRect(ctx, px + pad, py + pad, CELL - pad * 2, CELL - pad * 2, rad);
        ctx.fill();

        if (i === 0 && blinkOn) {
          const d = s.dir;
          let e1x, e1y, e2x, e2y;
          const fc = 5, ec = 4;
          if (d.x === 1)  { e1x=px+CELL-fc; e1y=py+CELL/2-ec; e2x=px+CELL-fc; e2y=py+CELL/2+ec; }
          else if(d.x===-1){ e1x=px+fc; e1y=py+CELL/2-ec; e2x=px+fc; e2y=py+CELL/2+ec; }
          else if(d.y===-1){ e1x=px+CELL/2-ec; e1y=py+fc; e2x=px+CELL/2+ec; e2y=py+fc; }
          else             { e1x=px+CELL/2-ec; e1y=py+CELL-fc; e2x=px+CELL/2+ec; e2y=py+CELL-fc; }

          ctx.fillStyle = '#fff';
          ctx.beginPath();
          ctx.arc(e1x, e1y, 2.8, 0, Math.PI * 2);
          ctx.arc(e2x, e2y, 2.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#111';
          ctx.beginPath();
          ctx.arc(e1x, e1y, 1.3, 0, Math.PI * 2);
          ctx.arc(e2x, e2y, 1.3, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      s.popups.forEach(p => {
        ctx.globalAlpha = 1 - p.age / 900;
        ctx.fillStyle = p.color || '#ffd700';
        ctx.font = 'bold 15px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(p.text, p.x, p.y);
      });
      ctx.globalAlpha = 1;
      ctx.textAlign = 'left';

      if (s.boosting) {
        ctx.fillStyle = 'rgba(255,179,0,0.92)';
        ctx.font = 'bold 14px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('⚡ BOOST', W / 2, 22);
        ctx.textAlign = 'left';
      }
    }

    function loop(ts) {
      const canvas = canvasRef.current;
      if (!canvas) { rafRef.current = requestAnimationFrame(loop); return; }
      const ctx = canvas.getContext('2d');

      if (s.lastTs === 0) s.lastTs = ts;
      const dt = Math.min(ts - s.lastTs, 50);
      s.lastTs = ts;

      if (s.state === 'playing') {
        s.gameTime += dt;

        const nl = Math.floor(s.gameTime / 20000) + 1;
        if (nl !== s.level) {
          s.level = nl;
          s.snakeHue = Math.floor(Math.random() * 360);
          s.levelFlash = 500;
          setUi(prev => ({ ...prev, level: nl }));
          while (s.apples.length < maxApl(nl)) spawnApple('apple');
        }

        if (s.invincible && ts >= s.invincibleEnd) s.invincible = false;
        if (s.deathFlash > 0) s.deathFlash = Math.max(0, s.deathFlash - dt);
        if (s.levelFlash > 0) s.levelFlash = Math.max(0, s.levelFlash - dt);

        const moveSpd = s.boosting ? snkSpd(s.level) / 2 : snkSpd(s.level);
        s.snkTimer += dt;
        if (s.snkTimer >= moveSpd) {
          s.snkTimer -= moveSpd;
          moveSnake();
        }

        s.spwnTimer += dt;
        if (s.spwnTimer >= spwnMs(s.level)) {
          s.spwnTimer = 0;
          while (s.apples.length < maxApl(s.level)) spawnApple('apple');
        }

        s.poisonTimer += dt;
        if (s.poisonTimer >= 9000) {
          s.poisonTimer = 0;
          if (s.apples.filter(a => a.type === 'poison').length < 2) spawnApple('poison');
        }

        s.pineappleTimer += dt;
        if (s.pineappleTimer >= 14000) {
          s.pineappleTimer = 0;
          if (!s.apples.some(a => a.type === 'pineapple')) spawnApple('pineapple');
        }

        if (s.snake.length > 0) {
          const h = s.snake[0];
          const hx = h.x * CELL + CELL / 2, hy = h.y * CELL + CELL / 2;
          const spd = aplSpd(s.level);
          let ate = 0;

          s.apples = s.apples.filter(a => {
            if (a.scale < 1) a.scale = Math.min(1, a.scale + 0.07);
            const dx = hx - a.x, dy = hy - a.y, dist = Math.hypot(dx, dy);
            if (dist < CELL * 0.85) {
              if (a.type === 'poison') {
                s.snake = s.snake.slice(0, Math.max(3, Math.floor(s.snake.length / 2)));
                s.popups.push({ x: hx, y: hy - 10, text: '☠ 반토막!', age: 0, color: '#ce93d8' });
              } else if (a.type === 'pineapple') {
                s.score += 30 * s.level;
                s.grow++;
                ate++;
                s.popups.push({ x: hx, y: hy - 10, text: `+${30 * s.level} 🍍`, age: 0, color: '#fff176' });
              } else {
                s.score += 10 * s.level;
                s.grow++;
                ate++;
                s.popups.push({ x: hx, y: hy - 10, text: `+${10 * s.level}`, age: 0 });
              }
              return false;
            }
            a.x += (dx / dist) * spd;
            a.y += (dy / dist) * spd;
            return true;
          });

          if (ate) setUi(prev => ({ ...prev, score: s.score }));
        }

        s.popups = s.popups.filter(p => { p.age += dt; p.y -= dt * 0.04; return p.age < 900; });

      } else if (s.state === 'dying') {
        if (s.deathFlash > 0) s.deathFlash = Math.max(0, s.deathFlash - dt);
      }

      render(ctx, ts);
      rafRef.current = requestAnimationFrame(loop);
    }

    rafRef.current = requestAnimationFrame(loop);

    function onKey(e) {
      if (s.state === 'ready') {
        s.state = 'playing';
        if (s.wasReviving) {
          s.invincible = true;
          s.invincibleEnd = performance.now() + 2500;
          s.wasReviving = false;
        }
        setUi(prev => ({ ...prev, state: 'playing' }));
        return;
      }
      if (s.state !== 'playing') return;
      const d = s.dir, k = e.key;
      if ((k==='ArrowUp'||k==='w'||k==='W') && d.y!==1) s.nextDir={x:0,y:-1};
      else if ((k==='ArrowDown'||k==='s'||k==='S') && d.y!==-1) s.nextDir={x:0,y:1};
      else if ((k==='ArrowLeft'||k==='a'||k==='A') && d.x!==1) s.nextDir={x:-1,y:0};
      else if ((k==='ArrowRight'||k==='d'||k==='D') && d.x!==-1) s.nextDir={x:1,y:0};
      if (k.startsWith('Arrow')) e.preventDefault();
      if (k === ' ') { s.boosting = true; e.preventDefault(); }
    }
    function onKeyUp(e) {
      if (e.key === ' ') s.boosting = false;
    }
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);

    let tx = 0, ty = 0;
    function onTouchStart(e) { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }
    function onTouchEnd(e) {
      if (s.state === 'ready') {
        s.state = 'playing';
        if (s.wasReviving) {
          s.invincible = true;
          s.invincibleEnd = performance.now() + 2500;
          s.wasReviving = false;
        }
        setUi(prev => ({ ...prev, state: 'playing' }));
        return;
      }
      if (s.state !== 'playing') return;
      const dx = e.changedTouches[0].clientX - tx;
      const dy = e.changedTouches[0].clientY - ty;
      const d = s.dir;
      if (Math.abs(dx) > Math.abs(dy)) {
        if (dx > 20 && d.x !== -1) s.nextDir = { x: 1, y: 0 };
        if (dx < -20 && d.x !== 1) s.nextDir = { x: -1, y: 0 };
      } else {
        if (dy > 20 && d.y !== -1) s.nextDir = { x: 0, y: 1 };
        if (dy < -20 && d.y !== 1) s.nextDir = { x: 0, y: -1 };
      }
    }
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });

    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, []);

  return (
    <div className={styles.root}>
      {/* Title */}
      <div className={styles.title}>🐍 Jio's Snake Game</div>

      {/* HUD */}
      <div className={styles.hud}>
        <div className={styles.lives}>
          {[0, 1, 2].map(i => (
            <span key={i} className={styles.heart} style={{ opacity: i < ui.lives ? 1 : 0.18 }}>❤️</span>
          ))}
        </div>
        <div className={styles.score}>점수 <strong>{ui.score}</strong></div>
        <div className={styles.level}>Lv.<strong>{ui.level}</strong></div>
      </div>

      {/* Canvas wrapper */}
      <div className={styles.canvasWrap}>
        <canvas ref={canvasRef} width={W} height={H} className={styles.canvas} />

        {ui.state === 'idle' && (
          <div className={styles.overlay}>
            <div className={styles.card}>
              <div className={styles.cardIcon}>🐍</div>
              <h2>스네이크 게임</h2>
              <p className={styles.sub}>사과가 당신을 향해 달려옵니다!</p>
              <ul className={styles.tips}>
                <li>🍎 사과를 먹으면 뱀이 자라고 점수 획득</li>
                <li>🍍 파인애플은 사과의 3배 점수!</li>
                <li>🟣 보라 사과는 독! 먹으면 길이 반토막</li>
                <li>⚡ 스페이스바 누르는 동안 2배 속도 부스터</li>
                <li>⏱ 20초마다 레벨업 — 사과 15개 추가 &amp; 뱀 색 변경</li>
                <li>❤️ 부활 기회 3회 (부활 후 2.5초 무적)</li>
              </ul>
              <p className={styles.keyHint}>⬆⬇⬅➡ / WASD · SPACE: 부스터 · 모바일: 스와이프 또는 D-패드</p>
              <button className={styles.btn} onClick={() => actRef.current.startGame?.()}>
                시작하기 ▶
              </button>
            </div>
          </div>
        )}

        {ui.state === 'ready' && (
          <div className={styles.overlay}>
            <div className={styles.readyCard}>
              <div className={styles.readyPulse}>🐍</div>
              <p className={styles.readyText}>아무 키나 누르세요</p>
              <p className={styles.readySub}>모바일: 화면을 터치하세요</p>
            </div>
          </div>
        )}

        {ui.state === 'dying' && (
          <div className={styles.deathBanner}>
            💀 부활 중... &nbsp; ❤️ {ui.lives}개 남음
          </div>
        )}

        {ui.state === 'gameover' && (
          <div className={styles.overlay}>
            {isQualified && !nameSaved ? (
              <div className={styles.card}>
                <div className={styles.cardIcon}>🏆</div>
                <h2 className={styles.rankAchieved}>TOP 3 달성!</h2>
                <p className={styles.finalScore}>점수: <strong>{ui.score}</strong></p>
                <p className={styles.sub}>이름을 입력하고 랭킹에 등록하세요</p>
                <form className={styles.nameForm} onSubmit={handleSubmitName}>
                  <input
                    ref={nameInputRef}
                    className={styles.nameInput}
                    type="text"
                    placeholder="닉네임 입력..."
                    value={nameInput}
                    onChange={e => setNameInput(e.target.value)}
                    maxLength={12}
                  />
                  <button type="submit" className={styles.btn}>등록 ✓</button>
                </form>
              </div>
            ) : (
              <div className={styles.card}>
                <div className={styles.cardIcon}>💀</div>
                <h2>게임 오버</h2>
                <p className={styles.finalScore}>최종 점수: <strong>{ui.score}</strong></p>
                <p className={styles.sub}>도달 레벨: {ui.level}</p>
                <button className={styles.btn} onClick={() => actRef.current.startGame?.()}>
                  다시 시작 ↺
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Rankings */}
      <div className={styles.rankPanel}>
        <div className={styles.rankTitle}>🏆 오늘의 TOP 3</div>
        {rankings.length === 0 ? (
          <div className={styles.rankEmpty}>아직 기록이 없습니다</div>
        ) : (
          rankings.map((r, i) => (
            <div key={i} className={`${styles.rankRow} ${i === 0 ? styles.rankFirst : ''}`}>
              <span className={styles.rankMedal}>{MEDALS[i]}</span>
              <span className={styles.rankName}>{r.name}</span>
              <span className={styles.rankScore}>{r.score.toLocaleString()}</span>
              <span className={styles.rankLevel}>Lv.{r.level}</span>
            </div>
          ))
        )}
      </div>

      {/* Mobile D-pad */}
      <div className={styles.dpad}>
        <div className={styles.dpadRow}>
          <button className={styles.dpadBtn} onPointerDown={() => actRef.current.dir?.('up')}>▲</button>
        </div>
        <div className={styles.dpadRow}>
          <button className={styles.dpadBtn} onPointerDown={() => actRef.current.dir?.('left')}>◄</button>
          <button className={`${styles.dpadBtn} ${styles.dpadCenter}`} disabled>●</button>
          <button className={styles.dpadBtn} onPointerDown={() => actRef.current.dir?.('right')}>►</button>
        </div>
        <div className={styles.dpadRow}>
          <button className={styles.dpadBtn} onPointerDown={() => actRef.current.dir?.('down')}>▼</button>
        </div>
      </div>
    </div>
  );
}
