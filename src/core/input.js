// 한글 입력 상태에서도 되도록 글자가 아니라 키 위치(event.code)로 읽는다.
const HOLD = {
  KeyW: 'gas', ArrowUp: 'gas',
  KeyS: 'brake', ArrowDown: 'brake',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'handbrake',
  ShiftLeft: 'boost',
  KeyV: 'lookBack',
};
const PRESS = { KeyR: 'reset', KeyC: 'camera', KeyQ: 'gearDown', KeyE: 'gearUp', Escape: 'pause', Space: 'handbrakeTap' };

export class Input {
  constructor(target = window) {
    this.keys = new Set();
    this.presses = [];
    target.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement && e.target.type !== 'checkbox' && e.target.type !== 'range') return;
      const known = HOLD[e.code] || PRESS[e.code];
      if (!known) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      if (!e.repeat && !this.keys.has(e.code) && PRESS[e.code]) this.presses.push(PRESS[e.code]);
      if (HOLD[e.code]) this.keys.add(e.code);
    });
    target.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (HOLD[e.code]) e.preventDefault();
    });
    target.addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => document.hidden && this.clear());
  }

  clear() {
    this.keys.clear();
    this.presses.length = 0;
  }

  held(name) {
    for (const code of this.keys) if (HOLD[code] === name) return true;
    return false;
  }

  takePresses() {
    return this.presses.splice(0);
  }

  // steer: 왼쪽 +1, 오른쪽 -1
  drive() {
    return {
      gas: this.held('gas') ? 1 : 0,
      brake: this.held('brake') ? 1 : 0,
      steer: (this.held('left') ? 1 : 0) - (this.held('right') ? 1 : 0),
      handbrake: this.held('handbrake'),
      boost: this.held('boost'),
    };
  }
}
