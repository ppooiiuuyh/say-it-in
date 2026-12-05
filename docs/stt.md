# 말로 입력하기 (음성 인식)

스케치 패널의 "말로 입력" 버튼. 코드는 `src/lib/listen.ts`.

| 환경 | 방식 | 비용 |
| --- | --- | --- |
| Android 앱 | `@capacitor-community/speech-recognition` (기기의 Google 음성 인식). 처음 누를 때 마이크 권한(RECORD_AUDIO)을 묻고, 거절하면 안내 문구만 보여 준다 | 무료 |
| 웹 | 브라우저 Web Speech API (Chrome·Edge·Safari). 지원하지 않는 브라우저는 버튼을 숨긴다 | 무료 |
| iOS | 아직 안 붙임(플러그인은 iOS도 지원, Info.plist에 마이크·음성 인식 사용 문구가 필요) | 무료 |

- 들을 언어: 연습 언어(기본)와 내 언어 중 고른다. 버튼 옆 칩으로 바꾸고, 고른 값은 기기에 기억한다(`say-it-in:sketch-mic-lang`).
- 말하는 동안 중간 결과가 초안 칸에 바로 들어가고, 원래 쓰던 초안 뒤에 이어 붙는다. 보내기 전에 고칠 수 있다.
- 연습 언어 인식 지역은 설정의 억양(accent)을 따른다.

## TODO(유료)

기기 음성 인식은 발음이 서툰 학습자의 말을 잘 못 알아듣거나, 기기에 따라 언어 지원이 다르다.
구독자에게는 서버 음성 인식(예: OpenAI 전사 `gpt-4o-mini-transcribe`)을 고품질 옵션으로 붙일 수 있다.
고품질 음성(TTS)처럼 Edge Function에서 구독 확인 → 녹음 파일 전사 → 공정 사용 한도에 같이 세기.
