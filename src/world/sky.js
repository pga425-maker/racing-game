import * as THREE from 'three';

export const SUN = new THREE.Vector3(0.639, 0.614, 0.463).normalize(); // 하늘 사진 속 해와 같은 방향
export const HAZE = new THREE.Color(0.50, 0.68, 0.84);

export function createSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { sun: { value: SUN }, haze: { value: HAZE }, time: { value: 0 } },
    vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `
      varying vec3 d; uniform vec3 sun; uniform vec3 haze; uniform float time;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += n(p) * a; p = p * 2.07 + 3.1; a *= 0.5; } return s; }
      void main() {
        vec3 v = normalize(d);
        float y = max(v.y, 0.0);
        vec3 col = mix(haze, vec3(0.20, 0.44, 0.78), 1.0 - exp(-y * 5.5));
        col = mix(col, vec3(0.085, 0.24, 0.56), smoothstep(0.12, 0.95, y));
        float s = max(dot(v, sun), 0.0);
        vec2 cp = v.xz / (y + 0.16);
        float c = fbm(cp * vec2(0.55, 1.5) + 4.0);
        float wisps = smoothstep(0.52, 0.86, c) * smoothstep(0.02, 0.25, y) * 0.3;
        col = mix(col, vec3(0.95, 0.97, 1.0), wisps);
        // 뭉게구름: 해 쪽으로 조금 옮겨 다시 재서 밝은 면과 그늘을 나눈다
        if (v.y > 0.012) {
          vec2 q = v.xz / (v.y + 0.09) * 0.62 + vec2(time * 0.004, 7.3);
          float big = n(q * 0.45 + 2.0);
          float from = 0.60 - big * 0.2;
          float dens = fbm(q);
          float cover = smoothstep(from, from + 0.13, dens);
          if (cover > 0.001) {
            float toSun = fbm(q + normalize(sun.xz) * 0.16 + 0.02);
            float lit = clamp(0.62 + (dens - toSun) * 3.2, 0.0, 1.0);
            float thick = smoothstep(from + 0.05, from + 0.34, dens);
            vec3 cloud = mix(vec3(0.52, 0.61, 0.73), vec3(1.12, 1.07, 1.0), lit) * (1.0 - 0.16 * thick * (1.0 - lit));
            cloud += vec3(1.0, 0.85, 0.6) * pow(s, 10.0) * (1.0 - thick) * 0.7; // 해 근처 가장자리가 빛난다
            cloud = mix(haze * 1.12, cloud, smoothstep(0.01, 0.2, v.y));
            col = mix(col, cloud, cover * smoothstep(0.012, 0.09, v.y) * 0.92);
          }
        }
        col += vec3(1.0, 0.86, 0.66) * (pow(s, 6.0) * 0.12 + pow(s, 60.0) * 0.35 + pow(s, 900.0) * 3.0);
        col += vec3(1.0, 0.95, 0.85) * smoothstep(0.99982, 0.9999, s) * 40.0;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  mesh.update = (dt) => (mat.uniforms.time.value += dt);
  return mesh;
}

export function createSun() {
  const light = new THREE.DirectionalLight(0xffe6c4, 4.0);
  light.castShadow = true;
  const c = light.shadow.camera;
  const R = 55;
  c.left = c.bottom = -R;
  c.right = c.top = R;
  c.near = 10;
  c.far = 420;
  light.shadow.bias = -0.0004;
  // 그림자가 차를 따라다니되, 칸에 맞춰 움직여서 떨리지 않게 한다
  const view = new THREE.Matrix4().lookAt(SUN, new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
  const inv = view.clone().invert();
  const p = new THREE.Vector3();
  let texel = 1;
  light.setDetail = (size) => { // 그림자 그림의 가로세로 칸 수
    light.shadow.mapSize.set(size, size);
    light.shadow.map?.dispose();
    light.shadow.map = null;
    texel = (R * 2) / size;
    light.shadow.normalBias = texel * 1.5;
  };
  light.setDetail(2048);
  light.follow = (target) => {
    p.copy(target).applyMatrix4(inv);
    p.x = Math.round(p.x / texel) * texel;
    p.y = Math.round(p.y / texel) * texel;
    p.applyMatrix4(view);
    light.target.position.copy(p);
    light.position.copy(p).addScaledVector(SUN, 200);
    light.target.updateMatrixWorld();
  };
  return light;
}
