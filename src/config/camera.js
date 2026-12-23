// 카메라와 속도감 숫자 (시작값)
export const cameraConfig = {
  views: [
    { name: '추적 가까이', back: 5.0, up: 1.8, look: 1.0, fov: 55 },
    { name: '추적 멀리', back: 8.0, up: 2.8, look: 1.1, fov: 50 },
    { name: '보닛', fixed: [0, 1.12, 0.55], fov: 60 },
    { name: '범퍼', fixed: [0, 0.55, 2.3], fov: 65 },
  ],
  fovSpeed: 10, // 빠를 때 넓어지는 각도
  fovBoost: 5, // 부스트 때 더 넓어지는 각도
  fullSpeed: 330, // km/h. 이 속도에서 효과가 최대
  lowerAtSpeed: 0.45, // 빠를 때 카메라가 내려가는 높이(m)
  yawLag: 7, // 클수록 차를 바짝 따라온다
  driftLook: 0.7, // 드리프트 때 나아가는 쪽을 보는 정도
  shakeFrom: 300, // km/h
  shake: 1, // 흔들림 세기
  blur: 1, // 가장자리 번짐
  lines: 1, // 바람 줄
};
