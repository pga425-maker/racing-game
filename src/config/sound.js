// 소리 크기와 성격 (시작값)
export const sound = {
  master: 0.8,
  engine: 0.55,
  wind: 0.65,
  tire: 0.4,
  turbo: 0.5,
  pop: 0.7, // 배기구 "펑"
  boost: 0.55,
  road: 0.5, // 바퀴 구르는 소리

  room: 0.35, // 바깥 울림

  // 계기판 1000~8200회전을 이 회전수로 들려 준다. 낮출수록 묵직하다
  idleRpm: 750,
  topRpm: 5000,
  offGas: 0.6, // 액셀을 뗐을 때 엔진 크기
  windFull: 300, // km/h. 이때 바람이 엔진만큼 커진다
  limiterHz: 13, // 회전수 끝에서 툭툭 끊기는 빠르기
};
