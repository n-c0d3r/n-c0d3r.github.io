// The NCoder arch, sphere traced in a fragment shader and shaded with a GGX BRDF.
// No libraries, just one full-screen triangle.
(() => {
  const stage = document.querySelector("[data-stage]");
  if (!stage) return;

  const canvas = stage.querySelector("canvas");
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "high-performance" });
  if (!gl) return; // the SVG fallback stays visible

  const VERTEX = `attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`;

  const FRAGMENT = `
precision highp float;

uniform vec2 uResolution;
uniform vec2 uOrbit;      // yaw, pitch
uniform float uRoughness;
uniform int uView;        // 0 lit, 1 normal, 2 depth, 3 steps

const float PI = 3.14159265;
const float FLOOR_Y = -1.06;
const vec3 CLEAR = vec3(0., .847, .973); // same cyan as --cyan

const vec3 S1 = vec3(0., -.52, 0.);
const vec3 S2 = vec3(1.5, -.74, 1.45);
const vec3 S3 = vec3(-1.45, -.66, 1.35);

// The logo in 2D: a half ring standing on two quarter discs.
float arch2(vec2 p) {
  p.x = abs(p.x);
  return p.y > 0. ? abs(length(p) - 1.5) - .5 : max(length(p - vec2(2., 0.)) - 1., p.x - 2.);
}

float arch(vec3 p) {
  vec2 w = vec2(arch2(p.xy), abs(p.z) - .46);
  return min(max(w.x, w.y), 0.) + length(max(w, 0.)) - .06;
}

float map(vec3 p) {
  float d = arch(p);
  d = min(d, length(p - S1) - .54);
  d = min(d, length(p - S2) - .32);
  return min(d, length(p - S3) - .4);
}

vec3 normalAt(vec3 p) {
  vec2 e = vec2(.0012, -.0012);
  return normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx)
                 + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx));
}

float softShadow(vec3 o, vec3 d) {
  float res = 1., t = .04;
  for (int i = 0; i < 28; i++) {
    float h = map(o + d * t);
    res = min(res, 7. * h / t);
    t += clamp(h, .04, .35);
    if (res < .01 || t > 6.) break;
  }
  res = clamp(res, 0., 1.);
  return res * res * (3. - 2. * res);
}

float occlusion(vec3 p, vec3 n) {
  float o = 0., s = 1.;
  for (int i = 1; i < 6; i++) {
    float h = .09 * float(i);
    o += (h - map(p + n * h)) * s;
    s *= .72;
  }
  return clamp(1. - 1.3 * o, 0., 1.);
}

// A small studio: cyan floor, pale ceiling, one large softbox and a rim strip.
vec3 studio(vec3 d, float r) {
  float w = .06 + r * .8;
  vec3 c = mix(vec3(0., .34, .44), vec3(.5, .74, .82), smoothstep(-w, w, d.y));
  float box = smoothstep(.80 - r * .7, .84 + r * .3, dot(d, normalize(vec3(-.5, .75, .6))));
  float rim = smoothstep(.90 - r * .7, .93 + r * .2, dot(d, normalize(vec3(.95, .25, -.1))));
  return c + vec3(3.4, 3.3, 3.1) * box * (1. - .55 * r) + vec3(1.7, 1.9, 2.) * rim * (1. - .6 * r);
}

vec3 shade(vec3 p, vec3 n, vec3 v, vec3 albedo, float metal) {
  float rough = clamp(uRoughness, .06, 1.);
  float a = rough * rough;
  vec3 l = normalize(vec3(-.5, .85, .6));
  vec3 h = normalize(l + v);
  float nl = max(dot(n, l), 0.), nv = max(dot(n, v), .001);
  float nh = max(dot(n, h), 0.), vh = max(dot(v, h), 0.);

  vec3 f0 = mix(vec3(.045), albedo, metal);
  float dd = nh * nh * (a * a - 1.) + 1.;
  float D = a * a / (PI * dd * dd);
  float k = (rough + 1.) * (rough + 1.) / 8.;
  float G = nl / (nl * (1. - k) + k) * nv / (nv * (1. - k) + k);
  vec3 F = f0 + (1. - f0) * pow(1. - vh, 5.);
  vec3 spec = D * G * F / max(4. * nl * nv, .001);
  vec3 diff = (1. - F) * (1. - metal) * albedo / PI;
  vec3 col = (diff + min(spec, vec3(6.))) * nl * 3. * softShadow(p + n * .01, l);

  // analytic environment BRDF approximation
  vec4 t = rough * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04);
  float a004 = min(t.x * t.x, exp2(-9.28 * nv)) * t.x + t.y;
  vec2 ab = vec2(-1.04, 1.04) * a004 + t.zw;
  float ao = occlusion(p, n) * mix(.55, 1., smoothstep(FLOOR_Y, FLOOR_Y + .8, p.y));
  col += studio(reflect(-v, n), rough) * (f0 * ab.x + ab.y) * ao;
  col += studio(n, 1.) * albedo * (1. - metal) * .55 * ao;
  return col;
}

vec3 toScreen(vec3 c) {
  c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14);
  return pow(clamp(c, 0., 1.), vec3(1. / 2.2));
}

void main() {
  vec2 uv = (2. * gl_FragCoord.xy - uResolution) / min(uResolution.x, uResolution.y);
  float cy = cos(uOrbit.x), sy = sin(uOrbit.x), cp = cos(uOrbit.y), sp = sin(uOrbit.y);
  vec3 target = vec3(0., .36, 0.);
  vec3 ro = target + 9. * vec3(sy * cp, sp, cy * cp);
  vec3 f = normalize(target - ro), r = normalize(cross(f, vec3(0., 1., 0.))), u = cross(r, f);
  vec3 rd = normalize(uv.x * r + uv.y * u + 3. * f);

  vec3 col = CLEAR;
  float t = 0., steps = 0.;
  bool hit = false;

  // bounding sphere, so empty pixels cost nothing
  float b = dot(ro - target, rd), disc = b * b - dot(ro - target, ro - target) + 8.4;
  if (disc > 0.) {
    float far = -b + sqrt(disc);
    t = -b - sqrt(disc);
    for (int i = 0; i < 90; i++) {
      float d = map(ro + rd * t);
      if (d < .001 * t * .5) { hit = true; break; }
      t += d;
      steps += 1.;
      if (t > far) break;
    }
  }

  if (hit) {
    vec3 p = ro + rd * t, n = normalAt(p);
    if (uView == 1) col = n * .5 + .5;
    else if (uView == 2) col = vec3(1. - smoothstep(6.4, 11., t));
    else {
      vec3 albedo = vec3(.018, .026, .03);
      float metal = 0.;
      if (length(p - S1) < .56) albedo = vec3(.86, .87, .85);
      else if (length(p - S2) < .34) { albedo = vec3(.95, .2, .05); }
      else if (length(p - S3) < .42) { albedo = vec3(.93, .95, .95); metal = 1.; }
      col = toScreen(shade(p, n, -rd, albedo, metal));
    }
  } else if (rd.y < 0. && uView != 1 && uView != 2) {
    // the floor is the clear colour, visible only through its shadows
    vec3 p = ro + rd * ((FLOOR_Y - ro.y) / rd.y);
    float reach = length(p.xz);
    if (reach < 6.) {
      float s = softShadow(p + vec3(0., .01, 0.), normalize(vec3(-.5, .85, .6)));
      float lit = mix(.42, 1., s) * mix(.35, 1., occlusion(p, vec3(0., 1., 0.)));
      col = mix(CLEAR * mix(vec3(.05, .30, .36), vec3(1.), lit), CLEAR, smoothstep(3., 6., reach));
      // let shadows dissolve before they reach the edge of the canvas
      vec2 edge = min(gl_FragCoord.xy, uResolution - gl_FragCoord.xy) / min(uResolution.x, uResolution.y);
      col = mix(CLEAR, col, smoothstep(0., .16, min(edge.x, edge.y)));
    }
  }

  if (uView == 3) {
    float s = clamp(steps / 48., 0., 1.);
    vec3 heat = mix(mix(vec3(.05, .08, .2), vec3(.95, .25, .35), smoothstep(0., .55, s)), vec3(1., .95, .5), smoothstep(.5, 1., s));
    col = disc > 0. ? mix(CLEAR, heat, smoothstep(.02, .14, s)) : CLEAR;
  }

  gl_FragColor = vec4(col, 1.);
}`;

  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  };

  const program = gl.createProgram();
  try {
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  } catch (error) {
    console.error("Hero shader:", error.message);
    return;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const uniform = Object.fromEntries(
    ["uResolution", "uOrbit", "uRoughness", "uView"].map((name) => [name, gl.getUniformLocation(program, name)])
  );

  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const state = { yaw: 0.5, pitch: 0.2, roughness: 0.22, view: 0, dragging: false, visible: true };
  let scale = Math.min(Math.max(devicePixelRatio, 1.5), 2);
  let frame = 0, last = 0, slow = 0, time = 0;

  const resize = () => {
    canvas.width = Math.round(canvas.clientWidth * scale);
    canvas.height = Math.round(canvas.clientHeight * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
  };

  const draw = (now) => {
    frame = 0;
    const delta = last ? now - last : 16;
    last = now;

    // drop the resolution on GPUs that cannot keep up
    slow = delta > 26 && delta < 400 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 12 && scale > 0.6) {
      scale *= 0.8;
      slow = 0;
      resize();
    }

    if (!state.dragging && !still.matches) time += Math.min(delta, 50) / 1000;
    const sway = still.matches ? 0 : Math.sin(time * 0.35) * 0.45;
    gl.uniform2f(uniform.uResolution, canvas.width, canvas.height);
    gl.uniform2f(uniform.uOrbit, state.yaw + sway, state.pitch);
    gl.uniform1f(uniform.uRoughness, state.roughness);
    gl.uniform1i(uniform.uView, state.view);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!still.matches) request();
  };

  const request = () => {
    if (!frame && state.visible) frame = requestAnimationFrame(draw);
  };

  canvas.addEventListener("pointerdown", (event) => {
    state.dragging = true;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!state.dragging) return;
    state.yaw -= event.movementX * 0.008;
    state.pitch = Math.min(1.2, Math.max(0.03, state.pitch + event.movementY * 0.006));
    request();
  });
  for (const type of ["pointerup", "pointercancel"]) canvas.addEventListener(type, () => (state.dragging = false));

  stage.querySelectorAll("[name=view]").forEach((input) =>
    input.addEventListener("change", () => {
      state.view = Number(input.value);
      request();
    })
  );
  const roughness = stage.querySelector("[name=roughness]");
  roughness.addEventListener("input", () => {
    state.roughness = Number(roughness.value);
    request();
  });

  // the browser may restore form state on reload
  state.view = Number(stage.querySelector("[name=view]:checked").value);
  state.roughness = Number(roughness.value);

  new ResizeObserver(() => {
    resize();
    request();
  }).observe(canvas);
  new IntersectionObserver(([entry]) => {
    state.visible = entry.isIntersecting;
    last = 0;
    request();
  }).observe(canvas);
  still.addEventListener("change", request);

  stage.classList.add("is-live");
})();
