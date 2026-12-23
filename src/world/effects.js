import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { cameraConfig } from '../config/camera.js';
import { graphics } from '../config/graphics.js';

// 가장자리 번짐, 바람 줄, 색감
const SpeedShader = {
  uniforms: { tDiffuse: { value: null }, blur: { value: 0 }, lines: { value: 0 }, boost: { value: 0 }, time: { value: 0 }, aspect: { value: 1 }, contrast: { value: 1 }, saturation: { value: 1 }, hazeAt: { value: new THREE.Vector4() }, haze: { value: new THREE.Vector4() } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    varying vec2 vUv; uniform sampler2D tDiffuse; uniform float blur, lines, boost, time, aspect, contrast, saturation;
    uniform vec4 hazeAt, haze; // 뜨거운 공기의 두 끝, (크기, 세기, 충격 고리 크기, 고리 세기)
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    vec2 shimmer(vec2 uv) {
      vec2 k = vec2(aspect, 1.0), p = (uv - hazeAt.xy) * k, line = (hazeAt.zw - hazeAt.xy) * k;
      vec2 off = vec2(0.0);
      float t = clamp(dot(p, line) / (dot(line, line) + 1e-6), 0.0, 1.0);
      float in1 = 1.0 - smoothstep(0.3, 1.0, length(p - line * t) / (haze.x * (0.7 + 0.8 * t) + 1e-5));
      vec2 q = p / (haze.x + 1e-5) * 3.2 - vec2(0.0, 0.0);
      vec2 flow = line / (length(line) + 1e-5) * time * 9.0;
      off += (vec2(soft(q - flow), soft(q - flow + 37.0)) - 0.5) * in1 * haze.x * 0.085 * haze.y;
      float r = length(p), w = haze.x * 0.55 + 1e-5;
      off -= p / (r + 1e-5) * exp(-pow((r - haze.z) / w, 2.0)) * haze.x * 0.16 * haze.w;
      return uv + off / k;
    }
    void main() {
      vec2 at = haze.y + haze.w > 0.001 ? shimmer(vUv) : vUv;
      vec2 c = vUv - vec2(0.5, 0.54);
      float r = length(c * vec2(aspect, 1.0)) / length(vec2(aspect, 1.0) * 0.5);
      float amt = blur * smoothstep(0.28, 1.0, r) * 0.085;
      vec3 col = vec3(0.0);
      if (amt > 0.0005) {
        float j = h(gl_FragCoord.xy) - 0.5;
        for (int i = 0; i < 9; i++) col += texture2D(tDiffuse, at - c * amt * ((float(i) + j) / 8.0)).rgb;
        col /= 9.0;
      } else col = texture2D(tDiffuse, at).rgb;
      if (lines > 0.01) {
        float a = atan(c.y, c.x * aspect);
        float id = floor(a * 38.0);
        float sp = 2.2 + h(vec2(id, 1.0)) * 2.5;
        float ph = fract(h(vec2(id, 7.0)) - time * sp);
        float across = 1.0 - abs(fract(a * 38.0) - 0.5) * 2.0;
        float seg = smoothstep(0.0, 0.05, r - 0.45 - ph * 0.75) * smoothstep(0.22, 0.05, r - 0.45 - ph * 0.75);
        float on = step(0.72, h(vec2(id, floor(h(vec2(id, 7.0)) - time * sp))));
        col += vec3(0.85, 0.95, 1.0) * seg * on * pow(across, 3.0) * lines * 0.22 * smoothstep(0.45, 0.9, r);
      }
      col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, saturation);
      col = 0.18 * pow(max(col, 0.0) / 0.18, vec3(contrast));
      col *= 1.0 - 0.22 * smoothstep(0.55, 1.15, r);
      col = mix(col, col * vec3(0.9, 1.02, 1.12), boost * 0.5 * smoothstep(0.2, 0.9, r));
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export function createEffects(renderer, scene, camera) {
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  const speed = new ShaderPass(SpeedShader);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(undefined, graphics.bloom, graphics.bloomRadius, graphics.bloomFrom);
  // 아주 밝은 점 하나가 화면 전체로 번쩍이지 않게 자른다
  const filter = bloom.materialHighPassFilter;
  filter.fragmentShader = filter.fragmentShader.replace(/vec4 texel = ([^;]+);/, 'vec4 texel = min($1, vec4(8.0));')
    .replace(/luminance\([^)]*\)/, 'max(texel.r, max(texel.g, texel.b)) * 0.75'); // 빨간 브레이크등도 번지게 가장 센 색으로 잰다
  composer.addPass(bloom);
  composer.addPass(speed);
  composer.addPass(new OutputPass());
  const u = speed.uniforms;
  return {
    setLevel(level) {
      bloom.enabled = level.bloom;
    },
    resize(w, h, ratio) {
      composer.setPixelRatio(ratio);
      composer.setSize(w, h);
      u.aspect.value = w / h;
    },
    render(dt, speedK, boostK, hot) {
      u.time.value = (u.time.value + dt) % 100;
      u.blur.value = (Math.max(0, speedK - 0.25) * 1.1 + boostK * 0.5) * cameraConfig.blur;
      u.lines.value = (Math.max(0, speedK - 0.5) * 1.3 + boostK * 0.8) * cameraConfig.lines;
      u.boost.value = boostK;
      u.haze.value.set(0, 0, 0, 0);
      if (hot?.power) {
        u.hazeAt.value.set(hot.from.x, hot.from.y, hot.to.x, hot.to.y).multiplyScalar(0.5).addScalar(0.5);
        u.haze.value.set(hot.size, hot.power, hot.ringSize, hot.ring);
      }
      u.contrast.value = graphics.contrast;
      u.saturation.value = graphics.saturation;
      bloom.strength = graphics.bloom;
      bloom.threshold = graphics.bloomFrom;
      bloom.radius = graphics.bloomRadius;
      composer.render(dt);
    },
  };
}
