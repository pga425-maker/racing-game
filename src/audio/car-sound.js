import { sound as cfg } from '../config/sound.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const urls = import.meta.glob('../assets/sounds/*.wav', { eager: true, query: '?url', import: 'default' });
const RPMS = [1000, 1700, 2600, 3700, 5000, 6400, 8000]; // art/sounds.py와 같게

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
    this.engine = this.gain(1, this.master);
    this.chop = this.gain(1, this.engine);
    const when = this.ctx.currentTime + 0.05;
    this.layers = [];
    RPMS.forEach((rpm, i) => {
      for (const load of [1, 0]) {
        const g = this.gain(0, this.chop);
        const src = this.loop(this.buffers[`engine-${load ? 'on' : 'off'}-${rpm}`], g, when);
        src.playbackRate.value = 1000 / rpm;
        this.layers.push({ i, rpm, load, g, src });
      }
    });
    // 터보 휘파람
    this.whistle = this.gain(0, this.engine);
    this.osc = this.ctx.createOscillator();
    this.osc.frequency.value = 2000;
    this.osc.connect(this.whistle);
    this.osc.start();
    this.hiss = this.filter('bandpass', 2000, 9);
    this.loop(this.noise, this.hiss, undefined, 1.3);
    this.hiss.connect(this.gain(2.2, this.whistle));
  }

  buildAir() {
    this.windLow = this.filter('lowpass', 300, 0.4);
    this.windCut = this.filter('highpass', 60, 0.5);
    this.wind = this.gain(0, this.master);
    this.windLow.connect(this.windCut).connect(this.wind);
    this.loop(this.noise, this.windLow);

    this.roadLow = this.filter('lowpass', 180, 0.6);
    this.road = this.gain(0, this.master);
    this.roadLow.connect(this.road);
    this.loop(this.noise, this.roadLow, undefined, 2.1);

    this.tire = this.gain(0, this.master);
    this.screech = this.loop(this.buffers.screech, this.tire);
    this.gravelBand = this.filter('bandpass', 900, 0.6);
    this.gravel = this.gain(0, this.master);
    this.gravelBand.connect(this.gravel);
    this.loop(this.noise, this.gravelBand, undefined, 3.7);

    this.boostBand = this.filter('bandpass', 420, 0.5);
    this.boost = this.gain(0, this.master);
    this.boostBand.connect(this.boost);
    this.loop(this.noise, this.boostBand, undefined, 0.7);
  }

  // 짧게 한 번 나는 소리
  shot(name, volume, rate = 1) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.buffers[name];
    s.playbackRate.value = rate;
    s.connect(this.gain(volume, this.master));
    s.start();
  }

  pop(power) {
    this.shot(`pop${1 + Math.floor(Math.random() * 3)}`, power * cfg.pop * 0.6, 0.9 + Math.random() * 0.25);
  }

  // 액셀을 뗄 때 바람 빠지는 "푸슈"
  blowOff(power) {
    const t = this.ctx.currentTime;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const band = this.filter('bandpass', 3400, 1.1);
    band.frequency.setValueAtTime(3400, t);
    band.frequency.exponentialRampToValueAtTime(1100, t + 0.32);
    const g = this.gain(0, this.master);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(power * cfg.turbo * 0.4, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.36);
    s.connect(band).connect(g);
    s.start(t, Math.random() * 4);
    s.stop(t + 0.4);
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
    const rpm = Math.max(850, g.rpm + idle + this.blip * 2500 - (off ? 260 : 0));

    // 가까운 두 회전수 소리를 섞는다
    let k = 0;
    while (k < RPMS.length - 2 && rpm > RPMS[k + 1]) k++;
    const mix = clamp(Math.log(rpm / RPMS[k]) / Math.log(RPMS[k + 1] / RPMS[k]), 0, 1);
    const size = (0.5 + 0.5 * level) * cfg.engine;
    for (const l of this.layers) {
      const near = l.i === k ? 1 - mix : l.i === k + 1 ? mix : 0;
      const w = l.load ? Math.sqrt(this.load) : Math.sqrt(1 - this.load) * cfg.offGas;
      to(l.g.gain, near * w * size, 0.02);
      to(l.src.playbackRate, rpm / l.rpm, 0.018);
    }
    to(this.chop.gain, this.cut > 0 ? 0.18 : off ? 0.22 : 1, 0.008);
    const pitch = 1900 + 6200 * this.spool;
    to(this.osc.frequency, pitch, 0.05);
    to(this.hiss.frequency, pitch, 0.05);
    to(this.whistle.gain, 0.022 * this.spool ** 2 * cfg.turbo, 0.05);

    // 바람: 빠를수록 크고 날카롭다
    const v = kmh / cfg.windFull;
    const gust = 1 + 0.12 * Math.sin(this.time * 1.7) + 0.09 * Math.sin(this.time * 4.3 + 1);
    to(this.wind.gain, 0.5 * Math.min(v, 1.35) ** 2.3 * gust * cfg.wind, 0.08);
    to(this.windLow.frequency, 180 + 1500 * v * gust, 0.1);
    const ground = car.grounded / 4;
    to(this.road.gain, 0.55 * Math.min(v, 1) ** 0.8 * ground * cfg.road, 0.06);

    // 타이어
    const s = clamp((slip.tire - 0.1) / 0.6, 0, 1);
    to(this.tire.gain, s ** 0.8 * clamp(kmh / 45, 0.35, 1) * cfg.tire, 0.05);
    to(this.screech.playbackRate, 0.86 + 0.16 * s + clamp(kmh / 1400, 0, 0.14) + 0.02 * Math.sin(this.time * 7), 0.08);
    to(this.gravel.gain, slip.dirt * clamp(kmh / 120, 0, 1) * 0.55 * cfg.tire, 0.05);

    if (car.boosting && !this.boosting) this.shot('pop3', 0.5 * cfg.boost, 0.7);
    this.boosting = car.boosting;
    to(this.boost.gain, car.boosting ? 0.5 * cfg.boost : 0, car.boosting ? 0.06 : 0.12);
    to(this.boostBand.frequency, 380 + 500 * Math.min(v, 1.3), 0.1);

    for (const p of pops) this.pop(p);
    to(this.master.gain, cfg.master, 0.05);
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
