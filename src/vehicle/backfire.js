// 배기구 "펑": 올릴 때 한 번, 높은 회전수에서 액셀을 떼면 몇 번 더. 소리와 불꽃이 같이 쓴다
export class Backfire {
  constructor() {
    this.queue = [];
    this.gas = 0;
    this.time = 0;
  }

  // 이번 화면에서 터진 세기 목록을 돌려준다
  update(dt, car, input, events) {
    this.time += dt;
    const { level } = car.gearbox;
    for (const e of events) if (e !== 'down' && level > 0.6) this.queue.push({ at: this.time + 0.03, power: e === 'perfect' ? 1 : 0.75 });
    if (this.gas && !input.gas && level > 0.55 && car.speed > 8) {
      const n = 1 + Math.floor(Math.random() * 3.4 * level);
      for (let i = 0; i < n; i++) this.queue.push({ at: this.time + 0.09 + Math.random() * 0.65, power: 0.25 + Math.random() * 0.35 });
    }
    this.gas = input.gas;
    const out = this.queue.filter((q) => q.at <= this.time).map((q) => q.power);
    if (out.length) this.queue = this.queue.filter((q) => q.at > this.time);
    return out;
  }
}
