import * as THREE from 'three';

// 차 재질. Blender에서 온 단색 재질에 풍경 반사와 무늬를 더한다.
// 재질 이름(paint, gloss, tire, disc…)만 맞으면 다른 차에도 그대로 쓴다.
const HEAD = `
  uniform samplerCube uLive; uniform vec3 uLiveAt; uniform mat4 uCarInv;
  uniform float uLiveOn, uLiveTop, uGround, uTouch, uSpin, uFlakes;
  varying vec3 vCarW, vCarL, vCarN;
  float carShade = 1.0; // 틈새는 덜 비친다
  float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; return fract(p * (p + p)); }
  vec3 h33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
  float near(float size) { return 1.0 - smoothstep(0.25, 0.9, length(fwidth(vCarL)) / size); } // 멀면 무늬를 지운다
  uniform vec3 uFire, uExits[2]; uniform float uPipe;
  // 배기구 불꽃이 뒤쪽 차체에 비치는 빛과 달아오른 배기구
  vec3 fireLight(vec3 color) {
    vec3 lp = (uCarInv * vec4(vCarW, 1.0)).xyz, sum = vec3(0.0); float hot = 0.0;
    if (lp.z > -1.2) return sum;
    vec3 n = normalize(vCarN + 1e-5);
    for (int i = 0; i < 2; i++) {
      vec3 to = uExits[i] + vec3(0.0, 0.0, -0.28) - lp;
      float d2 = dot(to, to);
      sum += (color + 0.03) * uFire * max(dot(n, to) / sqrt(d2 + 1e-4) * 0.8 + 0.2, 0.0) * 0.12 / (d2 + 0.03);
      vec3 q = lp - uExits[i];
      float tip = 1.0 - smoothstep(0.045, 0.062, length(q.xy));
      hot = max(hot, tip * smoothstep(0.14, -0.02, q.z));
    }
    return mix(sum, vec3(1.5, 0.2, 0.012), hot * uPipe);
  }
  uniform mat3 normalMatrix;
  vec3 tilt(vec3 n, vec3 slope) { return normalize(n - normalMatrix * slope); } // slope: 부품 기준으로 높아지는 쪽
`;

const REFLECT = `
  vec3 carReflect(vec3 d, float rough, vec3 still) {
    vec3 dir = d; float under = 0.0;
    vec3 lp = (uCarInv * vec4(vCarW, 1.0)).xyz, ld = mat3(uCarInv) * d;
    if (ld.y < -0.01) { // 아래로 튄 빛은 땅에 닿는 자리를 찾는다
      float t = max(lp.y - uGround, 0.02) / -ld.y;
      vec2 q = abs(lp.xz + ld.xz * t) - vec2(0.82, 2.0);
      float gap = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
      under = (1.0 - smoothstep(-0.35, 0.55, gap)) * uTouch; // 차 밑 그늘
      dir = mix(normalize(vCarW + d * min(t, 60.0) - uLiveAt), d, smoothstep(20.0, 60.0, t));
    }
    vec3 c = still;
    if (uLiveOn > 0.0) {
      float lod = uLiveTop * rough * (1.7 - 0.7 * rough) * 0.8;
      vec3 live = min(textureLod(uLive, dir, lod).rgb, vec3(14.0)) * uLiveOn;
      c = mix(live, still, smoothstep(0.4, 0.75, rough));
    }
    return c * (1.0 - 0.85 * under) * carShade;
  }`;

// three의 반사 함수가 돌려주는 값만 바꾼다
const MIRROR = `${REFLECT}\n${THREE.ShaderChunk.envmap_physical_pars_fragment.replace(
  /(envMapRotation \* reflectVec[^;]*;\s*)return envMapColor\.rgb \* envMapIntensity;/,
  '$1return carReflect( reflectVec, roughness, envMapColor.rgb * envMapIntensity );',
)}`;

// 차에 지는 그림자는 16번 재서 톱니를 없앤다
const SHADOW = THREE.ShaderChunk.shadowmap_pars_fragment.replace(/shadow = \(\s*texture[\s\S]*?\) \* 0\.2;/, `shadow = 0.0;
  for (int i = 0; i < 16; i++) shadow += texture(shadowMap, vec3(shadowCoord.xy + (vec2(i % 4, i / 4) - 1.5) * texelSize * shadowRadius, shadowCoord.z)) / 16.0;`);

// 비스듬히 짠 탄소 섬유
const carbon = `{
    vec3 w = abs(vCarN);
    vec3 U = w.x > w.y && w.x > w.z ? vec3(0, 0, 1) : vec3(1, 0, 0), V = w.y > w.z && w.y >= w.x ? vec3(0, 0, 1) : vec3(0, 1, 0);
    vec2 uv = vec2(dot(vCarL, U), dot(vCarL, V)) / 0.005;
    vec2 cell = floor(uv), f = fract(uv) - 0.5;
    float over = step(1.5, mod(cell.x + cell.y, 4.0));
    float k = near(0.005);
    float across = mix(f.y, f.x, over);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.011, 0.012, 0.014) + vec3(0.020, 0.021, 0.024) * over * (1.0 - 2.0 * across * across), k);
    roughnessFactor = mix(roughnessFactor, 0.36, k);
    normal = tilt(normal, mix(V, U, over) * -across * 0.5 * k);
  }`;

const paint = `{
    float face = saturate(dot(normal, normalize(vViewPosition)));
    diffuseColor.rgb *= mix(vec3(0.6, 0.34, 0.4), vec3(1.16, 1.08, 1.08), pow(face, 0.75)); // 비스듬히 보면 깊어지는 색
    vec3 fine = (h33(floor(vCarL * 1500.0)) - 0.5) * near(0.0009), wide = (h33(floor(vCarL * 600.0) + 7.0) - 0.5) * near(0.0022);
    normal = normalize(normal + (fine * 2.2 + wide * 1.4) * uFlakes);
  }`;

// 바퀴 부품: x가 바퀴 축
const rings = (size, amount) => `{
    float r = length(vCarL.yz), k = near(${size}), id = floor(r / ${size});
    normal = tilt(normal, vec3(0.0, vCarL.yz) / r * (h11(id) - 0.5) * ${amount} * k);
    diffuseColor.rgb *= 1.0 + (h11(id + 40.0) - 0.5) * 0.35 * k;
  }`;

const tire = `{
    float r = length(vCarL.yz), still = 1.0 - smoothstep(5.0, 16.0, uSpin);
    float a0 = atan(-vCarL.z, vCarL.y) / 6.2831853, a1 = fract(a0 + 0.5) - 0.5, a2 = fract(a0);
    float a = fwidth(a1) <= fwidth(a2) ? a1 : a2;
    float side = smoothstep(0.55, 0.8, abs(vCarN.x)) * step(0.262, r);
    vec2 uv = vec2(a, (r - 0.264) / 0.068);
    float ink = texture2D(uTire, uv).r * side * still;
    float ribs = side * (0.5 + 0.5 * sin(r * 1500.0)) * near(0.004) * 0.25;
    vec3 Rd = vec3(0.0, vCarL.yz) / r, Td = vec3(0.0, Rd.z, -Rd.y); // 바깥쪽, 시계 방향
    float hu = texture2D(uTire, uv + vec2(0.0005, 0.0)).r - texture2D(uTire, uv - vec2(0.0005, 0.0)).r;
    float hv = texture2D(uTire, uv + vec2(0.0, 0.014)).r - texture2D(uTire, uv - vec2(0.0, 0.014)).r;
    // 바닥 닿는 면: 비스듬한 홈
    float top = (1.0 - smoothstep(0.35, 0.6, abs(vCarN.x))) * smoothstep(0.318, 0.326, r);
    float s = (fract(a * 72.0 + abs(vCarL.x) * 5.0) - 0.5) * 0.0297;
    float cutw = (1.0 - smoothstep(0.0011, 0.0024, abs(s))) * smoothstep(0.012, 0.02, abs(vCarL.x)) * top * still * near(0.008);
    diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 + ribs), vec3(0.075), ink * 0.8);
    diffuseColor.rgb *= 1.0 - 0.85 * cutw;
    roughnessFactor = mix(roughnessFactor, 0.62, ink);
    normal = tilt(normal, ((Td * hu + Rd * hv) * side * 0.9 + Rd * cos(r * 1500.0) * side * near(0.004) * 0.12 + Td * sign(s) * cutw * 0.8) * mix(1.0, still, side));
  }`;

const DETAIL = { paint, gloss: carbon, tire, disc: rings('0.0016', '0.34'), cutface: rings('0.0012', '0.10') };

let letters = null;
function tireLetters() {
  if (letters) return letters;
  const c = document.createElement('canvas');
  c.width = 4096;
  c.height = 128;
  const g = c.getContext('2d');
  letters = new THREE.CanvasTexture(c);
  const draw = () => {
    g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = '#fff';
    g.textBaseline = 'middle';
    for (const x of [0, 2048]) {
      g.font = '800 84px Saira, sans-serif';
      g.letterSpacing = '14px';
      g.fillText('OVERDRIVE', x + 120, 68);
      g.font = '600 46px Saira, sans-serif';
      g.letterSpacing = '6px';
      g.fillText('OD-1  280/35 R20', x + 1080, 68);
      for (let i = 0; i < 9; i++) g.fillRect(x + 1660 + i * 26, 40, 10, 56);
    }
    letters.needsUpdate = true;
  };
  Promise.all(['800 84px Saira', '600 46px Saira'].map((f) => document.fonts.load(f))).then(draw, draw);
  letters.wrapS = THREE.RepeatWrapping;
  letters.anisotropy = 8;
  return letters;
}

export function dressCar(model, uniforms) {
  const done = new Set();
  model.traverse((o) => {
    if (!o.isMesh || done.has(o.material)) return;
    done.add(o.material);
    dress(o.material, uniforms);
  });
}

function dress(m, uniforms) {
  const detail = DETAIL[m.name] ?? '';
  if (m.name === 'paint') m.metalness = 0.2;
  if (m.name === 'gloss') m.clearcoat = 0.5; // 하늘이 너무 비치면 탄소 무늬가 안 보인다
  m.customProgramCacheKey = () => `car-${detail ? m.name : 'plain'}`; // 무늬 없는 재질은 같이 써서 빨리 켜진다
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    if (m.name === 'tire') sh.uniforms.uTire = { value: tireLetters() };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCarW, vCarL, vCarN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vCarL = position; vCarN = normal; vCarW = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>${HEAD}${m.name === 'tire' ? '\nuniform sampler2D uTire;' : ''}`)
      .replace('#include <envmap_physical_pars_fragment>', MIRROR)
      .replace('#include <shadowmap_pars_fragment>', SHADOW)
      .replace('#include <color_fragment>', `#include <color_fragment>
        #ifdef USE_COLOR
          carShade = smoothstep(0.25, 0.9, vColor.r);
        #endif`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += fireLight(diffuseColor.rgb);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${detail}`);
    if (!MIRROR.includes('return carReflect(') || !SHADOW.includes('i < 16')) console.error('차 반사나 그림자를 넣지 못했다: three 버전이 바뀌었는지 확인');
  };
}
