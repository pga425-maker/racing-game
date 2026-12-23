// 연기, 바닥 자국, 부스트 불꽃 (시작값)
export const effects = {
  slipFrom: 2.2, // m/s. 옆으로 이만큼 미끄러지면 시작
  slipFull: 13, // m/s. 이때 가장 진하다

  smoke: 1, // 연기 진하기
  smokeRate: 48, // 바퀴 하나에서 초당 나오는 수
  smokeLife: 1.5, // 초
  smokeMax: 420, // 한 번에 떠 있는 최대 수
  smokeNear: [0.7, 3.2], // 카메라에 이만큼 가까우면 옅어진다(m)

  marks: 0.62, // 자국 진하기
  marksMax: 4000, // 자국 조각 최대 수. 넘으면 오래된 것부터 지운다
  markWidth: 0.23,

  boostLength: 1, // 불꽃 길이
  boostBright: 1, // 불꽃 밝기
  boostGlow: 1, // 도로와 차에 비치는 빛
  boostSparks: 1, // 불똥 수
  boostHaze: 1, // 아지랑이
};
