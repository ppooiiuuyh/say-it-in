-- 오늘의 대화 제안.
-- 매일 연습 언어 × 수준마다 상황(장면 설정) 3개만 미리 만든다(daily_scenarios).
-- 앞부분 대화(turns)와 사용자 언어별 장면·번역·문법 설명(daily_scenario_locales)은 누군가 처음 열 때 만들고,
-- 그 뒤로는 저장된 것을 그대로 내려준다. 쓰기·읽기는 Edge Function(service role)만 한다.

create table public.daily_scenarios (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  target_language text not null,
  level text not null,
  idx smallint not null,
  -- {situation, titles: {언어: 제목}, tone, vocabLevel, setting, myRole, partnerRole, goal} (설정은 영어)
  brief jsonb not null,
  -- 연습 언어로 된 앞부분 대화 [{role, content}]. 처음 열 때 채운다
  turns jsonb,
  turns_locked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (day, target_language, level, idx)
);

-- 하루치 상황 생성 잠금 (같은 조합을 두 번 만들지 않게)
create table public.daily_batches (
  day date not null,
  target_language text not null,
  level text not null,
  locked_at timestamptz not null default now(),
  done boolean not null default false,
  primary key (day, target_language, level)
);

-- 제안 × 사용자 언어: 장면(사용자 언어), 번역, 문장별 설명. content가 null이면 만드는 중
create table public.daily_scenario_locales (
  scenario_id uuid not null references public.daily_scenarios (id) on delete cascade,
  native_language text not null,
  content jsonb,
  locked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (scenario_id, native_language)
);

alter table public.daily_scenarios enable row level security;
alter table public.daily_batches enable row level security;
alter table public.daily_scenario_locales enable row level security;
grant all on public.daily_scenarios, public.daily_batches, public.daily_scenario_locales to service_role;

-- 사용자 없이 서버가 만드는 생성 비용도 ai_usage에 남긴다 (user_id 없음)
alter table public.ai_usage alter column user_id drop not null;

-- 매일 생성 예약: pg_cron → pg_net으로 Edge Function을 조합마다 한 번씩 부른다.
-- 호출 확인용 비밀값은 DB 안에서 만들어 Vault에만 두고(저장소에 남기지 않음), 함수는 verify_cron_secret()으로 확인한다.
create extension if not exists pg_net;

select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'daily_cron_secret');

create function public.verify_cron_secret(secret text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets where name = 'daily_cron_secret' and decrypted_secret = secret
  );
$$;

revoke execute on function public.verify_cron_secret(text) from public, anon, authenticated;
grant execute on function public.verify_cron_secret(text) to service_role;

create function public.request_daily_suggestions()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'daily_cron_secret');
  lang text;
  lvl text;
begin
  foreach lang in array array['한국어', 'English', '日本語', '中文', 'Español', 'Français', 'Deutsch', 'Tiếng Việt'] loop
    foreach lvl in array array['beginner', 'intermediate', 'advanced'] loop
      perform net.http_post(
        url := 'https://adnzrzhysqwpifhieitq.supabase.co/functions/v1/ai',
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', secret),
        body := jsonb_build_object('action', 'daily', 'targetLanguage', lang, 'level', lvl),
        timeout_milliseconds := 120000
      );
    end loop;
  end loop;
end;
$$;

revoke execute on function public.request_daily_suggestions() from public, anon, authenticated;

select cron.schedule('daily-suggestions', '0 19 * * *', $$select public.request_daily_suggestions()$$); -- 매일 04:00 KST

-- 보관: 30일 지난 제안(언어별 캐시 포함)은 지운다
select cron.schedule(
  'purge-old-suggestions',
  '40 18 * * *', -- 매일 03:40 KST
  $$
    delete from public.daily_scenarios where day < (now() at time zone 'Asia/Seoul')::date - 30;
    delete from public.daily_batches where day < (now() at time zone 'Asia/Seoul')::date - 30;
  $$
);
