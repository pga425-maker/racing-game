# 재료

전체 목록 문서: https://claude.ai/artifact/GoRcfN6beBAzkiAJdmfg8j (강민만 볼 수 있음)
파일은 그 단계에서 필요한 것만 받는다. 받기 전에 페이지에서 라이선스를 다시 확인한다.

## 1단계에 쓸 것
| 재료 | 쓰는 곳 | 라이선스 |
|---|---|---|
| three 0.187 | 3D 화면 | MIT |
| @dimforge/rapier3d-compat 0.21 | 물리 | Apache-2.0 |
| vite, lil-gui, stats-gl | 빌드, 조절 막대, fps | MIT |
| Rapier 차량 예제 threejs.org/examples/physics_rapier_vehicle_controller.html | 차 물리 뼈대 | MIT |
| Blender로 만든 가상의 차 (art/test-car.py → src/assets/cars/test-car.glb) | 시험차 | 우리 것 |
| Poly Haven simons_town_road (1K~2K) | 해안 하늘과 빛 | CC0 |
| Poly Haven clean_asphalt, seaside_rock | 도로, 절벽 | CC0 |
| three.js Ocean 예제 | 바다 | MIT |

Kenney Car Kit(kenney.nl/assets/car-kit, CC0)은 페이지에 noai 표시가 있어 받지 않았다. 쓸지는 강민이 정한다.
바다 물결 무늬와 보이는 하늘은 코드로 만들었다. simons_town_road는 빛과 반사에만 쓴다(1K).

## 2단계에 쓴 것
소리는 AI로 재료를 만들고 art/sounds.py로 다듬는다(2026-12-23, 강민이 설치된 스킬과 AI로 전부 다시 만들자고 함).

- AI: Stable Audio 3 small sfx(Stability AI 커뮤니티 라이선스. 만든 소리는 우리 것이고, 1년 매출 100만 달러 아래면 무료). music-sfx 스킬의 순서대로 ComfyUI 0.49.0에서 돌린다.
- 고른 재료는 art/takes/에 있다. 엔진은 sweep-7(가속), rev-0(감속), idle-2(공회전)에서 잘랐다. 주문한 글은 art/ai_sounds.py에 있다.
- 엔진의 거친 고음만 실제 녹음 art/recordings/v8.wav에서 얹는다(CC0, FFKoenigsegg20012017, freesound.org/s/339137. lumina-sfx 스킬에 들어 있던 것).
- 타이어 연기는 three.quarks 0.18(MIT).
- 빛 번짐은 three에 들어 있는 UnrealBloomPass(MIT). 색 보정은 직접 짰다. postprocessing은 따로 필요 없어서 쓰지 않는다.
- freesound.org와 opengameart.org는 Claude가 받아 가는 것을 막아 두었다. 거기 소리가 필요하면 강민이 직접 받는다.

소리를 다시 만들 때: `sh .tools/start.sh`로 AI를 켜고(이 PC 안에서만 접속됨) `python art/ai_sounds.py 이름`, 끝나면 AI를 바로 끈다. 고른 것을 art/takes/에 넣고 `python art/sounds.py`.
.tools/(약 5.8GB)는 강민 PC에만 있고 GitHub에 올리지 않는다. 지워도 게임은 그대로 된다.

받기가 막히면 간단한 상자 차로 먼저 만들고 강민에게 알린다.

## 나중에 쓸 것
- 나무: EZ-Tree, @three.ez/instanced-mesh (MIT), Kenney Nature Kit (CC0)
- 서킷 소품: Kenney Racing Kit (CC0)
- 모델 압축: gltfpack
- 엔진 소리 섞는 코드 참고: github.com/markeasting/engine-audio (코드 MIT. 안의 녹음은 출처가 없어 쓰지 않음)
- 가상 슈퍼카 모델 V12 Goblin: sketchfab.com/models/0a20e49ad5774d778567cb5c3f345786 (CC BY). Sketchfab 가입이 아직이라 강민이 나중에 받는다. 재촉하지 않는다.

## 쓰지 않는 것
WebGPU가 꼭 필요한 재료, 유료 API와 유료 생성 도구, NoAI 태그가 붙은 모델, three.js 예제의 페라리 모델

## 출처 표시
CC BY 재료는 `CREDITS.md`와 게임 설정의 출처 화면에 제목, 만든 사람, 링크, 라이선스를 적는다.

## 이미 깔린 도구
- 스킬: threejs-game-director, threejs-gameplay-systems, threejs-aaa-graphics-builder, threejs-aaa-vfx-builder, threejs-game-ui-designer, threejs-debug-profiler, threejs-qa-release, lumina-sfx, game-audio, add-audio, openverse-sfx
- threejs-qa-release로는 우리 게임 주소만 연다.
- Blender 5.3.1과 MCP for Blender. 실제로 움직이는지는 아직 시험 안 했다. 차 모델 작업을 시작할 때 Blender를 켠 상태에서 상자 하나를 만들어 확인한다. 작업 전에 파일을 저장한다.
- git, ffmpeg, Python 3.12, uv
