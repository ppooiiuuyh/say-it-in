# 기기 식별값과 게스트 무료 한도

로그인은 선택이라 게스트(Supabase 익명 계정)도 무료 혜택을 모두 쓴다. 그런데 익명 계정은 앱을 지우고 다시 깔면
새로 만들어지므로, 하루 무료 횟수를 계정 기준으로만 세면 재설치로 한도를 계속 다시 받을 수 있다.
그래서 **게스트의 하루 횟수는 기기 기준으로 센다.**

## 지금 동작 (2026-12)

| 사용자 | 하루 횟수를 세는 기준 | 상한 (Edge Function 비밀값) |
|---|---|---|
| 구글 로그인 사용자 | 계정 (`user_id`) | `AI_DAILY_LIMIT` (기본 500) |
| Android 앱 게스트 | 기기 (`device_hash`) | `AI_DAILY_LIMIT` |
| 웹 게스트 | 계정 (`user_id`) | `AI_WEB_GUEST_DAILY_LIMIT` (기본 30) |

- 앱은 `@capacitor/device`의 `Device.getId()`로 기기 값을 얻는다. Android에서는 **ANDROID_ID**다.
  ANDROID_ID는 앱 서명 키·사용자·기기 조합마다 고정이라 **재설치해도 그대로**이고, 공장 초기화할 때만 바뀐다.
  앱 서명 키가 바뀌면(디버그 → 출시 키) 값도 바뀐다.
- 원래 값은 보내지 않고 `SHA-256("say-it-in:" + id)` 해시만 보낸다(`src/lib/backend.ts`의 `getDevice`).
- 서버는 `ai_usage.device_hash`, `ai_usage.platform`에 기록하고 게스트 상한을 이 값으로 센다
  (`supabase/functions/ai/index.ts`).
- 웹은 믿을 만한 기기 값이 없어서 보내지 않는다. 대신 웹 게스트 상한을 낮게 둔다.
- MAC 주소와 전화번호는 쓸 수 없다. 최신 Android·iOS는 앱에 진짜 MAC 주소를 주지 않고,
  전화번호는 SMS 인증 없이는 얻을 수 없다.

## iOS 출시 전에 꼭 할 일

- [ ] `Device.getId()`는 iOS에서 `identifierForVendor`를 돌려준다. **같은 회사 앱이 모두 지워지면 재설치 때 값이 바뀌어**
      재설치 우회를 막지 못한다.
- [ ] 첫 실행 때 UUID를 만들어 **키체인(Keychain)**에 저장하고, 그 값을 기기 식별값으로 쓴다.
      키체인 항목은 앱을 지워도 남는다(기기 초기화 때 사라짐). 예: `@capacitor-community/secure-storage` 같은
      키체인 플러그인, 또는 작은 네이티브 플러그인. `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`로 저장해
      iCloud 백업으로 다른 기기에 옮겨지지 않게 한다.
- [ ] 바꾼 뒤 `getDevice()`의 iOS 분기를 키체인 값으로 교체하고, 재설치 후에도 해시가 같은지 실제 기기에서 확인한다.
- [ ] App Store 개인정보 표시(App Privacy)에 "기기 ID"를 사용 목적(부정 사용 방지)과 함께 적는다.

## 나중에 강화할 것 (선택)

- **Play Integrity API (Android) / App Attest (iOS):** 지금 기기 해시는 앱이 보내는 값이라, 직접 API를 부르는 사람은
  임의 값을 보내 우회할 수 있다. 무결성 토큰을 함께 보내고 Edge Function에서 검증하면 정품 앱·실제 기기 요청만 받는다.
- 게스트 수가 늘면 기기 해시별 하루 횟수를 별도 테이블로 집계해 조회를 가볍게 한다.

## 개인정보

- 개인정보 처리방침에 **"기기 식별값(해시)"**을 수집 항목으로, 목적은 "무료 사용량 제한·부정 사용 방지"로 적는다.
- 원래 기기 값은 저장하지 않고 해시만 저장한다. `delete_my_data()`는 대화 내용만 지우고, 한도 계산에 필요한
  호출 건수와 기기 해시는 남긴다(처리방침에 명시).
