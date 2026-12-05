-- 게스트 무료 한도를 기기 기준으로 세기 위한 기기 식별값(ANDROID_ID의 SHA-256 해시)과 플랫폼.
-- 원래 기기 값은 저장하지 않는다. 개인정보 처리방침에 "기기 식별값(해시)"으로 적어야 한다.
alter table public.ai_usage
  add column device_hash text,
  add column platform text;

create index ai_usage_device_created_idx on public.ai_usage (device_hash, created_at desc)
  where device_hash is not null;
