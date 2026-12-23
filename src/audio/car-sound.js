import { sound as cfg } from '../config/sound.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const urls = import.meta.glob('../assets/sounds/*.wav', { eager: true, query: '?url', import: 'default' });
const RPMS = [750, 1150, 1750, 2600, 3500, 4500, 5700]; // art/sounds.py와 같게

// 소리 파일 미리 받기. 소리를 켜는 건 첫 키 입력 뒤다
export async function loadSounds() {
  const files = {};
  await Promise.all(Object.entries(urls).map(async ([path, url]) => {
    const name = path.split('/').pop().replace('.wav', '');
    files[name] = await (await fetch(url)).arrayBuffer();
  }));
  return files;
}

// 브라우저에 맡기면 반복되는 곳에 틈이 생길 수 있어 직접 읽는다 (16비트, 한 채널)
function readWav(ctx, data) {
  const v = new DataView(data);
  let at = 12;
  let rate = 44100;
  while (v.getUint32(at, false) !== 0x64617461) {
    if (v.getUint32(at, false) === 0x666d7420) rate = v.getUint32(at + 12, true);
    at += 8 + v.getUint32(at + 4, true);
  }
  const n = v.getUint32(at + 4, true) / 2;
  const buf = ctx.createBuffer(1, n, rate);
  const out = buf.getChannelData(0);
  for (let i = 0; i < n; i++) out[i] = v.getInt16(at + 8 + i * 2, true) / 32768;
  return buf;
}

function noiseBuffer(ctx, seconds) {
  const buf = ctx.createBuffer(2, Math.round(ctx.sampleRate * seconds), ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return buf;
}

// 야외에서 들리는 짧은 울림. 왼쪽과 오른쪽을 다르게 해서 소리가 넓게 퍼진다
function outdoors(ctx) {
  const n = Math.round(ctx.sampleRate * 0.5);
  const buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let low = 0;
    for (let i = 0; i < n; i++) {
      const t = i / ctx.sampleRate;
      low += ((Math.random() * 2 - 1) - low) * (0.5 * Math.exp(-t * 5) + 0.08); // 뒤로 갈수록 먹먹하게
      d[i] = t < 0.008 ? 0 : low * Math.exp(-t * 11) * 0.22;
    }
    for (const [ms, g] of c ? [[13, 0.5], [29, 0.32], [47, 0.2]] : [[10, 0.5], [23, 0.34], [53, 0.18]]) d[Math.round((ms / 1000) * ctx.sampleRate)] += g;
    const power = Math.sqrt(d.reduce((sum, x) => sum + x * x, 0));
    for (let i = 0; i < n; i++) d[i] /= power; // 울림의 크기를 1로 맞춘다
  }
  return buf;
}

// 차 한 대의 소리. ctx는 진짜 스피커든 시험용 계산이든 된다
export class CarSound {
  constructor(ctx, files) {
    this.ctx = ctx;
    this.time = 0;
    this.load = 0;
    this.spool = 0;
    this.cut = 0; // 변속으로 끊긴 남은 시간
    this.blip = 0;
    this.gas = 0;
    this.boosting = false;
    this.buffers = Object.fromEntries(Object.entries(files).map(([k, d]) => [k, readWav(ctx, d)]));
    this.noise = noiseBuffer(ctx, 5);

    this.master = this.gain(cfg.master);
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -10;
    limit.knee.value = 8;
    limit.ratio.value = 8;
    limit.attack.value = 0.004;
    limit.release.value = 0.16;
    this.master.connect(limit).connect(ctx.destination);

    // 엔진과 타이어, 배기는 바깥 울림을 조금 섞는다
    this.room = this.gain(cfg.room, this.master);
    const space = ctx.createConvolver();
    space.normalize = false;
    space.buffer = outdoors(ctx);
    this.car = this.gain(1, this.master);
    this.car.connect(space).connect(this.room);

    this.buildEngine();
    this.buildAir();
  }

  gain(value, to) {
    const g = this.ctx.createGain();
    g.gain.value = value;
    if (to) g.connect(to);
    return g;
  }

  filter(type, freq, q = 0.7) {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  loop(buffer, to, when = this.ctx.currentTime + 0.02, offset = 0) {
    const s = this.ctx.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    s.connect(to);
    s.start(when, offset);
    return s;
  }

  // 회전수별 소리를 모두 같은 순간에 켜서 폭발 박자를 맞춰 둔다. 그래야 겹쳐도 울렁이지 않는다
  buildEngine() {
    this.engine = this.gain(1, this.car);
    this.chop = this.gain(1, this.engine);
    const when = this.ctx.currentTime + 0.05;
    this.layers = [];
    RPMS.forEach((rpm, i) => {
      for (const load of [1, 0]) {
        const g = this.gain(0, this.chop);
        const src = this.loop(this.buffers[`engine-${load ? 'on' : 'off'}-${rpm}`], g, when);
        src.playbackRate.value = RPMS[0] / rpm;
        this.layers.push({ i, rpm, load, g, src });
      }
    });
    // 터보가 도는 바람 소리
    this.whistle = this.gain(0, this.engine);
    this.hiss = this.filter('bandpass', 2000, 7);
    this.loop(this.noise, this.hiss, undefined, 1.3);
    this.hiss.connect(this.whistle);
  }

  // 같은 소리를 다른 자리에서 두 번 틀어 왼쪽, 오른쪽에 나눠 놓는다
  wide(name, to, rate = 1) {
    const { duration } = this.buffers[name];
    return [-1, 1].map((side) => {
      const pan = this.ctx.createStereoPanner();
      pan.pan.value = side * 0.7;
      pan.connect(to);
      const src = this.loop(this.buffers[name], pan, undefined, side > 0 ? duration * 0.43 : 0);
      src.rate = rate * (1 + side * 0.012);
      src.playbackRate.value = src.rate;
      return src;
    });
  }

  buildAir() {
    this.wind = this.gain(0, this.master);
    this.windTone = this.filter('lowpass', 400, 0.3);
    this.windTone.connect(this.wind);
    this.wide('wind', this.windTone);

    this.road = this.gain(0, this.master);
    this.roadTone = this.filter('lowpass', 700, 0.4);
    this.roadTone.connect(this.road);
    this.roads = this.wide('road', this.roadTone, 0.8);

    this.scrub = this.gain(0, this.car);
    this.scrubs = this.wide('tire-scrub', this.scrub, 0.9);
    this.squeal = this.gain(0, this.car);
    this.squeals = this.wide('tire-squeal', this.squeal);

    this.gravelBand = this.filter('bandpass', 700, 0.5);
    this.gravel = this.gain(0, this.master);
    this.gravelBand.connect(this.gravel);
    this.loop(this.noise, this.gravelBand, undefined, 3.7);

    this.boost = this.gain(0, this.car);
    this.boosts = this.wide('boost', this.boost, 0.85);
  }

  // 짧게 한 번 나는 소리
  shot(name, volume, rate = 1) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.buffers[name];
    s.playbackRate.value = rate;
    s.connect(this.gain(volume, this.car));
    s.start();
  }

  pop(power) {
    this.shot(`pop${1 + Math.floor(Math.random() * 4)}`, power * cfg.pop * 0.95, 0.88 + Math.random() * 0.22);
  }

  // 액셀을 뗄 때 터보 바람이 빠지는 "푸슈슉"
  blowOff(power) {
    this.shot('blowoff', power * cfg.turbo * 0.3, 0.8 + 0.12 * power + Math.random() * 0.08);
  }

  update(dt, car, input, slip, events, pops) {
    if (dt <= 0) return;
    this.time += dt;
    const t = this.ctx.currentTime;
    const to = (param, value, ease = 0.03) => param.setTargetAtTime(value, t, ease);
    const g = car.gearbox;
    const kmh = car.vel.length() * 3.6;
    const gas = car.reversing ? 0.6 : input.gas || car.boosting ? 1 : 0;

    for (const e of events) {
      if (e === 'down') this.blip = 0.14; // 내릴 때 회전수를 확 올린다
      else {
        this.cut = car.spec.shiftTime * (e === 'perfect' ? 0.5 : 1);
        if (this.spool > 0.5) this.blowOff(this.spool * 0.6);
      }
    }
    if (this.gas && !gas && this.spool > 0.35) this.blowOff(this.spool);
    this.gas = gas;
    this.cut = Math.max(0, this.cut - dt);
    this.blip = Math.max(0, this.blip - dt);

    const want = this.cut > 0 ? 0 : this.blip > 0 ? 1 : gas;
    this.load += (want - this.load) * (1 - Math.exp(-dt * (want > this.load ? 26 : 16)));
    const level = Math.min(g.level, 1);
    const spool = gas * level ** 1.1;
    this.spool += (spool - this.spool) * (1 - Math.exp(-dt * (spool > this.spool ? 3 : 4.5)));

    // 회전수 끝: 툭툭 끊긴다 (마지막 단에서는 그냥 버틴다)
    const limit = level > 0.985 && gas && g.gear < g.count && this.cut === 0;
    const off = limit && (this.time * cfg.limiterHz) % 1 < 0.45;
    const idle = level < 0.02 ? Math.sin(this.time * 5.1) * 14 + Math.sin(this.time * 2.3) * 11 : 0;
    // 계기판 바늘보다 낮은 회전수로 들려 준다. 그래야 낮고 묵직하다
    const needle = g.rpm + idle + this.blip * 2500 - (off ? 260 : 0);
    const rough = 1 + (0.004 + 0.006 * (1 - this.load)) * (Math.sin(this.time * 31) + Math.sin(this.time * 47.3)) * 0.5;
    const rpm = Math.max(620, (cfg.idleRpm + ((needle - 1000) / 7200) * (cfg.topRpm - cfg.idleRpm)) * rough);

    // 가까운 두 회전수 소리를 섞는다
    let k = 0;
    while (k < RPMS.length - 2 && rpm > RPMS[k + 1]) k++;
    const mix = clamp(Math.log(rpm / RPMS[k]) / Math.log(RPMS[k + 1] / RPMS[k]), 0, 1);
    const size = (0.42 + 0.58 * level ** 0.8) * cfg.engine;
    for (const l of this.layers) {
      const near = l.i === k ? 1 - mix : l.i === k + 1 ? mix : 0;
      const w = l.load ? Math.sqrt(this.load) : Math.sqrt(1 - this.load) * cfg.offGas;
      to(l.g.gain, near * w * size, 0.02);
      to(l.src.playbackRate, rpm / l.rpm, 0.018);
    }
    to(this.chop.gain, this.cut > 0 ? 0.18 : off ? 0.22 : 1, 0.008);
    to(this.hiss.frequency, 1500 + 4200 * this.spool, 0.06);
    to(this.whistle.gain, 0.16 * this.spool ** 2 * cfg.turbo, 0.06);

    // 바람: 빠를수록 크고 날카롭다
    const v = kmh / cfg.windFull;
    to(this.wind.gain, 1.0 * Math.min(v, 1.35) ** 2.2 * cfg.wind, 0.08);
    to(this.windTone.frequency, 250 + 3600 * Math.min(v, 1.4) ** 1.4, 0.1);
    const ground = car.grounded / 4;
    to(this.road.gain, 0.5 * Math.min(v, 1) ** 0.9 * ground * cfg.road, 0.06);
    to(this.roadTone.frequency, 350 + 1600 * Math.min(v, 1), 0.1);
    for (const r of this.roads) to(r.playbackRate, r.rate * (0.75 + 0.5 * Math.min(v, 1.2)), 0.1);

    // 타이어: 조금 미끄러지면 고무 긁히는 소리, 많이 미끄러지면 끼익
    const s = clamp((slip.tire - 0.06) / 0.6, 0, 1);
    const pace = clamp(kmh / 50, 0.3, 1);
    const cry = clamp((s - 0.25) / 0.6, 0, 1);
    to(this.scrub.gain, s ** 0.7 * pace * 0.75 * cfg.tire, 0.05);
    to(this.squeal.gain, cry ** 0.8 * pace * 0.8 * cfg.tire, 0.07);
    const strain = 0.84 + 0.1 * s + clamp(kmh / 1500, 0, 0.12);
    this.squeals.forEach((q, i) => to(q.playbackRate, q.rate * (strain + 0.018 * Math.sin(this.time * (2.3 + i) + i * 2)), 0.1));
    for (const q of this.scrubs) to(q.playbackRate, q.rate * (0.8 + 0.25 * s), 0.1);
    to(this.gravel.gain, slip.dirt * clamp(kmh / 120, 0, 1) * 0.55 * cfg.tire, 0.05);

    if (car.boosting && !this.boosting) this.shot('pop1', 0.45 * cfg.boost, 0.62);
    this.boosting = car.boosting;
    to(this.boost.gain, car.boosting ? 0.8 * cfg.boost : 0, car.boosting ? 0.07 : 0.16);
    for (const q of this.boosts) to(q.playbackRate, q.rate * (car.boosting ? 1.05 : 0.7), 0.25);

    for (const p of pops) this.pop(p);
    to(this.master.gain, cfg.master, 0.05);
    to(this.room.gain, cfg.room, 0.05);
  }
}

// 게임용: 첫 키나 클릭 뒤에 켜고, 일시정지하거나 창을 숨기면 멈춘다
export class GameSound {
  constructor() {
    this.car = null;
    this.paused = false;
    this.files = loadSounds();
    this.files.catch((err) => console.warn('소리 파일을 받지 못했어요', err));
    const start = () => this.start();
    for (const type of ['keydown', 'pointerdown']) addEventListener(type, start, { capture: true });
    document.addEventListener('visibilitychange', () => this.sync());
  }

  async start() {
    if (this.ctx) {
      if (this.ctx.state !== 'running') this.sync();
      return;
    }
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.sync();
    try {
      this.car = new CarSound(this.ctx, await this.files);
    } catch (err) {
      console.warn('소리를 켜지 못했어요', err);
    }
  }

  sync() {
    if (!this.ctx) return;
    if (this.paused || document.hidden) this.ctx.suspend();
    else this.ctx.resume();
  }

  update(dt, paused, ...state) {
    if (paused !== this.paused) {
      this.paused = paused;
      this.sync();
    }
    this.car?.update(dt, ...state);
  }
}
