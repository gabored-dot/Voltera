/* ==========================================================================
   VOLTERRA — scroll-driven 3D scene
   "Follow the current": scrolling flies the camera down a conduit of live
   circuit traces, past breaker panels, toward the source.

   Requires three.js r128 (loaded from cdnjs in each page, before this file).
   Progressive enhancement: if WebGL is unavailable, three.js fails to load,
   or the visitor prefers reduced motion, nothing is added and the regular
   2D site is shown untouched.
   ========================================================================== */
(function () {
  'use strict';

  if (!window.THREE) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var THREE = window.THREE;

  /* ------------------------------ Renderer ------------------------------ */
  var canvas = document.createElement('canvas');
  canvas.id = 'scene3d';
  canvas.setAttribute('aria-hidden', 'true');

  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (err) {
    return;
  }
  var small = window.innerWidth < 760;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75));
  renderer.setClearColor(0x0c1015, 1);
  document.body.insertBefore(canvas, document.body.firstChild);
  document.documentElement.classList.add('has-3d');

  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(55, 1, 0.1, 400);

  var pointMaterials = [];

  /* ------------------------------- Palette ------------------------------ */
  var AMBER = new THREE.Color(0xf2a93b);
  var HOT = new THREE.Color(0xffe3a6);
  var RED = new THREE.Color(0xff4a37);
  var RED_HOT = new THREE.Color(0xff9a80);

  var shared = {
    uTime: { value: 0 },
    uColor: { value: AMBER.clone() },
    uHot: { value: HOT.clone() },
    uAlpha: { value: 1 }
  };

  /* ------------------------------ Utilities ----------------------------- */
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var rand = rng(20260);
  function between(a, b) { return a + (b - a) * rand(); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function smooth(e0, e1, x) {
    var t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  /* The flight path is analytic: z is distance travelled, x/y gently weave. */
  var Z0 = 8;
  var TUNNEL_LEN = 360;
  function pathX(z) { return Math.sin(z * 0.025) * 3.0 + Math.sin(z * 0.011) * 1.5; }
  function pathY(z) { return Math.sin(z * 0.019 + 1.0) * 1.4; }

  var W = 15, H = 9, GRID = 0.75;

  /* ------------------------- Circuit-trace conduit ----------------------- */
  var vertexLine =
    'attribute float aT; attribute float aSeed;' +
    'varying float vT; varying float vSeed; varying float vDepth;' +
    'void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0);' +
    ' vDepth = -mv.z; vT = aT; vSeed = aSeed; gl_Position = projectionMatrix * mv; }';

  var fragLine =
    'uniform float uTime; uniform vec3 uColor; uniform vec3 uHot; uniform float uAlpha; uniform float uBase; uniform float uGain;' +
    'varying float vT; varying float vSeed; varying float vDepth;' +
    'void main(){' +
    ' float speed = 8.0 + vSeed * 10.0;' +
    ' float period = 30.0 + vSeed * 46.0;' +
    ' float ph = fract((vT - uTime * speed) / period + vSeed * 7.0);' +
    ' float pulse = pow(ph, 22.0);' +
    ' float fade = smoothstep(0.4, 3.0, vDepth) * (1.0 - smoothstep(40.0, 190.0, vDepth));' +
    ' vec3 col = mix(uColor, uHot, pulse);' +
    ' float a = (uBase + pulse * uGain) * fade * uAlpha;' +
    ' gl_FragColor = vec4(col, a); }';

  function lineMaterial(base, gain) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: shared.uTime, uColor: shared.uColor, uHot: shared.uHot, uAlpha: shared.uAlpha,
        uBase: { value: base }, uGain: { value: gain }
      },
      vertexShader: vertexLine,
      fragmentShader: fragLine,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
  }

  function awayFromPath(x, y, z, r) {
    var dx = x - pathX(z), dy = y - pathY(z);
    return dx * dx + dy * dy > r * r;
  }

  (function buildTraces() {
    var count = small ? 56 : 120;
    var pos = [], aT = [], aSeed = [];
    var nodePos = [], nodeSize = [], nodeSeed = [];

    function seg(a, b, ta, tb, seed) {
      pos.push(a[0], a[1], a[2], b[0], b[1], b[2]);
      aT.push(ta, tb);
      aSeed.push(seed, seed);
    }

    for (var i = 0; i < count; i++) {
      var seed = rand();
      var x, y, tries = 0;
      do {
        x = Math.round(between(-W, W) / GRID) * GRID;
        y = Math.round(between(-H, H) / GRID) * GRID;
        tries++;
      } while (!awayFromPath(x, y, Z0, 2.2) && tries < 20);

      var z = Z0 + 6, dist = 0;
      while (z > -TUNNEL_LEN) {
        var run = between(7, 26);
        var z2 = z - run;
        seg([x, y, z], [x, y, z2], dist, dist + run, seed);
        dist += run; z = z2;

        // right-angle jog, PCB-style
        var step = (Math.floor(between(1, 4)) * GRID) * (rand() < 0.5 ? -1 : 1);
        var nx = x, ny = y;
        if (rand() < 0.6) nx = clamp(x + step, -W, W); else ny = clamp(y + step, -H, H);
        if (awayFromPath(nx, ny, z, 2.2) && (nx !== x || ny !== y)) {
          var len = Math.abs(nx - x) + Math.abs(ny - y);
          seg([x, y, z], [nx, ny, z], dist, dist + len, seed);
          dist += len;
          x = nx; y = ny;
        }
        if (rand() < 0.55) {
          nodePos.push(x, y, z);
          nodeSize.push(between(0.6, 1.5));
          nodeSeed.push(seed);
        }
      }
    }

    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aT', new THREE.Float32BufferAttribute(aT, 1));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(aSeed, 1));
    scene.add(new THREE.LineSegments(g, lineMaterial(0.26, 1.0)));

    var ng = new THREE.BufferGeometry();
    ng.setAttribute('position', new THREE.Float32BufferAttribute(nodePos, 3));
    ng.setAttribute('aSize', new THREE.Float32BufferAttribute(nodeSize, 1));
    ng.setAttribute('aSeed', new THREE.Float32BufferAttribute(nodeSeed, 1));
    scene.add(new THREE.Points(ng, pointMaterial(false, 0.9)));
  })();

  /* ---------------------------- Glow points ------------------------------ */
  function pointMaterial(drift, alpha) {
    var m = new THREE.ShaderMaterial({
      uniforms: {
        uTime: shared.uTime, uColor: shared.uColor, uAlpha: shared.uAlpha,
        uPx: { value: renderer.getPixelRatio() * (window.innerHeight / 900) },
        uDrift: { value: drift ? 1 : 0 },
        uHH: { value: H + 2 },
        uMax: { value: alpha }
      },
      vertexShader:
        'attribute float aSize; attribute float aSeed;' +
        'uniform float uTime; uniform float uPx; uniform float uDrift; uniform float uHH;' +
        'varying float vSeed; varying float vDepth;' +
        'void main(){ vec3 p = position;' +
        ' if(uDrift > 0.5){ p.y = mod(p.y + uTime * (0.25 + aSeed * 0.7) + uHH, 2.0 * uHH) - uHH; p.x += sin(uTime * 0.35 + aSeed * 40.0) * 0.5; }' +
        ' vec4 mv = modelViewMatrix * vec4(p,1.0); vDepth = -mv.z; vSeed = aSeed;' +
        ' gl_PointSize = aSize * uPx * (26.0 / max(vDepth, 1.0)); gl_Position = projectionMatrix * mv; }',
      fragmentShader:
        'uniform float uTime; uniform vec3 uColor; uniform float uAlpha; uniform float uMax;' +
        'varying float vSeed; varying float vDepth;' +
        'void main(){ float d = length(gl_PointCoord - 0.5); if(d > 0.5) discard;' +
        ' float g = pow(1.0 - d * 2.0, 2.4);' +
        ' float tw = 0.6 + 0.4 * sin(uTime * 2.2 + vSeed * 50.0);' +
        ' float fade = smoothstep(0.6, 4.0, vDepth) * (1.0 - smoothstep(40.0, 190.0, vDepth));' +
        ' gl_FragColor = vec4(uColor * 1.15, g * tw * fade * uMax * uAlpha); }',
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    pointMaterials.push(m);
    return m;
  }

  (function buildSparks() {
    var n = small ? 380 : 900;
    var p = new Float32Array(n * 3), s = new Float32Array(n), sd = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      p[i * 3] = between(-W - 4, W + 4);
      p[i * 3 + 1] = between(-H - 2, H + 2);
      p[i * 3 + 2] = between(Z0 + 4, -TUNNEL_LEN);
      s[i] = between(0.35, 1.1);
      sd[i] = rand();
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(s, 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1));
    var pts = new THREE.Points(g, pointMaterial(true, 0.7));
    pts.frustumCulled = false;
    scene.add(pts);
  })();

  /* ------------------------ Conduit frames (gates) ----------------------- */
  (function buildFrames() {
    var pos = [], aT = [], aSeed = [];
    var fw = W + 1.5, fh = H + 1.5;
    for (var z = Z0 - 6; z > -TUNNEL_LEN; z -= 16) {
      var d = Z0 - z;
      var c = [[-fw, -fh], [fw, -fh], [fw, fh], [-fw, fh]];
      for (var k = 0; k < 4; k++) {
        var a = c[k], b = c[(k + 1) % 4];
        pos.push(a[0], a[1], z, b[0], b[1], z);
        aT.push(d, d);
        aSeed.push(0.31, 0.31);
      }
      // corner ticks toward the center — a viewfinder / blueprint cue
      var t = 1.6;
      [[-fw, -fh, 1, 1], [fw, -fh, -1, 1], [fw, fh, -1, -1], [-fw, fh, 1, -1]].forEach(function (q) {
        pos.push(q[0], q[1], z, q[0] + q[2] * t, q[1] + q[3] * t, z);
        aT.push(d, d); aSeed.push(0.31, 0.31);
      });
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aT', new THREE.Float32BufferAttribute(aT, 1));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(aSeed, 1));
    var lines = new THREE.LineSegments(g, lineMaterial(0.09, 0.55));
    lines.frustumCulled = false;
    scene.add(lines);
  })();

  /* ---------------------------- Breaker panels --------------------------- */
  var tripBreakers = []; // flickering instances on the "faulted" panel

  function makePanel(z, side, tripped) {
    var group = new THREE.Group();
    var pw = 6.2, ph = 9.4, pd = 1.4;

    var bodyGeo = new THREE.BoxGeometry(pw, ph, pd);
    var body = new THREE.Mesh(bodyGeo, new THREE.MeshBasicMaterial({
      color: 0x0f151c, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1
    }));
    group.add(body);

    var edgeMat = new THREE.LineBasicMaterial({ color: 0xf2a93b, transparent: true, opacity: 0.75 });
    group.add(new THREE.LineSegments(new THREE.EdgesGeometry(bodyGeo), edgeMat));

    // inner door rectangle
    var dw = pw - 0.7, dh = ph - 0.7, zf = pd / 2 + 0.01;
    var door = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-dw / 2, -dh / 2, zf), new THREE.Vector3(dw / 2, -dh / 2, zf),
      new THREE.Vector3(dw / 2, dh / 2, zf), new THREE.Vector3(-dw / 2, dh / 2, zf),
      new THREE.Vector3(-dw / 2, -dh / 2, zf)
    ]);
    group.add(new THREE.Line(door, new THREE.LineBasicMaterial({ color: 0xf2a93b, transparent: true, opacity: 0.35 })));

    // breakers: 2 columns x 9 rows + main switch
    var rows = 9, cols = 2;
    var bg = new THREE.BoxGeometry(1.15, 0.38, 0.28);
    var inst = new THREE.InstancedMesh(bg, new THREE.MeshBasicMaterial({ color: 0xffffff }), rows * cols + 1);
    var m4 = new THREE.Matrix4(), col = new THREE.Color();
    var idx = 0;
    var cOn = new THREE.Color(0xf2a93b), cDim = new THREE.Color(0x3b2c12), cTrip = new THREE.Color(0xff4a37);
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        m4.makeTranslation((c - 0.5) * 1.55, 2.5 - r * 0.62, zf + 0.12);
        inst.setMatrixAt(idx, m4);
        var roll = rand();
        if (tripped && roll < 0.28) { col.copy(cTrip); tripBreakers.push({ mesh: inst, i: idx, next: 0 }); }
        else if (roll < 0.78) col.copy(cOn);
        else col.copy(cDim);
        inst.setColorAt(idx, col);
        idx++;
      }
    }
    // main switch
    m4.makeScale(1.9, 1.6, 1.3);
    m4.setPosition(0, 3.9, zf + 0.15);
    inst.setMatrixAt(idx, m4);
    inst.setColorAt(idx, tripped ? cDim : cOn);
    group.add(inst);

    // status LEDs on the strip below the main switch
    var ledG = new THREE.BufferGeometry();
    ledG.setAttribute('position', new THREE.Float32BufferAttribute([-1.2, -4.0, zf + 0.1, 0, -4.0, zf + 0.1, 1.2, -4.0, zf + 0.1], 3));
    ledG.setAttribute('aSize', new THREE.Float32BufferAttribute([2.2, 2.2, 2.2], 1));
    ledG.setAttribute('aSeed', new THREE.Float32BufferAttribute([0.1, 0.5, 0.9], 1));
    var led = new THREE.Points(ledG, pointMaterial(false, 1.0));
    group.add(led);

    group.position.set(side * 11.2, 0.4, z);
    group.rotation.y = side > 0 ? -(Math.PI / 2 - 0.5) : (Math.PI / 2 - 0.5);
    scene.add(group);
    return group;
  }

  makePanel(-62, 1, true);   // the faulted one — reached around the emergency band
  makePanel(-128, -1, false);
  makePanel(-196, 1, false);
  makePanel(-262, -1, false);

  /* ------------------------------ Hero bolt ------------------------------ */
  var bolt = new THREE.Group();
  (function buildBolt() {
    var s = new THREE.Shape();
    var pts = [[0.95, 3.3], [-1.7, -0.35], [-0.12, -0.35], [-0.95, -3.3], [1.75, 0.7], [0.2, 0.7]];
    s.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
    s.closePath();

    var geo = new THREE.ExtrudeGeometry(s, {
      depth: 0.7, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 2
    });
    geo.translate(0, 0, -0.35);

    var mat = new THREE.MeshStandardMaterial({
      color: 0x2a1b06, emissive: 0xf2a93b, emissiveIntensity: 0.6, metalness: 0.5, roughness: 0.35
    });
    bolt.userData.mat = mat;
    bolt.add(new THREE.Mesh(geo, mat));

    var edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo, 25),
      new THREE.LineBasicMaterial({ color: 0xffe3a6, transparent: true, opacity: 0.9 })
    );
    bolt.add(edges);

    // orbit rings
    var ringMat = new THREE.MeshBasicMaterial({ color: 0xf2a93b, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
    var r1 = new THREE.Mesh(new THREE.TorusGeometry(3.7, 0.014, 6, 140), ringMat);
    var r2 = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.01, 6, 160), ringMat);
    r1.rotation.x = 1.15; r2.rotation.x = 0.55; r2.rotation.y = 0.8;
    bolt.userData.r1 = r1; bolt.userData.r2 = r2;
    bolt.add(r1); bolt.add(r2);
  })();
  scene.add(bolt);

  var ambient = new THREE.AmbientLight(0x5a6272, 0.8);
  scene.add(ambient);
  var boltLight = new THREE.PointLight(0xf2a93b, 2.4, 40);
  scene.add(boltLight);

  // jagged arcs between the rings and the bolt, re-rolled a few times a second
  var arcs = [];
  (function buildArcs() {
    for (var i = 0; i < 5; i++) {
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(14 * 3), 3));
      var line = new THREE.Line(g, new THREE.LineBasicMaterial({
        color: 0xfff1cf, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false
      }));
      line.userData.next = 0;
      bolt.add(line);
      arcs.push(line);
    }
  })();

  function rollArc(line) {
    var p = line.geometry.attributes.position.array;
    var ang = rand() * Math.PI * 2, R = between(2.6, 3.8);
    var sx = Math.cos(ang) * R, sy = Math.sin(ang) * R, sz = between(-1.2, 1.2);
    var ex = between(-1.2, 1.2), ey = between(-2.6, 2.6), ez = 0;
    var n = 14;
    for (var i = 0; i < n; i++) {
      var t = i / (n - 1), j = Math.sin(t * Math.PI) * 0.55;
      p[i * 3] = sx + (ex - sx) * t + (rand() - 0.5) * j * 2;
      p[i * 3 + 1] = sy + (ey - sy) * t + (rand() - 0.5) * j * 2;
      p[i * 3 + 2] = sz + (ez - sz) * t + (rand() - 0.5) * j * 2;
    }
    line.geometry.attributes.position.needsUpdate = true;
  }

  /* ----------------------------- End-of-path core ------------------------ */
  var core;
  (function buildCore() {
    var c = document.createElement('canvas');
    c.width = c.height = 256;
    var ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, 'rgba(255,240,205,1)');
    g.addColorStop(0.18, 'rgba(255,200,110,0.85)');
    g.addColorStop(0.5, 'rgba(242,169,59,0.22)');
    g.addColorStop(1, 'rgba(242,169,59,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    var tex = new THREE.CanvasTexture(c);
    core = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0
    }));
    core.scale.set(70, 70, 1);
    scene.add(core);
  })();

  /* --------------------------- Layout + resize --------------------------- */
  var travel = 200;
  var vw = 0, vh = 0;
  var emergencyEl = document.querySelector('.emergency-cta');

  function layout() {
    var w = window.innerWidth, h = window.innerHeight;
    if (Math.abs(w - vw) > 0 || Math.abs(h - vh) > 150) {
      vw = w; vh = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      pointMaterials.forEach(function (m) { m.uniforms.uPx.value = renderer.getPixelRatio() * (h / 900); });
    }
    var portrait = camera.aspect < 0.9;
    if (portrait) {
      bolt.position.set(0.3, 3.4, -5);
      bolt.scale.setScalar(0.62);
      shared.uAlpha.value = 0.8;
    } else {
      var spread = Math.min(1, camera.aspect / 1.6);
      bolt.position.set(4.4 * spread + 0.4, 2.0, -2.5);
      bolt.scale.setScalar(0.72);
      shared.uAlpha.value = 1;
    }
    camera.updateProjectionMatrix();

    var docH = document.documentElement.scrollHeight;
    travel = clamp((docH / h) * 38, 130, TUNNEL_LEN - 40);
    var coreZ = Z0 - (travel + 22);
    core.position.set(pathX(coreZ), pathY(coreZ), coreZ);
    boltLight.position.set(bolt.position.x - 1.5, bolt.position.y + 1, bolt.position.z + 4);
  }
  layout();
  window.addEventListener('resize', layout);
  window.addEventListener('load', layout);
  // the page can grow after fonts / images settle
  if ('ResizeObserver' in window) new ResizeObserver(layout).observe(document.body);

  /* -------------------------------- Input -------------------------------- */
  var mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  window.addEventListener('pointermove', function (e) {
    mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.y = (e.clientY / window.innerHeight) * 2 - 1;
  }, { passive: true });

  /* ------------------------------- Frame loop ----------------------------- */
  var cur = 0, alert = 0, last = performance.now(), t0 = last;
  var tmpTarget = new THREE.Vector3();
  var running = true;
  document.addEventListener('visibilitychange', function () {
    running = !document.hidden;
    last = performance.now();
    if (running) requestAnimationFrame(frame);
  });

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);

    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    var time = (now - t0) / 1000;
    shared.uTime.value = time;

    // scroll → distance travelled (eased, so flicks feel like momentum)
    var maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    var p = clamp(window.scrollY / maxScroll, 0, 1);
    var target = p * travel;
    var vel = target - cur;
    cur += vel * (1 - Math.exp(-dt * 4.5));

    mouse.sx += (mouse.x - mouse.sx) * (1 - Math.exp(-dt * 3));
    mouse.sy += (mouse.y - mouse.sy) * (1 - Math.exp(-dt * 3));

    // camera
    var z = Z0 - cur;
    var px = pathX(z), py = pathY(z);
    camera.position.set(px + mouse.sx * 0.9, py - mouse.sy * 0.55, z);
    var lz = z - 14;
    tmpTarget.set(pathX(lz) + mouse.sx * 0.5, pathY(lz) - mouse.sy * 0.3, lz);
    camera.lookAt(tmpTarget);
    camera.rotateZ(-(pathX(z - 6) - px) * 0.05 - mouse.sx * 0.015);
    var warp = Math.min(16, Math.abs(vel) * 0.28);
    var baseFov = camera.aspect < 0.9 ? 64 : 55;
    var fov = baseFov + warp;
    if (Math.abs(camera.fov - fov) > 0.02) { camera.fov += (fov - camera.fov) * 0.2; camera.updateProjectionMatrix(); }

    // storytelling: the whole conduit goes red while the emergency band is on screen
    var alertTarget = 0;
    if (emergencyEl) {
      var r = emergencyEl.getBoundingClientRect();
      var mid = r.top + r.height / 2;
      var d = Math.abs(mid - window.innerHeight / 2);
      alertTarget = 1 - smooth(window.innerHeight * 0.15, window.innerHeight * 0.85, d);
    }
    alert += (alertTarget - alert) * (1 - Math.exp(-dt * 3.5));
    shared.uColor.value.copy(AMBER).lerp(RED, alert);
    shared.uHot.value.copy(HOT).lerp(RED_HOT, alert);
    boltLight.color.copy(AMBER).lerp(RED, alert);

    // bolt: slow turn, mouse tilt, electrical flicker
    var fade = 1 - smooth(0.0, 0.12, p);
    bolt.visible = fade > 0.001 || z > bolt.position.z - 30;
    bolt.rotation.y = Math.sin(time * 0.45) * 0.5 + mouse.sx * 0.35;
    bolt.rotation.x = mouse.sy * 0.18;
    bolt.userData.r1.rotation.z = time * 0.35;
    bolt.userData.r2.rotation.z = -time * 0.22;
    var spike = Math.random() < 0.035 ? 1.6 : 0;
    bolt.userData.mat.emissiveIntensity = 0.55 + Math.sin(time * 2.2) * 0.1 + spike * 0.7;
    boltLight.intensity = 2.2 + spike * 2;
    bolt.userData.mat.emissive.copy(AMBER).lerp(RED, alert);

    arcs.forEach(function (line) {
      if (now > line.userData.next) {
        rollArc(line);
        line.userData.next = now + between(60, 170);
        line.visible = rand() < 0.85;
      }
    });

    // faulted breakers stutter
    tripBreakers.forEach(function (b) {
      if (now > b.next) {
        var on = rand() < 0.5;
        b.mesh.setColorAt(b.i, on ? RED : new THREE.Color(0x4a1a14));
        b.mesh.instanceColor.needsUpdate = true;
        b.next = now + between(70, 420);
      }
    });

    // glow at the end of the line
    core.material.opacity = smooth(0.82, 1.0, p) * (0.85 + Math.sin(time * 1.6) * 0.1);

    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
})();
