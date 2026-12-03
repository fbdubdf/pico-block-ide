# pico-block-ide

브라우저에서 **블록(Blockly)과 MicroPython 코드**로 Raspberry Pi Pico(Pico 2 W 포함)를 실습하는 웹 IDE입니다.
설치 없이 정적 파일만으로 돌아가며, 가상 보드(시뮬레이터)로 먼저 돌려 보고 USB(Web Serial)로 실제 보드에 보낼 수 있습니다.

## 무엇이 들어 있나
- **블록 ↔ 코드 편집**: Blockly 블록과 CodeMirror 코드 편집기, 파이썬 코드를 블록으로 되돌리는 변환(`py2blocks.js`)
- **가상 보드**: MicroPython 코드를 브라우저에서 해석해 LED·서보·OLED·센서 값을 그려 보이는 시뮬레이터와 브레드보드 배선 작업대
- **센서 가이드**: 센서 60종의 설명·배선표·예제 코드·탐구 주제(`js/sensor-*.js`), 배선 실수와 위험한 연결을 알려 주는 회로 검사(`circuit.js`, `safety.js`)
- **MicroPython 센서 드라이버 11개**(`pico-public/lib/`): 피코에 올려 쓰는 파일. 출처와 라이선스는 `pico-public/lib/README.txt`와 `THIRD_PARTY_NOTICES.md`
- **데이터·머신러닝 실습**: 시리얼로 받은 센서 값을 표·그래프로 보고 CSV로 내보내기, 브라우저 안 KNN·이미지·자세 인식(TensorFlow.js)

## 이 판의 기본값: 서버 없음
원래 판은 학교 서버에 붙어 계정·AI 코딩 도우미·프로젝트 저장·수업 방·모둠 기록장·센서 장기 기록·드라이브 연결을 썼습니다.
이 공개 판은 그 서버 주소를 모두 [`pico-public/js/config.js`](pico-public/js/config.js)의 설정값으로 바꿨고 **기본은 빈 값**입니다.
빈 값이면 서버 기능은 "서버가 설정되어 있지 않음"으로 꺼지고, 편집·블록·가상 보드·USB 연결·센서 가이드·브라우저 머신러닝은 그대로 쓸 수 있습니다.
서버 쪽 코드는 이 저장소에 없습니다.

## 실행
```bash
python3 -m http.server 8000 --directory pico-public
# 브라우저(Chrome·Edge)에서 http://127.0.0.1:8000/ 을 엽니다. USB 연결(Web Serial)은 Chromium 계열 브라우저에서만 됩니다.
```

학습된 모델 파일(MobileNet·MoveNet)은 이 저장소에 넣지 않았습니다. `pico-public/models/`가 없으면 TensorFlow.js 모델 패키지의 기본 공개 주소에서 받아 옵니다.

## 시험
```bash
for t in tests/*.test.mjs; do node "$t"; done     # 인터넷 없이 도는 시험(libs.test.mjs만 인터넷 필요)
python3 tests/drivers_mock.py --offline          # 드라이버를 가짜 하드웨어로 불러 데이터시트 값과 비교
```
`tests/picosim.py`는 블록·코드 검증용 가짜 Pico입니다(`python3 tests/picosim.py code.py`).

## 라이선스
- 이 저장소의 코드와 글: MIT (`LICENSE`)
- 남의 라이브러리·드라이버(`pico-public/vendor/`, `pico-public/lib/`의 일부): 각자의 라이선스. [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)

---

## English summary

**pico-block-ide** is a browser-based IDE for teaching Raspberry Pi Pico with Blockly blocks and MicroPython.
It runs from static files: write blocks or code, try it on a simulated board with a breadboard workbench, then send it to a real Pico over Web Serial.
It includes guides for 60 sensors with wiring tables and examples, a wiring safety checker, 11 MicroPython sensor drivers, serial data logging with charts/CSV export, and in-browser ML (TensorFlow.js).

Server-backed features of the original deployment (accounts, AI coding helper, cloud projects, live classroom) are disabled by default; their endpoints live in `pico-public/js/config.js` and are empty in this version.

- Run: `python3 -m http.server 8000 --directory pico-public`
- Tests: `node tests/*.test.mjs`, `python3 tests/drivers_mock.py --offline`
- License: MIT for this project's code; third-party components keep their own licenses (see `THIRD_PARTY_NOTICES.md`).

만든 사람: https://cmhong95.com
