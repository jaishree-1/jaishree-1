(() => {
  const scene = document.querySelector('[data-crystal]');
  if (!scene) return;

  const canvas = scene.querySelector('canvas');
  const poster = scene.querySelector('.crystal-poster');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  const pauseButton = document.querySelector('[data-motion-toggle]');
  const constrained = navigator.connection?.saveData || (navigator.deviceMemory || 8) <= 4;
  let gl;
  let program;
  let pose;
  let frame = 0;
  let visible = false;
  let loading = false;
  let failed = false;
  let paused = false;
  let targetX = 0;
  let targetY = 0;
  let x = 0;
  let y = 0;
  let time = 0;
  let lastFrame = 0;
  let samples = 0;
  let slowSamples = 0;
  let density = constrained ? 0.9 : Math.min(devicePixelRatio || 1, 1.6);
  const frameInterval = constrained ? 31 : 0;

  const vertexSource = `
    precision mediump float;
    attribute vec3 aPosition;
    attribute vec3 aNormal;
    attribute vec2 aTexture;
    uniform vec4 uPose;
    varying vec3 vNormal;
    varying vec2 vTexture;
    varying vec3 vPosition;

    vec3 rotate(vec3 p) {
      float cx = cos(uPose.x), sx = sin(uPose.x);
      float cy = cos(uPose.y), sy = sin(uPose.y);
      vec3 tilt = vec3(p.x, cx * p.y - sx * p.z, sx * p.y + cx * p.z);
      return vec3(cy * tilt.x + sy * tilt.z, tilt.y, cy * tilt.z - sy * tilt.x);
    }

    void main() {
      vec3 p = rotate(aPosition);
      vNormal = rotate(aNormal);
      vTexture = aTexture;
      vPosition = p;
      gl_Position = vec4(p.x / 1.5, p.y + uPose.z + 0.135, -0.6 * p.z, 1.0 + (0.20 - p.z) * 0.07);
    }`;

  const fragmentSource = `
    precision mediump float;
    uniform sampler2D uImage;
    uniform vec4 uPose;
    varying vec3 vNormal;
    varying vec2 vTexture;
    varying vec3 vPosition;

    void main() {
      vec3 source = texture2D(uImage, vTexture).rgb;
      vec3 color = vec3(dot(source, vec3(.65, .18, .17)),
        dot(source, vec3(.22, .52, .26)), dot(source, vec3(.95, -.13, .18)));
      vec3 normal = normalize(vNormal);
      vec3 view = normalize(vec3(-0.09 * vPosition.xy, 1.0));
      vec3 reflection = reflect(-view, normal);
      float fresnel = pow(1.0 - max(dot(normal, view), 0.0), 3.6);
      vec3 keyLight = normalize(vec3(-0.36 + 0.60 * uPose.y, 0.64, 0.83));
      vec3 rimLight = normalize(vec3(0.80, -0.37 + 0.25 * uPose.x, 0.37));
      float key = pow(max(dot(reflection, keyLight), 0.0), 15.0);
      float rim = pow(max(dot(reflection, rimLight), 0.0), 11.0);
      float activity = 0.016 + 0.008 * sin(uPose.w * 0.8);
      vec3 reflectionTint = key * vec3(0.29, 0.28, 0.32) + rim * vec3(0.45, 0.19, 0.67);
      color *= 0.98 + 0.055 * dot(normal, keyLight);
      color += reflectionTint * (activity + 0.13 * fresnel);
      color += fresnel * 0.044 * vec3(0.50, 0.27, 0.71);
      gl_FragColor = vec4(color, 1.0);
    }`;

  function buildMesh() {
    // Measured against the photographic plate so the live and static silhouettes align.
    const tips = [[766, 22], [1108, 445], [766, 862], [418, 445]];
    const center = [766, 445];
    const rings = [
      { scale: 1, depth: 0.005 },
      { scale: 0.90, depth: 0.104 },
      { scale: 0.71, depth: 0.194 },
      { scale: 0.44, depth: 0.22 },
    ];
    const front = [center[0], center[1], 0.225];
    const back = [center[0], center[1], -0.29];
    const vertices = [];
    const position = ([px, py, depth]) => [(px - 768) / 512, (445 - py) / 512, depth];
    const edgePoints = (tip, next) => [tip, [(tip[0] + next[0]) / 2, (tip[1] + next[1]) / 2]];
    const outline = tips.flatMap((tip, index) => edgePoints(tip, tips[(index + 1) % tips.length]));
    const facets = rings.map(({ scale, depth }) => outline.map(([px, py]) => [
      center[0] + (px - center[0]) * scale,
      center[1] + (py - center[1]) * scale,
      depth,
    ]));

    function triangle(a, b, c) {
      const pa = position(a);
      const pb = position(b);
      const pc = position(c);
      const u = pb.map((value, index) => value - pa[index]);
      const v = pc.map((value, index) => value - pa[index]);
      const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const length = Math.hypot(...normal);
      const unitNormal = normal.map((value) => value / length);
      [a, b, c].forEach(([px, py, depth]) => {
        vertices.push(...position([px, py, depth]), ...unitNormal, px / 1536, 1 - py / 1024);
      });
    }

    for (let i = 0; i < outline.length; i++) {
      const next = (i + 1) % outline.length;
      triangle(facets[0][i], facets[0][next], back);
      for (let ring = 0; ring < facets.length - 1; ring++) {
        const outer = facets[ring];
        const inner = facets[ring + 1];
        triangle(outer[i], inner[i], outer[next]);
        triangle(outer[next], inner[i], inner[next]);
      }
      triangle(facets.at(-1)[i], front, facets.at(-1)[next]);
    }
    return new Float32Array(vertices);
  }

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      throw new Error('Crystal shader unavailable');
    }
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }

  function resize() {
    if (!gl || gl.isContextLost()) return;
    const width = Math.max(1, Math.round(canvas.clientWidth * density));
    const height = Math.max(1, Math.round(canvas.clientHeight * density));
    if (canvas.width === width && canvas.height === height) return;
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    lastFrame = 0;
  }

  function useFallback() {
    stop();
    scene.classList.remove('has-webgl');
  }

  function active() {
    return visible && !document.hidden && !reducedMotion.matches && !paused && !failed;
  }

  const mesh = buildMesh();

  function draw(now) {
    frame = 0;
    if (!active() || !gl || gl.isContextLost()) return;
    const gap = lastFrame ? now - lastFrame : 16.7;
    if (gap >= frameInterval) {
      lastFrame = now;
      const elapsed = Math.min(gap, 45);
      time += elapsed * 0.001;
      const smoothing = 1 - Math.exp(-elapsed / 170);
      x += (targetX - x) * smoothing;
      y += (targetY - y) * smoothing;
      resize();
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform4f(pose, y * 0.10 + Math.sin(time * 0.54) * 0.025,
        x * 0.16 + Math.sin(time * 0.40) * 0.085, Math.sin(time * 1.03) * 0.036, time % 1000);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.length / 8);
      scene.classList.add('has-webgl');
      samples++;
      if (gap > 26) slowSamples++;
      if (samples >= 70) {
        if (slowSamples > 30 && density > 0.9) density = Math.max(0.9, density - 0.2);
        samples = 0;
        slowSamples = 0;
      }
    }
    frame = requestAnimationFrame(draw);
  }

  async function initialize() {
    if (loading) return;
    loading = true;
    try {
      await poster.decode();
      if (!active()) return;
      gl = canvas.getContext('webgl', {
        alpha: true, antialias: !constrained, depth: true, powerPreference: 'low-power',
        failIfMajorPerformanceCaveat: true,
      });
      if (!gl) throw new Error('WebGL unavailable');
      program = gl.createProgram();
      compile(gl.VERTEX_SHADER, vertexSource);
      compile(gl.FRAGMENT_SHADER, fragmentSource);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Crystal program unavailable');
      gl.useProgram(program);
      pose = gl.getUniformLocation(program, 'uPose');
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
      [['aPosition', 3, 0], ['aNormal', 3, 12], ['aTexture', 2, 24]].forEach(([name, size, offset]) => {
        const slot = gl.getAttribLocation(program, name);
        gl.enableVertexAttribArray(slot);
        gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 32, offset);
      });

      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, poster);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(gl.getUniformLocation(program, 'uImage'), 0);
      gl.enable(gl.DEPTH_TEST);
      gl.clearColor(0, 0, 0, 0);
      resize();
      if (active()) frame = requestAnimationFrame(draw);
    } catch (error) {
      failed = true;
      scene.dataset.crystalFallback = error.message;
      useFallback();
    } finally {
      loading = false;
    }
  }

  function sync() {
    if (reducedMotion.matches || paused || failed) useFallback();
    if (!active()) {
      stop();
      return;
    }
    if (frame) return;
    if (gl && program) frame = requestAnimationFrame(draw);
    else initialize();
  }

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    failed = true;
    scene.dataset.crystalFallback = 'WebGL context lost';
    useFallback();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    gl = null;
    program = null;
    failed = false;
    delete scene.dataset.crystalFallback;
    sync();
  });
  scene.addEventListener('pointermove', (event) => {
    if (!finePointer.matches || event.pointerType !== 'mouse' || !active()) return;
    const bounds = scene.getBoundingClientRect();
    targetX = Math.max(-1, Math.min(1, 2 * (event.clientX - bounds.left) / bounds.width - 1));
    targetY = Math.max(-1, Math.min(1, 2 * (event.clientY - bounds.top) / bounds.height - 1));
  }, { passive: true });
  scene.addEventListener('pointerleave', () => { targetX = 0; targetY = 0; });
  finePointer.addEventListener('change', () => { targetX = 0; targetY = 0; });
  reducedMotion.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  pauseButton?.addEventListener('click', () => {
    paused = pauseButton.getAttribute('aria-pressed') === 'true';
    sync();
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }, { threshold: 0.04 }).observe(scene);
  } else {
    visible = true;
    sync();
  }
})();
