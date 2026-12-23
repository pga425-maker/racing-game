// 차 설정. 단위: m, kg, km/h, kW
export const cars = {
  test: {
    name: '시험차',
    size: { length: 4.4, width: 1.9, height: 1.2 },
    mass: 1300,
    wheel: { radius: 0.34, width: 0.28, track: 1.62, front: 1.32, rear: -1.28 },
    power: 430, // kW
    drag: 0.74, // 공기저항 계수 (힘 = drag * 속도²)
    // 각 단에서 바늘이 끝까지 찼을 때 속도
    gearTops: [78, 122, 170, 222, 276, 335],
    idleRpm: 1000,
    maxRpm: 8200,
    shiftTime: 0.16, // 초
  },
};
