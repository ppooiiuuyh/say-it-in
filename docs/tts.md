# 음성 듣기 (TTS)

| 사용자 | 엔진 | 비용 |
|---|---|---|
| 서버 모드 무료 (게스트 포함) | 기기 내장 음성 (Android TTS / 브라우저 Web Speech) | 없음 |
| 서버 모드 구독자 | OpenAI `gpt-4o-mini-tts`, Edge Function `ai`의 `action: 'tts'` 경유 (서버 키) | 글자 수 기준 |
| BYOK 모드 | 설정에서 고름 (기기 / OpenAI, 사용자 키) | 사용자 부담 |

- 구독 여부는 서버가 `subscriptions` 테이블로 다시 확인한다. 구독자가 아니면 403 `pro_only`.
- 서버 TTS 호출도 `ai_usage`에 `task = 'tts'`로 남고(입력 글자 수는 `input_tokens` 칸), 공정 사용 상한(`AI_DAILY_LIMIT`)에 같이 센다.
- 만든 음성은 앱이 메모리에 캐시해 같은 문장은 다시 요청하지 않는다. 서버에는 음성을 저장하지 않는다.
- 자동 읽기 기능은 2026-12-05 사용자 결정으로 없앴다. 음성은 사용자가 🔊를 누를 때만 만든다.

## 출시 전 꼭 할 일

- [ ] **`gpt-4o-mini-tts`는 2027-01-06에 종료된다.** 그 전에 다른 TTS로 옮긴다. 계획은 Azure Speech
      (억양·지역 음성이 많음). 후속 OpenAI 모델(gpt-realtime-2.1-mini)은 `/v1/audio/speech`를 지원하지 않는다.
- [ ] 옮길 때 `supabase/functions/ai/index.ts`의 `tts()`와 `TTS_MODEL`, 앱의 `serverSpeech()`만 바꾸면 된다.
