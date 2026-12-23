// 개발할 때만 보이는 조절 막대와 fps
import GUI from 'lil-gui';
import Stats from 'stats-gl';
import { driving } from '../config/driving.js';
import { cameraConfig } from '../config/camera.js';
import { sound } from '../config/sound.js';
import { graphics } from '../config/graphics.js';
import { effects } from '../config/effects.js';

const defaults = { ...driving };
const camDefaults = { ...cameraConfig };
const soundDefaults = { ...sound };
const fxDefaults = { ...effects };
const lookDefaults = { ...graphics };

export function createTuning({ car, course, renderer, chase }) {
  const stats = new Stats({ trackGPU: false, horizontal: true });
  document.body.appendChild(stats.dom);
  stats.init(renderer);

  const gui = new GUI({ title: '조절 막대 (개발용)', width: 300 });
  const add = (folder, key, min, max, step, name) => {
    const c = min === undefined ? folder.add(driving, key) : folder.add(driving, key, min, max, step);
    return (name ? c.name(name) : c).listen();
  };

  const test = gui.addFolder('시험');
  test.add(driving, 'test500').name('500km/h 엔진').listen();
  const actions = {
    go500() {
      driving.test500 = true;
      course.setHint?.(course.start.index);
      const p = course.start;
      car.place(p.pos, p.quat, 500 / 3.6);
      chase.snap();
    },
    fillBoost: () => (car.boost = 1),
    copy: () => copyChanged(),
    reset() {
      Object.assign(driving, defaults);
      Object.assign(cameraConfig, camDefaults);
      Object.assign(sound, soundDefaults);
      Object.assign(effects, fxDefaults);
      Object.assign(graphics, lookDefaults);
      gui.controllersRecursive().forEach((c) => c.updateDisplay());
      car.applyTuning();
    },
  };
  test.add(actions, 'go500').name('▶ 출발선에서 500km/h로 바로 출발');
  test.add(actions, 'fillBoost').name('부스트 채우기');

  const drive = gui.addFolder('달리기');
  add(drive, 'autoGear').name('자동 기어');
  add(drive, 'enginePower', 0.3, 3, 0.05, '엔진 힘');
  add(drive, 'brakeDecel', 5, 35, 0.5, '브레이크');
  add(drive, 'steerLow', 15, 50, 1, '핸들 각도(저속)');
  add(drive, 'steerHighSpeed', 0.3, 2, 0.05, '핸들 세기(고속)');
  add(drive, 'steerIn', 1, 15, 0.5, '핸들 꺾는 빠르기');
  add(drive, 'steerOut', 1, 20, 0.5, '핸들 푸는 빠르기');
  add(drive, 'gravity', 8, 20, 0.5, '중력');

  const grip = gui.addFolder('바퀴 마찰');
  add(grip, 'gripFront', 0.5, 4, 0.05, '앞바퀴');
  add(grip, 'gripRear', 0.5, 4, 0.05, '뒷바퀴');
  add(grip, 'sideStiffness', 0.1, 1.5, 0.05, '옆 방향');
  add(grip, 'downforce', 0, 2.5, 0.05, '고속에서 눌리는 힘');

  const drift = gui.addFolder('드리프트');
  add(drift, 'driftAssist', 0, 1, 0.05, '도움');
  add(drift, 'driftAngle', 10, 45, 1, '기본 각도');
  add(drift, 'driftMaxAngle', 25, 70, 1, '최대 각도');
  add(drift, 'driftKick', 0, 4, 0.1, '시작할 때 도는 세기');
  add(drift, 'driftGripRear', 0.4, 2.5, 0.05, '뒷바퀴 마찰');
  add(drift, 'driftTurn', 0.4, 2, 0.05, '길이 휘는 정도');
  add(drift, 'driftSpeedLoss', 0, 4, 0.1, '속도 손실');
  add(drift, 'handbrakeDecel', 2, 25, 0.5, 'Space 길게 감속');

  const boost = gui.addFolder('부스트');
  add(boost, 'boostAccel', 2, 30, 0.5, '힘');
  add(boost, 'boostTopSpeed', 300, 500, 10, '최고 속도');
  add(boost, 'boostDrain', 0.05, 1, 0.01, '쓰는 빠르기');
  add(boost, 'boostFill', 0.02, 0.6, 0.01, '차는 빠르기');

  const cam = gui.addFolder('카메라와 속도감');
  for (const [k, min, max, step, name] of [
    ['yawLag', 1, 20, 0.5, '따라오는 빠르기'], ['driftLook', 0, 1, 0.05, '드리프트 때 보는 방향'], ['fovSpeed', 0, 20, 1, '속도로 넓어짐'],
    ['fovBoost', 0, 15, 1, '부스트로 넓어짐'], ['shake', 0, 3, 0.1, '흔들림'], ['blur', 0, 2, 0.1, '번짐'], ['lines', 0, 2, 0.1, '바람 줄'],
  ]) cam.add(cameraConfig, k, min, max, step).name(name);

  const audio = gui.addFolder('소리 크기');
  for (const [k, name] of [['master', '전체'], ['engine', '엔진'], ['wind', '바람'], ['tire', '타이어'], ['turbo', '터보'], ['pop', '배기 펑'], ['boost', '부스트'], ['road', '바퀴 구름'], ['room', '바깥 울림']]) {
    audio.add(sound, k, 0, 2, 0.05).name(name);
  }
  audio.add(sound, 'topRpm', 3500, 7500, 100).name('엔진 높낮이(낮을수록 묵직)');
  const fx = gui.addFolder('연기와 자국');
  fx.add(effects, 'smoke', 0, 2, 0.05).name('연기 진하기');
  fx.add(effects, 'smokeRate', 0, 80, 1).name('연기 양');
  fx.add(effects, 'smokeLife', 0.3, 4, 0.1).name('연기 남는 시간(초)');
  fx.add(effects, 'marks', 0, 1, 0.02).name('자국 진하기');

  const flame = gui.addFolder('부스트 불꽃');
  for (const [k, name] of [['boostLength', '길이'], ['boostBright', '밝기'], ['boostGlow', '비치는 빛'], ['boostSparks', '불똥'], ['boostHaze', '아지랑이']]) {
    flame.add(effects, k, 0, 2, 0.05).name(name);
  }

  const look = gui.addFolder('차 화질');
  for (const [k, max, name] of [['reflect', 2, '반사 밝기'], ['contact', 1, '차 밑 그늘'], ['flakes', 0.4, '페인트 가루'], ['bloom', 1, '빛 번짐'], ['bloomFrom', 4, '번지기 시작하는 밝기'], ['contrast', 1.4, '대비'], ['saturation', 1.5, '색 진하기']]) {
    look.add(graphics, k, 0, max, 0.01).name(name);
  }

  const susp = gui.addFolder('서스펜션');
  add(susp, 'suspStiffness', 20, 150, 1, '세기');
  add(susp, 'suspDamping', 0.05, 1, 0.01, '흔들림 잡기');
  add(susp, 'suspLength', 0.15, 0.5, 0.01, '길이');
  add(susp, 'comHeight', 0.1, 0.8, 0.01, '무게중심 높이');
  for (const f of [grip, boost, cam, audio, fx, flame, look, susp]) f.close();
  gui.close(); // 제목을 누르면 펼쳐진다

  gui.add(actions, 'reset').name('처음 값으로');
  const copyButton = gui.add(actions, 'copy').name('📋 바뀐 값 복사');

  gui.onChange(() => car.applyTuning());
  // 막대를 만진 뒤에도 키보드가 바로 차로 가게 한다
  gui.domElement.addEventListener('pointerup', () => setTimeout(() => document.activeElement?.blur?.(), 0));

  async function copyChanged() {
    const changed = Object.fromEntries(Object.entries(driving).filter(([k, v]) => k !== 'test500' && v !== defaults[k]));
    for (const [k, v] of Object.entries(cameraConfig)) if (v !== camDefaults[k]) changed[k] = v;
    for (const [now, first] of [[sound, soundDefaults], [effects, fxDefaults], [graphics, lookDefaults]]) for (const [k, v] of Object.entries(now)) if (v !== first[k]) changed[k] = v;
    const text = JSON.stringify(changed, null, 2);
    let ok = true;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      ok = false;
      window.prompt('이 글자를 복사하세요', text);
    }
    if (ok) copyButton.name(Object.keys(changed).length ? '✅ 복사했어요' : '바뀐 값이 없어요');
    setTimeout(() => copyButton.name('📋 바뀐 값 복사'), 1500);
    return text;
  }

  return { update: () => stats.update(), copyChanged };
}
