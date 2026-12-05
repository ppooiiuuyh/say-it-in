-- 로깅: AI 호출별 대화 내용·오류, 앱 행동 이벤트, 내 기록 삭제, 보관 기간 자동 정리.
-- 음성 등 캐시는 기기에만 두고 여기에는 텍스트만 남긴다.

-- 1) AI 호출 기록에 대화 묶음·입출력·성공 여부를 더한다.
--    input은 이번 호출에서 새로 들어온 내용만(보낸 문장, 질문 등) 넣는다. 매번 보내는 앞 대화 전체는 저장하지 않는다.
alter table public.ai_usage
  add column session_id text,
  add column input text,
  add column output text,
  add column ok boolean not null default true,
  add column error text;

create index ai_usage_session_idx on public.ai_usage (session_id, created_at);

-- 2) 앱 행동 이벤트 (화면 이동, 대화 시작, 메시지 전송 등). 사용자는 자기 것만 쓰고 읽는다.
create table public.events (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_id text,
  type text not null check (char_length(type) <= 64),
  props jsonb not null default '{}'::jsonb check (octet_length(props::text) <= 4096),
  created_at timestamptz not null default now()
);

create index events_user_created_idx on public.events (user_id, created_at desc);
create index events_type_created_idx on public.events (type, created_at desc);

alter table public.events enable row level security;

create policy "Users insert their own events"
  on public.events for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users read their own events"
  on public.events for select
  to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert on public.events to authenticated;
grant all on public.events to service_role;
grant update, delete on public.ai_usage to service_role;

-- 3) 내 기록 삭제: 대화 내용과 이벤트를 지운다.
--    하루 사용량 상한이 풀리지 않도록 호출 건수(토큰 수)는 남기고 내용만 비운다.
create function public.delete_my_data()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  update public.ai_usage set input = null, output = null, error = null where user_id = auth.uid();
  delete from public.events where user_id = auth.uid();
end;
$$;

revoke execute on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;

-- 4) 보관 기간: 대화 내용은 180일, 이벤트는 365일이 지나면 매일 정리한다.
--    기간을 바꾸려면 cron.unschedule 후 다시 schedule 하면 된다.
create extension if not exists pg_cron;

select cron.schedule(
  'purge-old-logs',
  '30 18 * * *', -- 매일 03:30 KST
  $$
    update public.ai_usage set input = null, output = null, error = null
      where created_at < now() - interval '180 days' and (input is not null or output is not null);
    delete from public.events where created_at < now() - interval '365 days';
  $$
);
