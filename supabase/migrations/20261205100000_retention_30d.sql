-- 대화 내용 보관 기간을 30일로 줄인다 (앱 안내: "대화 기록은 1달간 저장"). 이벤트는 365일 그대로.
select cron.unschedule('purge-old-logs');

select cron.schedule(
  'purge-old-logs',
  '30 18 * * *', -- 매일 03:30 KST
  $$
    update public.ai_usage set input = null, output = null, error = null
      where created_at < now() - interval '30 days' and (input is not null or output is not null);
    delete from public.events where created_at < now() - interval '365 days';
  $$
);
