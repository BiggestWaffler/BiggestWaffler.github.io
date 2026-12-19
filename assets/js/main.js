// Space Portfolio — starfield, solar system, navigation

class Starfield {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.stars = [];
        this.starCount = 460;
        this.rotation = 0;
        this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        this.width = 0;
        this.height = 0;
        this.init();
    }

    init() {
        this.resize();
        this.createStars();
        window.addEventListener('resize', () => {
            this.resize();
            if (this.reducedMotion) this.draw();
        });

        if (this.reducedMotion) {
            this.draw();
            return;
        }

        this.animate();
    }

    resize() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        this.width = window.innerWidth;
        this.height = window.innerHeight;
        this.canvas.width = Math.floor(this.width * dpr);
        this.canvas.height = Math.floor(this.height * dpr);
        this.canvas.style.width = `${this.width}px`;
        this.canvas.style.height = `${this.height}px`;
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    createStars() {
        this.stars = [];
        for (let i = 0; i < this.starCount; i++) {
            const layer = Math.random();
            let size;
            let opacity;

            if (layer < 0.6) {
                size = Math.random() * 0.9 + 0.35;
                opacity = Math.random() * 0.32 + 0.22;
            } else if (layer < 0.88) {
                size = Math.random() * 1.15 + 0.7;
                opacity = Math.random() * 0.35 + 0.38;
            } else {
                size = Math.random() * 1.5 + 1.15;
                opacity = Math.random() * 0.28 + 0.6;
            }

            this.stars.push({
                angle: Math.random() * Math.PI * 2,
                radius: Math.sqrt(Math.random()),
                size,
                baseOpacity: opacity,
                twinkleSpeed: Math.random() * 0.02 + 0.006,
                twinklePhase: Math.random() * Math.PI * 2,
                warm: Math.random() > 0.9
            });
        }
    }

    draw() {
        const { ctx, width, height } = this;
        ctx.clearRect(0, 0, width, height);
        const cx = width / 2;
        const cy = height / 2;
        const reach = Math.hypot(width, height) / 2;

        this.stars.forEach((star) => {
            const twinkle = this.reducedMotion
                ? 1
                : 0.72 + Math.sin(star.twinklePhase) * 0.28;
            const opacity = star.baseOpacity * twinkle;
            const angle = star.angle + this.rotation;
            const x = cx + Math.cos(angle) * star.radius * reach;
            const y = cy + Math.sin(angle) * star.radius * reach;
            if (x < -6 || y < -6 || x > width + 6 || y > height + 6) return;

            ctx.beginPath();
            ctx.arc(x, y, star.size, 0, Math.PI * 2);
            ctx.fillStyle = star.warm
                ? `rgba(240, 199, 94, ${opacity})`
                : `rgba(226, 236, 255, ${opacity})`;
            ctx.fill();

            if (star.size > 1.35) {
                ctx.beginPath();
                ctx.arc(x, y, star.size * 2.4, 0, Math.PI * 2);
                ctx.fillStyle = star.warm
                    ? `rgba(240, 199, 94, ${opacity * 0.16})`
                    : `rgba(94, 210, 255, ${opacity * 0.14})`;
                ctx.fill();
            }
        });
    }

    animate() {
        this.rotation += 0.00042;
        this.stars.forEach((star) => {
            star.twinklePhase += star.twinkleSpeed;
        });

        this.draw();
        requestAnimationFrame(() => this.animate());
    }
}

class SolarSystem {
    constructor(canvas) {
        this.canvas = canvas;
        this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        this.scrollY = 0;
        this.earthAngle = 0.9;
        this.earthSpin = 0.4;
        this.focusT = 0;
        this.focusTarget = 0;
        this.sunTime = 0;
        this.hintDismissed = false;
        this.beltImages = [];
        this.beltSpecs = [
            { image: 0, nx: 0.18, ny: 0.36, scale: 0.16, phase: 0.4, drift: 0.32 },
            { image: 1, nx: 0.24, ny: 0.5, scale: 0.09, phase: 1.3, drift: 0.22 },
            { image: 2, nx: 0.16, ny: 0.62, scale: 0.13, phase: 2.2, drift: 0.28 },
            { image: 0, nx: 0.23, ny: 0.74, scale: 0.07, phase: 3.4, drift: 0.18 },
            { image: 1, nx: 0.19, ny: 0.84, scale: 0.1, phase: 4.6, drift: 0.25 }
        ];
        this.width = 0;
        this.height = 0;
        this.dpr = 1;
        this.ready = false;
        this.view = canvas;
        this.viewCtx = canvas.getContext('2d');
        this.glCanvas = document.createElement('canvas');
        this.gl = this.glCanvas.getContext('webgl', {
            alpha: true,
            premultipliedAlpha: true,
            antialias: true,
            preserveDrawingBuffer: true
        });

        if (!this.gl || !this.viewCtx) return;

        try {
            this.initGL();
        } catch (error) {
            console.error(error);
            this.ready = false;
            return;
        }

        this.resize();
        this.loadTexture();
        this.createHint();

        window.addEventListener('resize', () => {
            this.resize();
            if (this.reducedMotion) this.draw();
        });
        window.addEventListener('scroll', () => {
            this.scrollY = window.pageYOffset || 0;
            if (this.reducedMotion) this.draw();
        }, { passive: true });

        if (this.reducedMotion) {
            this.draw();
            return;
        }
        this.animate();
    }

    initGL() {
        const gl = this.gl;
        gl.getExtension('OES_standard_derivatives');
        gl.getExtension('EXT_shader_texture_lod');
        const vert = `
            attribute vec2 aPos;
            void main() {
                gl_Position = vec4(aPos, 0.0, 1.0);
            }
        `;
        const frag = `
#extension GL_OES_standard_derivatives : enable
#extension GL_EXT_shader_texture_lod : enable
            precision highp float;
            uniform vec2 uResolution;
            uniform vec2 uSun;
            uniform float uSunR;
            uniform vec2 uEarth;
            uniform float uEarthR;
            uniform float uSpin;
            uniform float uFade;
            uniform float uTime;
            uniform float uFocus;
            uniform sampler2D uEarthMap;
            uniform sampler2D uSunMap;

            const float PI = 3.141592653589793;

            vec3 sampleEarth(vec2 uv) {
                vec2 dx = dFdx(uv);
                vec2 dy = dFdy(uv);
                if (abs(dx.x) > 0.5) dx.x = 0.0;
                if (abs(dy.x) > 0.5) dy.x = 0.0;
                vec3 color = texture2DGradEXT(uEarthMap, uv, dx, dy).rgb;
                float seam = 0.03;
                float edge = min(uv.x, 1.0 - uv.x);
                if (edge < seam) {
                    vec2 other = vec2(uv.x < 0.5 ? uv.x + 1.0 : uv.x - 1.0, uv.y);
                    vec3 across = texture2DGradEXT(uEarthMap, other, dx, dy).rgb;
                    color = mix(across, color, smoothstep(0.0, seam, edge));
                }
                return color;
            }

            void main() {
                vec2 frag = gl_FragCoord.xy;
                frag.y = uResolution.y - frag.y;

                vec3 rgb = vec3(0.0);
                float alpha = 0.0;

                vec2 rel = frag - uSun;
                float ang = atan(rel.y, rel.x);
                float sunDist = length(rel) / max(uSunR, 1.0);

                float d = sunDist;
                if (d < 3.15) {
                    vec2 sunLocal = (frag - uSun) / max(uSunR, 1.0);
                    float mu = d < 1.0 ? sqrt(max(1.0 - d * d, 0.0)) : 0.0;
                    float limb = pow(mu, 0.62);
                    vec3 edgeCol = vec3(0.78, 0.18, 0.01);
                    vec2 sunUv = clamp(sunLocal * 0.42 + 0.5, 0.0, 1.0);
                    vec3 photo = texture2D(uSunMap, sunUv).rgb;
                    float bright = 0.9 + 0.1 * sin(uTime * 0.37);
                    float warmth = 0.94 + 0.06 * sin(uTime * 0.55);
                    vec3 discCol = photo * vec3(bright, bright * warmth, bright * (0.86 + 0.08 * sin(uTime * 0.29)));
                    discCol *= 0.62 + 0.38 * limb;
                    discCol = mix(edgeCol, discCol, 0.35 + 0.65 * limb);
                    float discA = 1.0 - smoothstep(0.5, 1.14, d);
                    float ray = ang + uTime * 0.12;
                    float breathe = 0.82 + 0.18 * sin(uTime * 0.65);
                    float stream = 0.42
                        + 0.38 * pow(max(sin(ray * 3.0 + 0.6), 0.0), 2.2)
                        + 0.28 * pow(max(sin(ray * 5.0 - 1.1), 0.0), 3.0)
                        + 0.16 * sin(ray * 7.0 + 2.0);
                    stream = clamp(stream, 0.28, 1.45) * breathe;
                    float corona = exp(-0.95 * max(d - 0.15, 0.0)) * stream;
                    corona *= 1.0 - smoothstep(2.15, 3.15, d);
                    vec3 coronaCol = mix(vec3(1.0, 0.9, 0.55), vec3(1.0, 0.32, 0.04), smoothstep(0.65, 2.3, d));
                    float coronaA = corona * 0.95 * (1.0 - discA);
                    vec3 sunRgb = discCol * discA + coronaCol * coronaA;
                    float sunA = clamp(max(discA, coronaA), 0.0, 1.0);
                    rgb = sunRgb + rgb * (1.0 - sunA);
                    alpha = sunA + alpha * (1.0 - sunA);
                }

                vec2 ep = (frag - uEarth) / max(uEarthR, 1.0);
                float er = length(ep);
                if (er < 1.34) {
                    vec3 earthRgb = vec3(0.0);
                    float earthA = 0.0;
                    vec3 toSun = normalize(vec3(uSun - uEarth, uSunR * 0.45));
                    toSun.y = -toSun.y;

                    if (er <= 1.0) {
                        float z = sqrt(max(1.0 - dot(ep, ep), 0.0));
                        vec3 n = normalize(vec3(ep.x, -ep.y, z));
                        vec3 geo = normalize(mix(n, vec3(n.x, n.z, -n.y), uFocus));
                        float cs = cos(uSpin);
                        float sn = sin(uSpin);
                        vec3 nr = vec3(cs * geo.x + sn * geo.z, geo.y, -sn * geo.x + cs * geo.z);
                        float lat = asin(clamp(nr.y, -1.0, 1.0));
                        float lon = atan(nr.x, nr.z);
                        vec2 uv = vec2(fract(lon / (2.0 * PI) + 0.5), clamp(lat / PI + 0.5, 0.0, 1.0));
                        vec3 albedo = sampleEarth(uv);
                        float ndl = dot(n, toSun);
                        float shade = clamp(ndl * 0.75 + 0.42, 0.08, 1.0);
                        vec3 surface = albedo * shade;
                        float ocean = smoothstep(0.03, 0.22, albedo.b - max(albedo.r, albedo.g));
                        vec3 halfVec = normalize(toSun + vec3(0.0, 0.0, 1.0));
                        float spec = pow(max(dot(n, halfVec), 0.0), 64.0) * ocean * clamp(ndl, 0.0, 1.0);
                        float rim = pow(clamp(1.0 - z, 0.0, 1.0), mix(1.55, 2.8, uFocus));
                        float rimGain = 1.0 + uFocus * 0.42;
                        vec3 rimCol = vec3(0.45, 0.75, 1.0) * rim * (0.22 + 0.7 * shade) * rimGain;
                        earthRgb = surface + vec3(0.9, 0.95, 1.0) * spec * 0.7 + rimCol;
                        earthA = 1.0;
                    }

                    float halo = exp(-9.0 * max(er - 0.97, 0.0));
                    halo *= 1.0 - smoothstep(1.02, 1.36, er);
                    halo *= smoothstep(0.9, 1.0, er);
                    halo *= 1.0 + uFocus * 0.28;
                    float facing = 0.4 + 0.6 * clamp(dot(normalize(vec3(ep.x, -ep.y, 0.15)), toSun), 0.0, 1.0);
                    vec3 haloCol = vec3(0.45, 0.74, 1.0) * halo * 0.7 * facing;
                    float haloA = halo * 0.55 * (er > 1.0 ? 1.0 : 0.0);
                    earthRgb += haloCol;
                    earthA = max(earthA, haloA);
                    rgb = earthRgb + rgb * (1.0 - earthA);
                    alpha = earthA + alpha * (1.0 - earthA);
                }

                alpha *= uFade;
                gl_FragColor = vec4(rgb * alpha, alpha);
            }
        `;

        const program = this.createProgram(vert, frag);
        this.program = program;
        gl.useProgram(program);

        const buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
            -1, -1, 3, -1, -1, 3
        ]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(program, 'aPos');
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

        this.uniforms = {
            resolution: gl.getUniformLocation(program, 'uResolution'),
            sun: gl.getUniformLocation(program, 'uSun'),
            sunR: gl.getUniformLocation(program, 'uSunR'),
            earth: gl.getUniformLocation(program, 'uEarth'),
            earthR: gl.getUniformLocation(program, 'uEarthR'),
            spin: gl.getUniformLocation(program, 'uSpin'),
            fade: gl.getUniformLocation(program, 'uFade'),
            time: gl.getUniformLocation(program, 'uTime'),
            focus: gl.getUniformLocation(program, 'uFocus'),
            map: gl.getUniformLocation(program, 'uEarthMap'),
            sunMap: gl.getUniformLocation(program, 'uSunMap')
        };

        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        this.ready = true;
    }

    createProgram(vertSrc, fragSrc) {
        const gl = this.gl;
        const compile = (type, src) => {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, src);
            gl.compileShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
                throw new Error(gl.getShaderInfoLog(shader) || 'shader compile failed');
            }
            return shader;
        };
        const program = gl.createProgram();
        gl.attachShader(program, compile(gl.VERTEX_SHADER, vertSrc));
        gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragSrc));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            throw new Error(gl.getProgramInfoLog(program) || 'program link failed');
        }
        return program;
    }

    loadTexture() {
        const gl = this.gl;
        const makeTexture = (color) => {
            const texture = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.texImage2D(
                gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
                new Uint8Array(color)
            );
            return texture;
        };

        const upload = (texture, image, wrapS) => {
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
            const powerOfTwo = (value) => value > 0 && (value & (value - 1)) === 0;
            const mip = powerOfTwo(image.width) && powerOfTwo(image.height);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            if (mip) gl.generateMipmap(gl.TEXTURE_2D);
        };

        this.texture = makeTexture([30, 70, 140, 255]);
        this.sunTexture = makeTexture([255, 180, 60, 255]);

        const earth = new Image();
        earth.onload = () => {
            upload(this.texture, earth, gl.REPEAT);
            this.mapReady = true;
            if (this.reducedMotion) this.draw();
        };
        earth.src = '/assets/img/earth.jpg';

        const sun = new Image();
        sun.onload = () => {
            upload(this.sunTexture, sun, gl.CLAMP_TO_EDGE);
            this.sunReady = true;
            if (this.reducedMotion) this.draw();
        };
        sun.src = '/assets/img/sun.jpg';
        this.loadBelt();
    }

    loadBelt() {
        const files = ['asteroid-a.png', 'asteroid-b.png', 'asteroid-c.png'];
        this.beltImages = files.map(() => null);
        files.forEach((file, index) => {
            const image = new Image();
            image.onload = () => {
                this.beltImages[index] = image;
                if (this.reducedMotion) this.draw();
            };
            image.src = `/assets/img/${file}`;
        });
    }

    resize() {
        this.dpr = Math.min(window.devicePixelRatio || 1, 2);
        this.width = window.innerWidth;
        this.height = window.innerHeight;
        const bufferW = Math.floor(this.width * this.dpr);
        const bufferH = Math.floor(this.height * this.dpr);
        this.view.width = bufferW;
        this.view.height = bufferH;
        this.view.style.width = `${this.width}px`;
        this.view.style.height = `${this.height}px`;
        this.glCanvas.width = bufferW;
        this.glCanvas.height = bufferH;
        if (this.gl) {
            this.gl.viewport(0, 0, bufferW, bufferH);
        }
    }

    layout() {
        const w = this.width;
        const h = this.height;
        const narrow = w < 820;
        const margin = narrow ? 8 : 18;
        const extX = 2.55;
        const extY = 1.85;
        const cap = Math.min(w, h) * (narrow ? 0.08 : 0.092);
        const fitW = (w * (narrow ? 0.38 : 0.32) - margin) / extX;
        const fitH = (h * 0.4 - margin) / extY;
        const sunR = Math.max(22, Math.min(cap, fitW, fitH));
        const orbitR = sunR * 2.05;
        const earthR = sunR * 0.48;
        const corona = sunR * 2.15;
        const reachX = Math.max(corona, orbitR + earthR * 1.35);
        const reachY = Math.max(corona * 0.85, orbitR * 0.62 + earthR * 1.45);
        const sunX = Math.min(w * (narrow ? 0.78 : 0.8), w - margin - reachX);
        let sunY = h * (narrow ? 0.58 : 0.5);
        sunY = Math.min(Math.max(sunY, margin + reachY), h - margin - reachY);
        const fadeStart = h * 0.12;
        const fadeEnd = h * 0.8;
        let fade = 1;
        if (this.scrollY > fadeStart) {
            fade = this.scrollY >= fadeEnd
                ? 0
                : 1 - (this.scrollY - fadeStart) / (fadeEnd - fadeStart);
        }
        if (narrow) fade *= 0.72;

        const scroll = this.scrollY * 0.35;
        const orbitEarthX = sunX + Math.cos(this.earthAngle) * orbitR;
        const orbitEarthY = sunY + Math.sin(this.earthAngle) * orbitR * 0.62 - scroll;
        const orbitSunX = sunX;
        const orbitSunY = sunY - scroll;

        const focusEarthR = Math.max(w, h) * (narrow ? 0.9 : 1.05);
        const horizonY = h * (narrow ? 0.64 : 0.68);
        const focusEarthX = w * 0.5;
        const focusEarthY = horizonY + focusEarthR;
        const focusSunR = Math.min(w, h) * (narrow ? 0.065 : 0.078);
        const focusSunX = w * 0.5;
        const focusSunY = horizonY - focusSunR * 2.6;

        const t = this.focusT * this.focusT * (3 - 2 * this.focusT);
        const mix = (a, b) => a + (b - a) * t;

        let fadeOut = fade;
        if (this.focusT > 0.02) fadeOut = Math.max(fadeOut, this.focusT);

        return {
            sunX: mix(orbitSunX, focusSunX),
            sunY: mix(orbitSunY, focusSunY),
            sunR: mix(sunR, focusSunR),
            earthX: mix(orbitEarthX, focusEarthX),
            earthY: mix(orbitEarthY, focusEarthY),
            earthR: mix(earthR, focusEarthR),
            fade: Math.max(0, fadeOut),
            horizonY,
            hintX: mix(orbitEarthX, w * 0.30),
            hintY: mix(orbitEarthY - earthR - 4, horizonY - 6)
        };
    }

    createHint() {
        const hint = document.createElement('div');
        hint.className = 'earth-hint';
        hint.hidden = true;
        hint.innerHTML = '<span class="earth-hint-label">click on me</span><svg class="earth-hint-arrow" viewBox="0 0 36 22" aria-hidden="true"><path d="M18 3 C18 8, 18 12, 18 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M13 13 L18 19 L23 13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        this.hintLabel = hint.querySelector('.earth-hint-label');

        const hit = document.createElement('button');
        hit.type = 'button';
        hit.className = 'earth-hit';
        hit.hidden = true;
        hit.setAttribute('aria-label', 'Show the horizon');
        hit.addEventListener('click', () => this.toggleFocus());

        document.body.appendChild(hint);
        document.body.appendChild(hit);
        this.hint = hint;
        this.hit = hit;

        if (!document.getElementById('defense')) return;
        const belt = document.createElement('button');
        belt.type = 'button';
        belt.className = 'belt-hit';
        belt.hidden = true;
        belt.setAttribute('aria-label', 'Play the asteroid defense game');
        belt.addEventListener('click', () => {
            if (window.defense) window.defense.open();
        });
        document.body.appendChild(belt);
        this.beltHit = belt;
    }

    toggleFocus() {
        const opening = this.focusTarget < 0.5;
        if (opening) this.hintDismissed = true;
        this.focusTarget = opening ? 1 : 0;
        if (this.hit) {
            this.hit.setAttribute('aria-label', opening ? 'Return to orbit' : 'Show the horizon');
        }
        if (this.reducedMotion) {
            this.focusT = this.focusTarget;
            this.draw();
        }
    }

    updateHint(layout) {
        if (!this.hint || !this.hit) return;

        const onScreen = layout.fade > 0.35 || this.focusT > 0.05;
        this.hit.hidden = !onScreen;
        this.hit.style.width = `${layout.earthR * 2}px`;
        this.hit.style.height = `${layout.earthR * 2}px`;
        this.hit.style.left = `${layout.earthX}px`;
        this.hit.style.top = `${layout.earthY}px`;

        const showClick = !this.hintDismissed && this.focusTarget < 0.5 && layout.fade > 0.35;
        this.hint.hidden = !showClick;
        if (this.hintLabel) this.hintLabel.textContent = 'click on me';
        this.hint.style.left = `${layout.hintX}px`;
        this.hint.style.top = `${Math.max(72, layout.hintY)}px`;
        this.updateBelt(layout);
    }

    beltRocks(layout) {
        const w = this.width;
        const h = this.height;
        const narrow = w < 820;
        const reach = Math.min(w, h);
        const motion = this.reducedMotion ? 0 : this.sunTime;
        const rocks = this.beltSpecs.map((rock) => {
            const size = rock.scale * reach * (narrow ? 0.85 : 1);
            const x = rock.nx * w + Math.sin(motion * rock.drift + rock.phase) * (narrow ? 4 : 10);
            const y = rock.ny * h + Math.cos(motion * rock.drift * 0.7 + rock.phase) * 6 - this.scrollY * 0.35;
            return { image: this.beltImages[rock.image], x, y, size, spin: rock.phase + motion * 0.05 };
        }).filter((rock) => rock.image);
        const name = document.querySelector('.name-highlight');
        if (name && name.firstChild && rocks.length) {
            const range = document.createRange();
            range.selectNodeContents(name.firstChild);
            const rect = range.getBoundingClientRect();
            if (rect.width > 0 && rect.bottom > 0 && rect.top < h) {
                const limit = rect.left - 16;
                const right = Math.max(...rocks.map((rock) => rock.x + rock.size / 2));
                const left = Math.min(...rocks.map((rock) => rock.x - rock.size / 2));
                const overflow = right - limit;
                if (overflow > 0) {
                    const room = Math.max(limit - 8, 1);
                    const span = Math.max(right - left, 1);
                    const fit = span > room ? room / span : 1;
                    rocks.forEach((rock) => {
                        rock.x = limit - (right - rock.x) * fit;
                        rock.size *= fit;
                    });
                }
            }
        }
        return rocks;
    }

    updateBelt(layout) {
        if (!this.beltHit) return;
        const rocks = this.beltRocks(layout);
        const visible = layout.fade > 0.35 && this.focusT < 0.15 && rocks.length;
        this.beltHit.hidden = !visible;
        if (!visible) return;
        const pad = 8;
        const left = Math.min(...rocks.map((rock) => rock.x - rock.size / 2)) - pad;
        const top = Math.min(...rocks.map((rock) => rock.y - rock.size / 2)) - pad;
        const right = Math.max(...rocks.map((rock) => rock.x + rock.size / 2)) + pad;
        const bottom = Math.max(...rocks.map((rock) => rock.y + rock.size / 2)) + pad;
        this.beltHit.style.left = `${left}px`;
        this.beltHit.style.top = `${top}px`;
        this.beltHit.style.width = `${right - left}px`;
        this.beltHit.style.height = `${bottom - top}px`;
    }

    drawBelt(layout) {
        const rocks = this.beltRocks(layout);
        if (!rocks.length) return;
        const fade = layout.fade * (1 - Math.min(this.focusT, 1));
        if (fade <= 0.02) return;
        const ctx = this.viewCtx;
        ctx.save();
        ctx.globalAlpha = fade;
        rocks.forEach((rock) => {
            ctx.save();
            ctx.translate(rock.x, rock.y);
            if (!this.reducedMotion) ctx.rotate(rock.spin);
            ctx.drawImage(rock.image, -rock.size / 2, -rock.size / 2, rock.size, rock.size);
            ctx.restore();
        });
        ctx.restore();
    }

    draw() {
        if (!this.ready) return;
        const gl = this.gl;
        const layout = this.layout();
        const dpr = this.dpr;

        gl.viewport(0, 0, this.glCanvas.width, this.glCanvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(this.program);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.texture);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.sunTexture);

        gl.uniform2f(this.uniforms.resolution, this.glCanvas.width, this.glCanvas.height);
        gl.uniform2f(this.uniforms.sun, layout.sunX * dpr, layout.sunY * dpr);
        gl.uniform1f(this.uniforms.sunR, layout.sunR * dpr);
        gl.uniform2f(this.uniforms.earth, layout.earthX * dpr, layout.earthY * dpr);
        gl.uniform1f(this.uniforms.earthR, layout.earthR * dpr);
        gl.uniform1f(this.uniforms.spin, this.earthSpin);
        gl.uniform1f(this.uniforms.fade, layout.fade);
        gl.uniform1f(this.uniforms.time, this.sunTime);
        gl.uniform1f(this.uniforms.focus, this.focusT);
        gl.uniform1i(this.uniforms.map, 0);
        gl.uniform1i(this.uniforms.sunMap, 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        this.viewCtx.setTransform(1, 0, 0, 1, 0, 0);
        this.viewCtx.clearRect(0, 0, this.view.width, this.view.height);
        this.viewCtx.drawImage(this.glCanvas, 0, 0);
        this.viewCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        this.drawBelt(layout);
        this.updateHint(layout);
    }

    animate() {
        if (!this.reducedMotion) {
            this.sunTime += 0.016;
            if (this.focusTarget < 0.5) this.earthAngle += 0.0016;
            this.earthSpin += 0.0018;
            this.focusT += (this.focusTarget - this.focusT) * 0.06;
            if (Math.abs(this.focusTarget - this.focusT) < 0.001) this.focusT = this.focusTarget;
        }
        this.draw();
        requestAnimationFrame(() => this.animate());
    }
}

function initMobileNav() {
    const toggle = document.getElementById('nav-mobile-toggle');
    const links = document.querySelector('.nav-links');
    
    if (!toggle || !links) return;

        toggle.addEventListener('click', () => {
            const isExpanded = links.classList.toggle('active');
            toggle.setAttribute('aria-expanded', isExpanded);
        });

    links.querySelectorAll('.nav-link').forEach((link) => {
            link.addEventListener('click', () => {
                links.classList.remove('active');
                toggle.setAttribute('aria-expanded', 'false');
            });
        });

        document.addEventListener('click', (e) => {
            if (!toggle.contains(e.target) && !links.contains(e.target)) {
                links.classList.remove('active');
                toggle.setAttribute('aria-expanded', 'false');
            }
        });
}

function initSmoothScroll() {
    document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
        anchor.addEventListener('click', function (e) {
            const href = this.getAttribute('href');
            if (href === '#' || !href) return;
            
            const target = document.querySelector(href);
            if (!target) return;

            e.preventDefault();
                const offsetTop = target.offsetTop - 100;
                window.scrollTo({
                    top: offsetTop,
                    behavior: 'smooth'
                });
        });
    });
}

function initScrollAnimations() {
    const observer = new IntersectionObserver(
        (entries) => {
            entries.forEach((entry) => {
            if (entry.isIntersecting) {
                entry.target.style.opacity = '1';
                entry.target.style.animationPlayState = 'running';
                entry.target.classList.add('animated');
            }
        });
        },
        {
            threshold: 0.1,
            rootMargin: '0px 0px -100px 0px'
        }
    );

    document.querySelectorAll('.fade-in-up, .card-hover').forEach((el) => {
        observer.observe(el);
    });
}

function initNavbarScroll() {
    const navbar = document.getElementById('navbar');
    if (!navbar) return;

    window.addEventListener('scroll', () => {
        if (window.pageYOffset > 50) {
            navbar.classList.add('scrolled');
        } else {
            navbar.classList.remove('scrolled');
        }
    }, { passive: true });
}

function initActiveNav() {
    const navLinks = document.querySelectorAll('.nav-link[data-section]');
    if (!navLinks.length) return;

    const sectionIds = [...navLinks]
        .map((link) => link.getAttribute('data-section'))
        .filter(Boolean);

    function setActive(sectionId) {
        navLinks.forEach((link) => {
            link.classList.toggle(
                'active',
                !!sectionId && link.getAttribute('data-section') === sectionId
            );
        });
    }

    function updateActiveNav() {
        const sections = sectionIds
            .map((id) => document.getElementById(id))
            .filter(Boolean);

        if (!sections.length) return;

        const scrollBottom = window.scrollY + window.innerHeight;
        const docHeight = document.documentElement.scrollHeight;
        const nearBottom = scrollBottom >= docHeight - 80;

        if (nearBottom) {
            setActive(sections[sections.length - 1].id);
            return;
        }

        const activationLine = window.scrollY + Math.min(220, window.innerHeight * 0.28);
        let current = null;

        sections.forEach((section) => {
            if (section.offsetTop <= activationLine) {
                current = section.id;
            }
        });

        setActive(current);
    }

    window.addEventListener('scroll', updateActiveNav, { passive: true });
    window.addEventListener('resize', updateActiveNav);
    updateActiveNav();
}

function initParallax() {
    const hero = document.getElementById('hero');
    if (!hero) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const heroContent = hero.querySelector('.hero-content');
    if (!heroContent) return;

    window.addEventListener('scroll', () => {
        const scrolled = window.pageYOffset;
        if (scrolled < window.innerHeight) {
            // Soft fade only — avoid pushing the name glow into the next section
            const progress = Math.min(scrolled / (window.innerHeight * 0.7), 1);
            heroContent.style.transform = `translateY(${scrolled * 0.12}px)`;
            heroContent.style.opacity = String(1 - progress * 0.35);
        }
    }, { passive: true });
}

document.addEventListener('DOMContentLoaded', () => {
    initMobileNav();
    initSmoothScroll();
    initScrollAnimations();
    initNavbarScroll();
    initActiveNav();
    initParallax();

    const starCanvas = document.getElementById('particles-canvas');
    if (starCanvas) {
        window.starfield = new Starfield(starCanvas);
    }

    const solarCanvas = document.getElementById('solar-canvas');
    if (solarCanvas) {
        window.solarSystem = new SolarSystem(solarCanvas);
    }
});

document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
        document.querySelectorAll('.fade-in-up').forEach((el) => {
            if (el.getBoundingClientRect().top < window.innerHeight) {
                el.style.opacity = '1';
            }
        });
    }
});

if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    document.documentElement.style.setProperty('--transition-fast', '0s');
    document.documentElement.style.setProperty('--transition-normal', '0s');
    document.documentElement.style.setProperty('--transition-slow', '0s');
}
