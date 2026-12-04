# Say It In

채팅으로 외국어 회화를 연습하는 웹앱입니다.

- **할 말 후보**: 지금 대화에서 내가 할 수 있는 말을 쉬운 것부터 3개 제안
- **한국어 → 표현 제안**: 한국어로 하고 싶은 말을 적으면 대화에 맞는 표현을 제안
- **답변 피드백**: 내가 보낸 답을 평가하고 더 자연스러운 표현과 팁을 제공

## 구조

- Vite + React + TypeScript + Tailwind CSS
- 서버 없음(BYOK): 사용자가 자기 OpenAI API 키를 입력하고, 키는 브라우저 localStorage에만 저장됩니다.
- OpenAI 호출은 모두 `src/lib/openai.ts`에 모여 있어서, 모바일(Capacitor) 전환이나 서버 프록시 도입 시 이 파일만 바꾸면 됩니다.

```
src/
  lib/openai.ts       OpenAI 호출 (대화·후보·한→외국어 제안·피드백)
  lib/settings.ts     API 키·모델·연습 언어 설정 저장
  components/         SettingsPanel(키 입력), ChatScreen(채팅)
  index.css           Tailwind + 디자인 토큰(@theme)
```

## 실행

```bash
npm install
npm run dev
```

빌드: `npm run build` → `dist/`를 정적 호스팅에 올리면 됩니다.
