// 속도, 기어, 회전수 바늘, 부스트 통
const START = -220, SWEEP = 260; // 바늘이 도는 범위(도)
const polar = (deg, r) => {
  const a = (deg * Math.PI) / 180;
  return [120 + Math.cos(a) * r, 120 + Math.sin(a) * r];
};
const arc = (from, to, r) => {
  const [x0, y0] = polar(from, r), [x1, y1] = polar(to, r);
  return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
};

export class Hud {
  constructor(root, spec) {
    this.spec = spec;
    this.maxDial = Math.ceil(spec.maxRpm / 1000);
    const deg = (rpm) => START + (rpm / 1000 / this.maxDial) * SWEEP;
    this.deg = deg;
    let ticks = '';
    for (let i = 0; i <= this.maxDial * 2; i++) {
      const d = deg(i * 500), big = i % 2 === 0;
      const [a, b] = polar(d, 104), [c, e] = polar(d, big ? 92 : 98);
      const red = i * 500 >= spec.maxRpm * 0.9;
      ticks += `<line x1="${a}" y1="${b}" x2="${c}" y2="${e}" class="${red ? 'red' : ''}" stroke-width="${big ? 2.4 : 1.2}"/>`;
      if (big) {
        const [tx, ty] = polar(d, 79);
        ticks += `<text x="${tx}" y="${ty + 5}" class="${red ? 'red' : ''}">${i / 2}</text>`;
      }
    }
    root.innerHTML = `
      <div id="gauge">
        <div id="leds">${'<i></i>'.repeat(10)}</div>
        <svg viewBox="0 0 240 240">
          <circle cx="120" cy="120" r="112" class="glass"/>
          <path d="${arc(START, START + SWEEP, 108)}" class="ring"/>
          <path d="${arc(deg(spec.maxRpm * 0.9), START + SWEEP, 108)}" class="ring redline"/>
          <g class="ticks">${ticks}</g>
          <line id="needle" x1="120" y1="60" x2="120" y2="20"/>
        </svg>
        <div id="speed">0</div><div id="unit">km/h</div>
        <div id="gear">1</div><div id="mode">자동</div>
      </div>
      <div id="nitro"><span>NITRO</span><div><i></i></div></div>
      <div id="toast"></div>`;
    const q = (s) => root.querySelector(s);
    this.el = { speed: q('#speed'), gear: q('#gear'), mode: q('#mode'), needle: q('#needle'), nitro: q('#nitro'), bar: q('#nitro i'), toast: q('#toast'), leds: [...root.querySelectorAll('#leds i')] };
    this.shown = {};
  }

  set(key, el, value) {
    if (this.shown[key] === value) return;
    this.shown[key] = value;
    el.textContent = value;
  }

  toast(text, ms = 900) {
    this.el.toast.textContent = text;
    this.el.toast.classList.add('on');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.el.toast.classList.remove('on'), ms);
  }

  update(car) {
    const { el } = this;
    const g = car.gearbox;
    this.set('speed', el.speed, String(Math.round(car.vel.length() * 3.6)));
    this.set('gear', el.gear, car.reversing ? 'R' : String(g.gear));
    this.set('mode', el.mode, g.isAuto ? '자동' : '수동');
    const jitter = g.level > 0.985 ? Math.random() * 90 : 0;
    el.needle.setAttribute('transform', `rotate(${(this.deg(g.rpm - jitter) + 90).toFixed(2)} 120 120)`);
    // 초록에서 빨강으로 차오르면 올릴 때
    const lit = Math.round(Math.min(1, Math.max(0, (g.level - 0.6) / 0.33)) * 10);
    if (this.shown.lit !== lit) {
      this.shown.lit = lit;
      el.leds.forEach((l, i) => (l.className = i < lit ? (i < 4 ? 'g' : i < 7 ? 'y' : 'r') : ''));
    }
    el.bar.style.transform = `scaleX(${car.boost.toFixed(3)})`;
    el.nitro.classList.toggle('on', car.boosting);
    el.nitro.classList.toggle('fill', car.drift.active);
    for (const e of g.events.splice(0)) if (e === 'perfect') this.toast('딱 맞는 변속!');
  }
}
