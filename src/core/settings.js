// 설정 저장(브라우저 안에만). 저장이 막힌 브라우저에서도 게임은 돌아간다
const KEY = 'overdrive.settings';
const defaults = { graphics: 'high' };

function load() {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(KEY)) };
  } catch {
    return { ...defaults };
  }
}

export const settings = load();

export function saveSettings() {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // 저장 못 해도 이번 판에는 적용된다
  }
}
