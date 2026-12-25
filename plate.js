// A plate of sand that spells VIBEWARE at rest.
//
// Moving the pointer rakes the sand. Holding it down vibrates the plate: grains
// are thrown about where the plate moves and collect where it doesn't, which
// draws Chladni figures. The pointer's position picks the mode, so dragging
// tunes it. On release the grains walk back to the word.
//
// Every grain is one pixel. Positions are integrated on the GPU with transform
// feedback, counted into a texture, then shaded. The V's grains carry the
// logomark's gradient and keep their colour wherever they end up.

const VIBE = [
  "##...##.##.######..######",
  "##...##.##.#######.######",
  "##...##.##.##...##.##....",
  "##...##.##.##...##.##....",
  "##...##.##.######..#####.",
  "##...##.##.#######.#####.",
  "###.###.##.##...##.##....",
  ".#####..##.##...##.##....",
  "..###...##.#######.######",
  "...#....##.######..######",
];
const WARE = [
  "##..##..##....#....######..######",
  "##..##..##...###...#######.######",
  "##..##..##..#####..##...##.##....",
  "##..##..##.###.###.##...##.##....",
  "##..##..##.##...##.##...##.#####.",
  "##..##..##.##...##.######..#####.",
  "##..##..##.#######.#######.##....",
  "##########.#######.##...##.##....",
  ".###..###..##...##.##...##.######",
  "..#....#...##...##.##...##.######",
];
const WORD = VIBE.map((row, i) => `${row}.${WARE[i]}`);
const V_WIDTH = 7;

// The logomark's gradient, for light backgrounds: blue to purple, tilted slightly
// down. x and y run from 0 to 1 across the V. Colours are in SHADE_FS.
const along = (x, y) => Math.min(1, Math.max(0, ((x + 0.3 * y) / 1.12 - 0.08) / 0.84));

const PLATE = `
uniform vec2 uGrid;
uniform vec2 uMode;
float plate(vec2 p) {
  vec2 q = (p - uGrid * 0.5) / uGrid.y * 3.14159265;
  return 0.5 * (cos(uMode.x * q.x) * cos(uMode.y * q.y) - cos(uMode.y * q.x) * cos(uMode.x * q.y));
}`;

const STEP_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec4 aState;
layout(location = 1) in vec3 aHome;
layout(location = 2) in float aRaked;
uniform float uDrive;
uniform float uHoming;
uniform float uJolt;
uniform vec4 uRake;
uniform uint uFrame;
uniform sampler2D uCount;
out vec4 vState;
out float vRaked;
${PLATE}
uint seed;
float rnd() {
  seed = seed * 747796405u + 2891336453u;
  uint w = ((seed >> ((seed >> 28u) + 4u)) ^ seed) * 277803737u;
  return float((w >> 22u) ^ w) / 4294967295.0;
}
void main() {
  vec2 p = aState.xy, v = aState.zw;
  seed = uint(gl_VertexID) * 1973u;
  float pace = mix(0.005, 0.03, rnd());
  seed += uFrame * 26699u;
  float turn = rnd() * 6.2831853;
  vec2 dir = vec2(cos(turn), sin(turn));

  if (uDrive > 0.0) {
    float u = abs(plate(p));
    vec2 slope = vec2(abs(plate(p + vec2(1, 0))) - u, abs(plate(p + vec2(0, 1))) - u);
    v += uDrive * (dir * u * 1.1 - slope * 3.2);
  }
  // A raked grain lies where it was pushed for a moment before heading home.
  float raked = aRaked * 0.965;
  float homing = uHoming * (1.0 - clamp((raked - 0.25) * 2.0, 0.0, 1.0));

  // Three or more grains in a cell shoulder each other out, so piles widen instead
  // of stacking. Two is left alone: letters are packed solid, and one stray
  // arrival would otherwise set off its neighbours.
  float crowd = texelFetch(uCount, ivec2(p.x, uGrid.y - 1.0 - floor(p.y)), 0).r * 16.0 - 2.0;
  v += dir * clamp(crowd, 0.0, 5.0) * 0.2 * (1.0 - homing);
  v += dir * uJolt * rnd();

  // uRake is the pointer's path this step: from xy, moving by zw.
  float travel = length(uRake.zw);
  if (travel > 0.0) {
    float along = clamp(dot(p - uRake.xy, uRake.zw) / (travel * travel), 0.0, 1.0);
    vec2 away = p - (uRake.xy + uRake.zw * along);
    const float reach = 12.0;
    float push = 1.0 - smoothstep(0.0, reach, length(away));
    raked = max(raked, push);
    float force = min(travel, 9.0);
    v += push * force * (uRake.zw / travel * 0.3 + normalize(away + 0.001) * 0.22 + dir * 0.16 * rnd());
  }

  vec2 toHome = aHome.xy - p;
  v += toHome * pace * homing;
  v *= 0.8;
  p += v;

  vec2 far = uGrid - 0.01;
  if (p.x < 0.0 || p.x > far.x) v.x = -v.x;
  if (p.y < 0.0 || p.y > far.y) v.y = -v.y;
  p = clamp(p, vec2(0), far);

  if (homing > 0.9 && dot(toHome, toHome) < 0.6 && dot(v, v) < 0.1) {
    p = aHome.xy;
    v = vec2(0);
  }
  vState = vec4(p, v);
  vRaked = raked;
}`;

const EMPTY_FS = `#version 300 es
precision mediump float;
out vec4 color;
void main() { color = vec4(0); }`;

const COUNT_VS = `#version 300 es
layout(location = 0) in vec4 aState;
layout(location = 1) in vec3 aHome;
uniform vec2 uGrid;
out vec3 vTally;
void main() {
  // Grains, coloured grains, and the sum of their places along the gradient.
  vTally = aHome.z < 0.0 ? vec3(1, 0, 0) : vec3(1, 1, aHome.z);
  vec2 p = (floor(aState.xy) + 0.5) / uGrid * 2.0 - 1.0;
  gl_Position = vec4(p.x, -p.y, 0, 1);
  gl_PointSize = 1.0;
}`;

const COUNT_FS = `#version 300 es
precision mediump float;
in vec3 vTally;
out vec4 color;
void main() { color = vec4(vTally / 16.0, 1); }`;

const SHADE_VS = `#version 300 es
void main() {
  gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0, 1);
}`;

const SHADE_FS = `#version 300 es
precision highp float;
uniform sampler2D uCount;
uniform float uDrive;
uniform float uPhase;
out vec4 color;
${PLATE}
const vec3 INK = vec3(17, 17, 17) / 255.0;
const vec3 BLUE = vec3(59, 130, 246) / 255.0;
const vec3 PURPLE = vec3(147, 51, 234) / 255.0;
float bayer(ivec2 c) {
  int x = c.x & 3, y = c.y & 3, z = x ^ y;
  return float(((z & 1) << 3) | ((y & 1) << 2) | (z & 2) | ((y & 2) >> 1)) / 16.0 + 0.03125;
}
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec3 tally = texelFetch(uCount, c, 0).rgb;
  if (tally.g > 0.0) {
    color = vec4(mix(BLUE, PURPLE, tally.b / tally.g), 1);
    return;
  }
  if (tally.r > 0.0) {
    color = vec4(INK, 1);
    return;
  }
  float lift = plate(vec2(gl_FragCoord.x, uGrid.y - gl_FragCoord.y)) * cos(uPhase) * uDrive;
  float edge = min(gl_FragCoord.y, uGrid.y - gl_FragCoord.y) / uGrid.y;
  lift *= smoothstep(0.0, 0.3, edge);
  vec3 tint = mix(BLUE, PURPLE, gl_FragCoord.x / uGrid.x);
  color = vec4(lift > bayer(c) ? mix(vec3(1), tint, 0.22) : vec3(1), 1);
}`;

function program(gl, vs, fs, feedback) {
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    gl.attachShader(prog, shader);
  }
  if (feedback) gl.transformFeedbackVaryings(prog, feedback, gl.INTERLEAVED_ATTRIBS);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(prog) || "shader failed to compile");
  }
  const uniforms = {};
  for (let i = 0; i < gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(prog, i);
    uniforms[name] = gl.getUniformLocation(prog, name);
  }
  return { prog, ...uniforms };
}

/** Grid cell in device pixels, and letter scale in cells, for a word of about 42% of the plate. */
function fit(width, dpr) {
  const room = Math.min(width - 40, Math.max(360, width * 0.42)) * dpr;
  const smallest = Math.ceil(2.5 * dpr);
  let best = { cell: smallest, scale: 1, size: 0 };
  for (let cell = smallest; cell <= 4 * dpr; cell++) {
    const scale = Math.floor(room / (WORD[0].length * cell));
    if (scale * cell > best.size) best = { cell, scale, size: scale * cell };
  }
  return best;
}

/** Resting x and y of every grain, and its place along the gradient, or -1 for ink. */
function homes(cols, rows, scale) {
  const left = Math.round((cols - WORD[0].length * scale) / 2);
  const top = Math.round((rows - WORD.length * scale) / 2);
  const out = [];
  WORD.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] !== "#") continue;
      for (let i = 0; i < scale * scale; i++) {
        const dx = x * scale + (i % scale) + 0.5;
        const dy = y * scale + Math.floor(i / scale) + 0.5;
        const place = x < V_WIDTH ? along(dx / (V_WIDTH * scale), dy / (WORD.length * scale)) : -1;
        out.push(left + dx, top + dy, place);
      }
    }
  });
  return new Float32Array(out);
}

const mix = (a, b, t) => a + (b - a) * t;

function start(host, canvas) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false });
  if (!gl) return;
  const still = matchMedia("(prefers-reduced-motion: reduce)");

  const step = program(gl, STEP_VS, EMPTY_FS, ["vState", "vRaked"]);
  const count = program(gl, COUNT_VS, COUNT_FS);
  const shade = program(gl, SHADE_VS, SHADE_FS);

  const homeBuffer = gl.createBuffer();
  const sides = [0, 1].map(() => ({ buffer: gl.createBuffer(), vao: gl.createVertexArray(), tf: gl.createTransformFeedback() }));
  for (const side of sides) {
    gl.bindVertexArray(side.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, side.buffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 20, 16);
    gl.bindBuffer(gl.ARRAY_BUFFER, homeBuffer);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
  }
  const blank = gl.createVertexArray();
  const texture = gl.createTexture();
  const target = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.blendFunc(gl.ONE, gl.ONE);

  let cols = 0, rows = 0, cellCss = 4, grainCount = 0;
  let front = 0, frame = 0, phase = 0, raf = 0, last = 0, debt = 0;
  let drive = 0, driveUntil = 0, held = false, jolt = 0, quiet = 0;
  let mode = [5, 2], wanted = [5, 2];
  let pointer = null, raked = null;

  function resize() {
    const dpr = devicePixelRatio || 1;
    const { width, height } = host.getBoundingClientRect();
    const layout = fit(width, dpr);
    const nextCols = Math.ceil((width * dpr) / layout.cell);
    const nextRows = Math.ceil((height * dpr) / layout.cell);
    if (nextCols === cols && nextRows === rows) return;
    cols = nextCols;
    rows = nextRows;
    cellCss = layout.cell / dpr;
    canvas.width = cols;
    canvas.height = rows;
    canvas.style.width = `${cols * cellCss}px`;
    canvas.style.height = `${rows * cellCss}px`;

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);

    const home = homes(cols, rows, layout.scale);
    grainCount = home.length / 3;
    const state = new Float32Array(grainCount * 5);
    for (let i = 0; i < grainCount; i++) {
      state[i * 5] = home[i * 3];
      state[i * 5 + 1] = home[i * 3 + 1];
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, homeBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, home, gl.STATIC_DRAW);
    for (const side of sides) {
      gl.bindBuffer(gl.ARRAY_BUFFER, side.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, state, gl.DYNAMIC_COPY);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    tally();
    draw();
  }

  function setPlate(p) {
    gl.uniform2f(p.uGrid, cols, rows);
    gl.uniform2f(p.uMode, mode[0], mode[1]);
    gl.uniform1f(p.uDrive, drive);
  }

  function advance(now) {
    const driving = held || now < driveUntil;
    drive = driving ? mix(drive, 1, 0.12) : drive < 0.004 ? 0 : drive * 0.93;
    mode = mode.map((m, i) => mix(m, wanted[i], 0.08));
    phase += 0.11;
    frame++;

    let rake = [0, 0, 0, 0];
    if (pointer && raked) {
      rake = [raked[0], raked[1], pointer[0] - raked[0], pointer[1] - raked[1]];
    }
    raked = pointer;
    const homing = Math.max(0, 1 - drive * 4);
    quiet = homing === 1 ? quiet + 1 : 0;

    const from = sides[front], to = sides[1 - front];
    gl.useProgram(step.prog);
    setPlate(step);
    gl.uniform1f(step.uHoming, homing);
    gl.uniform1f(step.uJolt, jolt);
    gl.uniform4f(step.uRake, ...rake);
    gl.uniform1ui(step.uFrame, frame);
    jolt = 0;
    gl.bindVertexArray(from.vao);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, to.tf);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, to.buffer);
    gl.enable(gl.RASTERIZER_DISCARD);
    gl.beginTransformFeedback(gl.POINTS);
    gl.drawArrays(gl.POINTS, 0, grainCount);
    gl.endTransformFeedback();
    gl.disable(gl.RASTERIZER_DISCARD);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
    front = 1 - front;
    tally();
  }

  function tally() {
    gl.viewport(0, 0, cols, rows);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.useProgram(count.prog);
    gl.uniform2f(count.uGrid, cols, rows);
    gl.bindVertexArray(sides[front].vao);
    gl.drawArrays(gl.POINTS, 0, grainCount);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function draw() {
    gl.useProgram(shade.prog);
    setPlate(shade);
    gl.uniform1f(shade.uPhase, phase);
    gl.bindVertexArray(blank);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function tick(now) {
    debt = Math.min(debt + now - last, 50);
    last = now;
    for (; debt >= 16; debt -= 16) advance(now);
    draw();
    // Long enough for the slowest grain to get home; then nothing runs.
    raf = quiet > 900 ? 0 : requestAnimationFrame(tick);
  }

  function wake() {
    quiet = 0;
    if (raf || still.matches) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  function locate(event) {
    const box = canvas.getBoundingClientRect();
    return [(event.clientX - box.left) / cellCss, (event.clientY - box.top) / cellCss];
  }

  function tune([x, y]) {
    const m = 2 + Math.round((x / cols) * 5);
    const n = 1 + Math.round((y / rows) * 5);
    wanted = [m, n >= m ? n + 1 : n];
  }

  host.addEventListener("pointermove", (event) => {
    pointer = locate(event);
    if (held) tune(pointer);
    wake();
  });
  host.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    pointer = raked = locate(event);
    held = true;
    jolt = 14;
    tune(pointer);
    mode = [...wanted];
    driveUntil = performance.now() + 700;
    wake();
  });
  const release = () => { held = false; };
  addEventListener("pointerup", release);
  addEventListener("pointercancel", release);
  addEventListener("blur", release);
  host.addEventListener("pointerleave", () => { pointer = null; });
  host.addEventListener("contextmenu", (event) => {
    if (event.pointerType === "touch") event.preventDefault();
  });
  canvas.addEventListener("webglcontextlost", () => {
    cancelAnimationFrame(raf);
    host.classList.remove("live");
  });

  resize();
  host.classList.add("live");
  new ResizeObserver(resize).observe(host);

  if (!still.matches) {
    // Open mid-vibration, already in a figure, then let the word settle out of it.
    jolt = 24;
    drive = 1;
    driveUntil = Infinity;
    for (let i = 0; i < 90; i++) advance(0);
    driveUntil = performance.now() + 900;
    wake();
  }
}

const host = document.querySelector(".plate");
start(host, host.querySelector("canvas"));
