// Esc 일시정지 화면. 마우스와 방향키, Enter, Esc 모두 된다.
export class PauseMenu {
  constructor({ onRestart, onGraphics, graphicsName }) {
    this.open = false;
    this.el = document.createElement('div');
    this.el.id = 'pause';
    this.el.innerHTML = `
      <div class="panel">
        <h1>일시정지</h1>
        <button data-act="resume">계속 달리기</button>
        <button data-act="restart">다시 시작</button>
        <button data-act="graphics">그래픽: ${graphicsName}</button>
        <p><b>W A S D · 방향키</b> 운전 <b>Space</b> 드리프트 <b>왼쪽 Shift</b> 부스트<br>
        <b>Q / E</b> 기어 <b>R</b> 도로로 리셋 <b>C</b> 시점 <b>V</b> 뒤 보기</p>
      </div>`;
    document.body.appendChild(this.el);
    this.buttons = [...this.el.querySelectorAll('button')];
    this.el.addEventListener('click', (e) => {
      const act = e.target.dataset?.act;
      if (!act) return;
      if (act === 'graphics') {
        e.target.textContent = `그래픽: ${onGraphics()}`;
        this.select(this.buttons.indexOf(e.target));
        e.target.blur();
        return;
      }
      this.toggle(false);
      if (act === 'restart') onRestart();
    });
    addEventListener('keydown', (e) => {
      if (!this.open || !['ArrowUp', 'ArrowDown', 'KeyW', 'KeyS', 'Enter', 'NumpadEnter'].includes(e.code)) return;
      e.preventDefault();
      if (e.code.endsWith('Enter')) this.buttons[this.index].click();
      else {
        const n = this.buttons.length;
        this.select((this.index + (e.code === 'ArrowUp' || e.code === 'KeyW' ? n - 1 : 1)) % n);
      }
    });
  }

  select(i) {
    this.index = i;
    this.buttons.forEach((b, k) => b.classList.toggle('on', k === i));
  }

  toggle(open = !this.open) {
    this.open = open;
    this.el.classList.toggle('open', open);
    if (open) this.select(0);
    document.activeElement?.blur?.();
  }
}
