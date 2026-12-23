// 화질 숫자 (시작값)
export const graphics = {
  reflect: 1, // 차에 비치는 풍경 밝기
  contact: 0.72, // 차 밑 그늘 진하기
  flakes: 0.1, // 페인트 속 반짝이 가루
  bloom: 0.13, // 빛 번짐 세기
  bloomFrom: 2.4, // 이보다 밝은 곳만 번진다
  bloomRadius: 0.55,
  contrast: 1.04,
  saturation: 1.08,
};

// faces: 한 화면마다 새로 찍는 반사 면 수(모두 6면). 0이면 고정된 하늘 사진만 비친다
export const levels = {
  high: { name: '높음', ratio: 1.5, faces: 3, cube: 512, shadow: 4096, bloom: true },
  mid: { name: '보통', ratio: 1.25, faces: 1, cube: 128, shadow: 2048, bloom: true },
  low: { name: '낮음', ratio: 1, faces: 0, cube: 0, shadow: 2048, bloom: false },
};
