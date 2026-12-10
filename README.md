# 핸드벨 연주 구분동작 배우기 v1.0

교실 전자칠판과 개인 연습을 위한 한국어 정적 웹앱입니다. 원본 HTML의 일곱 동작·관절값·타격 타이밍을 기반으로 작성했습니다.

## 실행
- 저장소를 내려받고 프로젝트 폴더에서 Node.js 20 이상으로 `npm run build`, `npm start`를 실행합니다.
- 브라우저에서 http://127.0.0.1:4173 을 엽니다.
- `dist/`의 모든 파일은 정적 웹 서버로 제공할 수 있습니다. 런타임 CDN·로그인·서버 DB가 필요하지 않습니다.
- `Handbell_Movement_Learning.html`은 내려받은 뒤 브라우저에서 열면 됩니다. 모든 스크립트·스타일을 내장하고 정지컷은 동작 데이터에서 생성합니다.

## 수업
- 단계별 수업: ‘첫 동작 시작’ 후 각 동작에서 기다립니다. 다시 보기 → 동일 단계, 다음 → 한 단계 진행입니다.
- 전체 시범: 양손 기본 1배속 전체 동작은 6.29초입니다.
- 혼자 따라 하기: 시작 전 대기 2·4·8초 설정, 3초 준비 카운트, 모든 동작 끝에서 실물 벨을 들고 따라 할 시간 제공.
- 1~7 양손, Q W E R T Y U 왼손, A S D F G H J 오른손, 0 처음 자세로. 전체화면은 전용 버튼입니다.
- 3번과 7번을 비교할 때 측면 시점을 유지하세요. 5번 손목 확대와 7번 궤적은 기본 활성화됩니다.
- 정지컷 보기 또는 동작 줄이기로 WebGL 없이도 학습할 수 있습니다.

## 소스·검수
- `reference/original.html`: 첨부 원본 비교본
- `src/motion.js`, `src/engine.js`: 동작 정의 및 공통 재생 상태
- `src/model.js`, `src/scene.js`: 기본 Three.js 모델과 관찰 화면
- `src/fallback.js`, `public/assets/fallback/`: 동일 원본 자세에서 생성한 로컬 정지컷
- `src/audio.js`, `src/main.js`, `src/styles.css`: 음향과 수업 화면
- `tests/engine.test.js`, `tests/browser.mjs`: 논리·브라우저 검수
- `docs/`: 상세 설계서, 바이브코딩 프롬프트, 검수 결과 및 캡처
- `npm test`: 결정적 시계로 수업 상태·타격 이벤트 검증. 별도 런타임 의존성 없음.
- 브라우저 테스트를 재현하려면 Playwright와 Chromium을 설치하고 `CHROMIUM_PATH`에 실행 파일 위치를 넣은 뒤 `npm run test:browser`를 실행합니다. 이미 빌드한 dist를 사용합니다. 현재 검수 환경에서는 Playwright 런타임과 소프트웨어 Chromium을 사용했습니다.
- `npm run generate:cards`: 자세 데이터를 변경한 경우 정지컷 생성.
- 독립 HTML 재생성: esbuild를 설치하고 `ESBUILD_PATH=/path/to/esbuild node scripts/standalone.mjs output.html`.

## 모델·교육 검증 범위
원본에 포함된 도형 모델을 사용했습니다. 원본의 외부 실사형 GLB 파일은 첨부되지 않았습니다. 배포 가능한 호환 GLB가 확보되면 index.html의 stage-canvas에 data-model-url 속성으로 배포 경로를 지정할 수 있습니다. Three.js r128 및 제어기·로더는 MIT 라이선스와 함께 `public/vendor/three/`에 포함되어 있습니다.

모델의 로컬 회전값은 화면 시범용 기준입니다. 2번 벨 세우기, 5번 스냅, 7번 복귀 궤적은 실제 교구로 교사의 실연과 비교해 교육 기준을 확정할 수 있습니다. 검수 결과의 실제 교구·실기기 여부는 별도로 기록합니다.
