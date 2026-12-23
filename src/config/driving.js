// 운전감 숫자. 전부 "시작값"이고 조절 막대로 바꿔 볼 수 있다.
export const driving = {
  gravity: 12, // 살짝 무겁게 눌러 붙는 느낌
  enginePower: 1.0, // 배수
  brakeDecel: 17, // m/s²
  engineBrake: 1.6, // 액셀을 뗐을 때 m/s²

  steerLow: 34, // 저속 핸들 최대 각도(도)
  steerHighSpeed: 1.0, // 고속 핸들 세기 배수
  steerIn: 5.5, // 핸들을 꺾는 빠르기
  steerOut: 9, // 핸들을 푸는 빠르기

  suspStiffness: 55,
  suspDamping: 0.42, // 0~1
  suspLength: 0.3,
  comHeight: 0.34, // 땅에서 무게중심까지

  gripFront: 1.75,
  gripRear: 1.85,
  sideStiffness: 0.8, // 옆 방향 마찰의 단단함
  downforce: 0.9, // 300km/h에서 차 무게의 몇 배로 눌리는지
  wallHelp: 1.0, // 벽에 스칠 때 나란하게 돌려 주는 힘
  wallUpright: 1.0, // 벽에 부딪힐 때 덜 뒤집히게 누르는 힘
  uprightHelp: 1.0, // 안 뒤집히게 잡는 약한 힘

  driftAssist: 0.9, // 드리프트 도움. 1 = 거의 안 돌아감, 0 = 도움 없음
  driftAngle: 27, // 가만히 뒀을 때 유지하는 각도(도)
  driftMaxAngle: 48, // 안쪽으로 계속 꺾었을 때 최대 각도
  driftKick: 1.5, // Space를 톡 눌렀을 때 뒤가 도는 세기
  driftGripRear: 1.35, // 미끄러지는 동안 뒷바퀴 마찰
  driftTurn: 1.0, // 드리프트 중 길이 휘는 정도
  driftSpeedLoss: 1.0, // 드리프트 중 속도가 줄어드는 정도
  handbrakeDecel: 11, // Space를 오래 누를 때 감속

  boostAccel: 11, // m/s²
  boostTopSpeed: 400, // km/h
  boostDrain: 0.28, // 초당 쓰는 양 (통 전체 = 1)
  boostFill: 0.15, // 드리프트로 초당 차는 양

  autoGear: true, // 끄면 수동
  autoReturn: 3, // 자동일 때 Q/E 뒤 자동으로 돌아오는 시간(초)
  test500: false, // 시험용 500km/h 엔진
};
