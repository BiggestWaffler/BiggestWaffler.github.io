(function () {
    const root = document.getElementById('defense');
    const canvas = document.getElementById('defense-field');
    if (!root || !canvas) return;

    const ctx = canvas.getContext('2d');
    const scoreEl = document.getElementById('defense-score');
    const healthFill = document.getElementById('defense-health-fill');
    const guide = document.getElementById('defense-guide');
    const over = document.getElementById('defense-over');
    const finalScore = document.getElementById('defense-final');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const images = { rocks: [], station: null };
    let loaded = 0;
    const files = ['asteroid-a.png', 'asteroid-b.png', 'asteroid-c.png'];

    function loadImage(src, done) {
        const image = new Image();
        image.onload = () => done(image);
        image.src = src;
    }

    files.forEach((file) => {
        loadImage(`/assets/img/${file}`, (image) => {
            images.rocks.push(image);
            loaded += 1;
        });
    });
    loadImage('/assets/img/station.png', (image) => {
        images.station = image;
        loaded += 1;
    });

    const state = {
        asteroids: [],
        shots: [],
        shards: [],
        flashes: [],
        sparks: [],
        muzzles: [],
        score: 0,
        health: 5,
        spawn: 0,
        phase: 'guide',
        enter: 1,
        shake: 0,
        die: 0,
        scroll: 0
    };

    let running = false;
    let last = 0;
    let viewW = 0;
    let viewH = 0;

    function scalePlay(sx, sy) {
        const sizeScale = Math.min(sx, sy);
        const scaleBody = (body) => {
            body.x *= sx;
            body.y *= sy;
            if (body.vx) body.vx *= sx;
            if (body.vy) body.vy *= sy;
            if (body.size) body.size *= sizeScale;
            if (body.r) body.r *= sizeScale;
        };
        state.asteroids.forEach(scaleBody);
        state.shards.forEach(scaleBody);
        state.sparks.forEach(scaleBody);
        state.flashes.forEach(scaleBody);
        state.shots.forEach((shot) => {
            shot.x *= sx;
            shot.y *= sy;
            shot.vx *= sx;
            shot.vy *= sy;
            shot.tx *= sx;
            shot.ty *= sy;
            shot.trail.forEach((point) => {
                point.x *= sx;
                point.y *= sy;
            });
        });
    }

    function resize() {
        const nextW = window.innerWidth;
        const nextH = window.innerHeight;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(nextW * dpr);
        canvas.height = Math.floor(nextH * dpr);
        if (viewW > 0 && viewH > 0 && nextW > 0 && nextH > 0 && (nextW !== viewW || nextH !== viewH)) {
            scalePlay(nextW / viewW, nextH / viewH);
        }
        viewW = nextW;
        viewH = nextH;
    }

    function station() {
        const t = state.enter * state.enter * (3 - 2 * state.enter);
        return {
            x: window.innerWidth * 0.5,
            y: window.innerHeight * 0.5,
            r: Math.min(window.innerWidth, window.innerHeight) * 0.07,
            scale: reduced ? 1 : 0.6 + 0.4 * t
        };
    }

    function paintHud() {
        scoreEl.textContent = `Score ${state.score}`;
        healthFill.style.width = `${Math.max(state.health, 0) / 5 * 100}%`;
    }

    function reset(showGuide) {
        state.asteroids = [];
        state.shots = [];
        state.shards = [];
        state.flashes = [];
        state.sparks = [];
        state.muzzles = [];
        state.score = 0;
        state.health = 5;
        state.spawn = 0;
        state.shake = 0;
        state.die = 0;
        state.phase = showGuide ? 'guide' : 'play';
        guide.hidden = !showGuide;
        over.hidden = true;
        paintHud();
    }

    function spawnAsteroid() {
        if (!images.rocks.length) return;
        const home = station();
        const edge = Math.floor(Math.random() * 4);
        let x = 0;
        let y = 0;
        if (edge === 0) {
            x = Math.random() * window.innerWidth;
            y = -30;
        } else if (edge === 1) {
            x = window.innerWidth + 30;
            y = Math.random() * window.innerHeight;
        } else if (edge === 2) {
            x = Math.random() * window.innerWidth;
            y = window.innerHeight + 30;
        } else {
            x = -30;
            y = Math.random() * window.innerHeight;
        }
        const speed = 46 + Math.random() * 36 + state.score * 0.6;
        const angle = Math.atan2(home.y - y, home.x - x) + (Math.random() - 0.5) * 0.4;
        const size = 28 + Math.random() * 26;
        state.asteroids.push({
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size,
            spin: Math.random() * Math.PI * 2,
            spinSpeed: (Math.random() - 0.5) * 0.8,
            image: images.rocks[Math.floor(Math.random() * images.rocks.length)]
        });
    }

    function segmentHits(rock, x1, y1, x2, y2) {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len2 = dx * dx + dy * dy || 1;
        let t = ((rock.x - x1) * dx + (rock.y - y1) * dy) / len2;
        t = Math.max(0, Math.min(1, t));
        const px = x1 + dx * t;
        const py = y1 + dy * t;
        if (Math.hypot(rock.x - px, rock.y - py) > rock.size * 0.52) return null;
        return t;
    }

    function explode(rock) {
        state.flashes.push({
            x: rock.x,
            y: rock.y,
            r: rock.size,
            life: reduced ? 0.12 : 0.26,
            max: reduced ? 0.12 : 0.26
        });
        if (reduced) return;
        const iw = rock.image.width || 1;
        const ih = rock.image.height || 1;
        const cuts = [
            [0, 0, 0.5, 0.55],
            [0.45, 0, 0.55, 0.5],
            [0, 0.42, 0.48, 0.58],
            [0.4, 0.45, 0.6, 0.55],
            [0.2, 0.18, 0.36, 0.4],
            [0.48, 0.16, 0.4, 0.38]
        ];
        cuts.forEach((cut) => {
            const angle = Math.random() * Math.PI * 2;
            const speed = 70 + Math.random() * 110;
            state.shards.push({
                image: rock.image,
                sx: cut[0] * iw,
                sy: cut[1] * ih,
                sw: cut[2] * iw,
                sh: cut[3] * ih,
                x: rock.x + (Math.random() - 0.5) * rock.size * 0.2,
                y: rock.y + (Math.random() - 0.5) * rock.size * 0.2,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                size: rock.size * (0.35 + Math.random() * 0.2),
                spin: Math.random() * Math.PI * 2,
                spinSpeed: (Math.random() - 0.5) * 4,
                life: 0.42,
                max: 0.42
            });
        });
        for (let i = 0; i < 8; i += 1) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 140 + Math.random() * 180;
            state.sparks.push({
                x: rock.x,
                y: rock.y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                life: 0.28,
                max: 0.28
            });
        }
    }

    function shoot(x, y) {
        if (state.phase !== 'play') return;
        const home = station();
        const dx = x - home.x;
        const dy = y - home.y;
        const dist = Math.hypot(dx, dy) || 1;
        const speed = 1750;
        state.muzzles.push({ life: 0.14, max: 0.14, angle: Math.atan2(dy, dx) });
        state.shots.push({
            x: home.x,
            y: home.y,
            vx: (dx / dist) * speed,
            vy: (dy / dist) * speed,
            tx: x,
            ty: y,
            trail: [{ x: home.x, y: home.y }]
        });
    }

    function burst(x, y, size, image, pieces) {
        state.flashes.push({
            x,
            y,
            r: size,
            life: reduced ? 0.16 : 0.4,
            max: reduced ? 0.16 : 0.4
        });
        if (reduced) return;
        const iw = image.width || 1;
        const ih = image.height || 1;
        for (let i = 0; i < pieces; i += 1) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 90 + Math.random() * 160;
            const cut = 0.28 + Math.random() * 0.28;
            state.shards.push({
                image,
                sx: Math.random() * iw * (1 - cut),
                sy: Math.random() * ih * (1 - cut),
                sw: iw * cut,
                sh: ih * cut,
                x: x + (Math.random() - 0.5) * size * 0.3,
                y: y + (Math.random() - 0.5) * size * 0.3,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                size: size * (0.28 + Math.random() * 0.28),
                spin: Math.random() * Math.PI * 2,
                spinSpeed: (Math.random() - 0.5) * 5,
                life: 0.55,
                max: 0.55
            });
        }
        for (let i = 0; i < pieces + 6; i += 1) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 160 + Math.random() * 220;
            state.sparks.push({
                x,
                y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                life: 0.4,
                max: 0.4
            });
        }
    }

    function explodeStation() {
        const home = station();
        if (images.station) burst(home.x, home.y, home.r * 3.2, images.station, 10);
        else {
            state.flashes.push({ x: home.x, y: home.y, r: 80, life: 0.4, max: 0.4 });
        }
        state.shake = reduced ? 0 : 16;
        state.die = reduced ? 0.22 : 0.8;
        state.phase = 'dying';
        state.asteroids = [];
        state.shots = [];
    }

    function endGame() {
        state.phase = 'over';
        state.health = 0;
        finalScore.textContent = `Score ${state.score}`;
        over.hidden = false;
        paintHud();
    }

    function step(dt) {
        if (!reduced && state.enter < 1) state.enter = Math.min(1, state.enter + dt / 0.55);
        if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 28);
        if (state.phase === 'dying') {
            state.die -= dt;
            if (state.die <= 0) endGame();
        }
        if (state.phase === 'play') {
            state.spawn += dt;
            const interval = Math.max(0.55, 1.5 - state.score * 0.03);
            if (state.spawn > interval && loaded >= 4) {
                state.spawn = 0;
                spawnAsteroid();
            }
            const home = station();
            state.asteroids.forEach((rock) => {
                rock.x += rock.vx * dt;
                rock.y += rock.vy * dt;
                rock.spin += rock.spinSpeed * dt;
            });
            state.asteroids = state.asteroids.filter((rock) => {
                if (Math.hypot(rock.x - home.x, rock.y - home.y) < home.r + rock.size * 0.28) {
                    explode(rock);
                    state.flashes.push({
                        x: home.x,
                        y: home.y,
                        r: home.r * 1.6,
                        life: reduced ? 0.12 : 0.28,
                        max: reduced ? 0.12 : 0.28
                    });
                    state.shake = reduced ? 0 : 9;
                    state.health -= 1;
                    paintHud();
                    if (state.health <= 0) explodeStation();
                    return false;
                }
                return true;
            });
            if (state.phase === 'dying') state.asteroids = [];
        }

        state.shots.forEach((shot) => {
            const prevX = shot.x;
            const prevY = shot.y;
            shot.x += shot.vx * dt;
            shot.y += shot.vy * dt;
            shot.trail.push({ x: shot.x, y: shot.y });
            if (shot.trail.length > 8) shot.trail.shift();
            let hitIndex = -1;
            let best = 2;
            state.asteroids.forEach((rock, index) => {
                const t = segmentHits(rock, prevX, prevY, shot.x, shot.y);
                if (t !== null && t < best) {
                    best = t;
                    hitIndex = index;
                }
            });
            if (hitIndex >= 0) {
                const rock = state.asteroids[hitIndex];
                explode(rock);
                state.asteroids.splice(hitIndex, 1);
                state.score += 1;
                paintHud();
                shot.dead = true;
            }
            const remaining = (shot.tx - shot.x) * shot.vx + (shot.ty - shot.y) * shot.vy;
            if (remaining <= 0) shot.dead = true;
        });
        state.shots = state.shots.filter((shot) => !shot.dead);

        state.shards.forEach((piece) => {
            piece.x += piece.vx * dt;
            piece.y += piece.vy * dt;
            piece.spin += piece.spinSpeed * dt;
            piece.life -= dt;
        });
        state.shards = state.shards.filter((piece) => piece.life > 0);
        state.flashes.forEach((flash) => { flash.life -= dt; });
        state.flashes = state.flashes.filter((flash) => flash.life > 0);
        state.sparks.forEach((spark) => {
            spark.x += spark.vx * dt;
            spark.y += spark.vy * dt;
            spark.life -= dt;
        });
        state.sparks = state.sparks.filter((spark) => spark.life > 0);
        state.muzzles.forEach((flash) => { flash.life -= dt; });
        state.muzzles = state.muzzles.filter((flash) => flash.life > 0);
    }

    function drawAsteroids() {
        state.asteroids.forEach((rock) => {
            ctx.save();
            ctx.translate(rock.x, rock.y);
            if (!reduced) ctx.rotate(rock.spin);
            ctx.drawImage(rock.image, -rock.size / 2, -rock.size / 2, rock.size, rock.size);
            ctx.restore();
        });
    }

    function drawShards() {
        state.shards.forEach((piece) => {
            ctx.save();
            ctx.translate(piece.x, piece.y);
            ctx.rotate(piece.spin);
            ctx.globalAlpha = Math.max(piece.life / piece.max, 0);
            ctx.drawImage(piece.image, piece.sx, piece.sy, piece.sw, piece.sh, -piece.size / 2, -piece.size / 2, piece.size, piece.size);
            ctx.restore();
        });
        ctx.globalAlpha = 1;
    }

    function drawStation(home) {
        if (!images.station || state.phase === 'dying' || state.phase === 'over') return;
        const size = home.r * 3.2 * home.scale;
        ctx.drawImage(images.station, home.x - size / 2, home.y - size / 2, size, size);
    }

    function drawMuzzles(home) {
        state.muzzles.forEach((flash) => {
            const alpha = Math.max(flash.life / flash.max, 0);
            ctx.save();
            ctx.translate(home.x, home.y);
            ctx.rotate(flash.angle);
            ctx.globalAlpha = alpha;
            const glow = ctx.createRadialGradient(18, 0, 0, 18, 0, 28);
            glow.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
            glow.addColorStop(0.4, 'rgba(120, 220, 255, 0.7)');
            glow.addColorStop(1, 'rgba(94, 210, 255, 0)');
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.ellipse(16, 0, 26, 10, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        });
        ctx.globalAlpha = 1;
    }

    function drawFlashes() {
        state.flashes.forEach((flash) => {
            const t = 1 - flash.life / flash.max;
            const radius = flash.r * (0.35 + t * 1.35);
            const alpha = 1 - t;
            const gradient = ctx.createRadialGradient(flash.x, flash.y, 0, flash.x, flash.y, radius);
            gradient.addColorStop(0, `rgba(255, 255, 255, ${0.95 * alpha})`);
            gradient.addColorStop(0.35, `rgba(255, 168, 54, ${0.75 * alpha})`);
            gradient.addColorStop(1, 'rgba(255, 70, 20, 0)');
            ctx.fillStyle = gradient;
            ctx.beginPath();
            ctx.arc(flash.x, flash.y, radius, 0, Math.PI * 2);
            ctx.fill();
        });
    }

    function drawSparks() {
        state.sparks.forEach((spark) => {
            ctx.globalAlpha = Math.max(spark.life / spark.max, 0);
            ctx.fillStyle = '#ffd2a1';
            ctx.beginPath();
            ctx.arc(spark.x, spark.y, 1.6, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.globalAlpha = 1;
    }

    function drawShots() {
        state.shots.forEach((shot) => {
            const angle = Math.atan2(shot.vy, shot.vx);
            const length = reduced ? 18 : 54;
            const tailX = shot.x - Math.cos(angle) * length;
            const tailY = shot.y - Math.sin(angle) * length;
            ctx.save();
            ctx.lineCap = 'round';
            if (!reduced) {
                ctx.strokeStyle = 'rgba(94, 210, 255, 0.28)';
                ctx.lineWidth = 12;
                ctx.shadowColor = 'rgba(94, 210, 255, 0.95)';
                ctx.shadowBlur = 24;
                ctx.beginPath();
                ctx.moveTo(tailX, tailY);
                ctx.lineTo(shot.x, shot.y);
                ctx.stroke();
            }
            ctx.strokeStyle = '#7ae7ff';
            ctx.lineWidth = reduced ? 2 : 4;
            ctx.shadowColor = reduced ? 'transparent' : 'rgba(122, 231, 255, 0.9)';
            ctx.shadowBlur = reduced ? 0 : 12;
            ctx.beginPath();
            ctx.moveTo(tailX, tailY);
            ctx.lineTo(shot.x, shot.y);
            ctx.stroke();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.5;
            ctx.shadowBlur = 0;
            ctx.beginPath();
            ctx.moveTo(tailX, tailY);
            ctx.lineTo(shot.x, shot.y);
            ctx.stroke();
            ctx.fillStyle = '#ffffff';
            ctx.shadowColor = reduced ? 'transparent' : '#b8f4ff';
            ctx.shadowBlur = reduced ? 0 : 18;
            ctx.beginPath();
            ctx.ellipse(shot.x, shot.y, reduced ? 4 : 8, reduced ? 1.6 : 2.6, angle, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        });
    }

    function frame(now) {
        if (!document.body.classList.contains('defense-open')) {
            running = false;
            last = 0;
            return;
        }
        if (!last) last = now;
        const dt = Math.min((now - last) / 1000, 0.05);
        last = now;
        step(dt);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const dpr = canvas.width / window.innerWidth;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (state.shake > 0 && !reduced) {
            ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
        }
        const home = station();
        drawAsteroids();
        drawShards();
        drawStation(home);
        drawMuzzles(home);
        drawFlashes();
        drawSparks();
        drawShots();
        requestAnimationFrame(frame);
    }

    function pageChrome() {
        return document.querySelectorAll('.navbar, section, footer, .belt-hit, .earth-hit');
    }

    function blockScroll(event) {
        if (document.body.classList.contains('defense-open')) event.preventDefault();
    }

    function open() {
        state.scroll = window.scrollY || window.pageYOffset || 0;
        state.enter = reduced ? 1 : 0;
        reset(true);
        root.inert = false;
        root.setAttribute('aria-hidden', 'false');
        pageChrome().forEach((el) => { el.inert = true; });
        document.documentElement.classList.add('defense-open');
        document.body.classList.add('defense-open');
        document.body.style.top = `-${state.scroll}px`;
        resize();
        if (!running) {
            running = true;
            last = 0;
            requestAnimationFrame(frame);
        }
    }

    function close() {
        document.documentElement.classList.remove('defense-open');
        document.body.classList.remove('defense-open');
        document.body.style.top = '';
        root.inert = true;
        root.setAttribute('aria-hidden', 'true');
        pageChrome().forEach((el) => { el.inert = false; });
        window.scrollTo({ top: state.scroll || 0, left: 0, behavior: 'instant' });
    }

    canvas.addEventListener('pointerdown', (event) => {
        const rect = canvas.getBoundingClientRect();
        shoot(event.clientX - rect.left, event.clientY - rect.top);
    });

    document.getElementById('defense-start').addEventListener('click', () => {
        state.phase = 'play';
        state.spawn = 0;
        guide.hidden = true;
    });

    document.getElementById('defense-again').addEventListener('click', () => {
        reset(false);
    });

    document.getElementById('defense-back').addEventListener('click', close);
    window.addEventListener('wheel', blockScroll, { passive: false });
    window.addEventListener('touchmove', blockScroll, { passive: false });
    window.addEventListener('resize', resize);
    resize();

    window.defense = { open, close };
}());
