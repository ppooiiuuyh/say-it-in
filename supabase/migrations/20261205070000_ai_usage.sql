-- AI 호출 사용량 기록. 하루 상한 확인과 원가 분석에 쓴다.
-- 쓰기는 Edge Function(service role)만 하고, 사용자는 자기 기록만 읽을 수 있다.
create table public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  task text not null,
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  reasoning_tokens integer not null default 0,
  latency_ms integer,
  created_at timestamptz not null default now()
);

create index ai_usage_user_created_idx on public.ai_usage (user_id, created_at desc);

alter table public.ai_usage enable row level security;

create policy "Users read their own usage"
  on public.ai_usage for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- insert/update/delete 정책은 두지 않는다: service role만 쓸 수 있다.
revoke insert, update, delete on public.ai_usage from anon, authenticated;
