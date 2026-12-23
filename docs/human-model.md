# 연주자 모델 안내 (Handbell_Ringer.glb)

## 바뀐 파일
| 파일 | 내용 |
|---|---|
| `public/models/Handbell_Ringer.glb` | 실사 인체 모델(이름 그대로 교체, 약 12.0 MB) |
| `public/models/LICENSE-Handbell_Ringer.txt` | 사용한 원자료의 출처와 라이선스 |
| `src/human.js` (새 파일) | 손가락·니트 주름·쇄골을 자세에 맞춰 움직임 |
| `src/scene.js` | `human.js` 연결 (10줄) |
| `public/assets/rollbook/*.webp` | 롤북 자세 그림 10장을 새 모델 화면으로 교체 |
| `tests/human.test.js` (새 파일) | 뼈 이름과 옷 주름 연속성 검사. `node --test tests/human.test.js` |

`src`를 바꾸지 않고 GLB만 교체해도 동작합니다. 이때는 손이 항상 쥔 모양이고 니트 주름이 자세마다 바뀌지 않습니다.

## 모델 구성
- 키(머리카락·신발 포함) 1.86 단위, 발바닥 y=0, 앞쪽 +Z. 삼각형 약 14만 개.
- 메시: `Skin_Face`, `Skin_HandL/R`, `EyeballL/R`, `Eyelashes`, `Hair`, `HairDetail`, `Sweater`, `SweaterRib`, `Trousers`, `Shoes`, `Socks`
- 뼈: `Root > Hips > Spine > Chest > Neck > Head`, `LeftShoulder > LeftArm > LeftForeArm > LeftHand`, 손가락, `LeftUpperLeg > LeftLowerLeg > LeftFoot > LeftToeBase` (오른쪽 동일)
- 손가락 뼈: `LeftHandIndex1`, `LeftHandIndexMid`, `LeftHandIndexTip`, `LeftHandIndexEnd`. 앱의 자동 접기 규칙(1·2·3 번호)과 겹치지 않게 이름을 나눴습니다. 고해상도 파일은 `1·2·3·4` 번호를 씁니다.
- `LeftBellSocket`, `RightBellSocket`: 손잡이 중심. 로컬 +Z가 벨 입구 쪽입니다.
- 모프: `L_/R_` + `stand, grab, chest, shoulder, forward, head`(옷 주름), `L_open/R_open`(편 손)
- 애니메이션: `01_Grab` ~ `07_Pull_Back`, `All_7_Steps`. 앱은 쓰지 않고 `motion.js`의 각도로 움직입니다. Blender 등에서 확인할 때 씁니다.

## 동작 각도를 바꿀 때
`motion.js`의 각도는 그대로 수정하면 됩니다. 옷 주름은 가까운 기준 자세 두 개를 섞어 자동으로 따라옵니다.
손잡이 위치는 `scene.js`의 기준(손목–가운뎃손가락 뿌리 75% 지점에서 아래로 0.03)에 맞춰 쥐기 자세를 계산했습니다. 벨 손잡이 굵기(반지름 1.37 cm)나 이 기준을 바꾸면 손가락이 손잡이와 어긋납니다.

## 색 조정
앱 조명이 밝아서 웹용 GLB는 재질 색을 조금 어둡게 해 두었습니다. 더 밝거나 어둡게 하려면 GLB 재질의 `baseColorFactor`를 바꾸거나 `human.js`의 `envMapIntensity`를 조절하세요.
