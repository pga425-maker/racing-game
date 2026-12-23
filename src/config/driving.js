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
  uprightHelp: 1.0, // 안 뒤집히게 잡는 약한 힘
};
