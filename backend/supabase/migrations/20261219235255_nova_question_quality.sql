-- Private counters only. No Data API grants or login credentials in this migration.
create role nova_quality_writer nologin;
create role nova_quality_reader nologin;
create schema nova_quality;
revoke all on schema nova_quality from public;
grant usage on schema nova_quality to nova_quality_writer, nova_quality_reader;

-- Retry keys cannot be joined to a question, answer or player.
create table nova_quality.seen (
  token text primary key check (token ~ '^[a-f0-9]{64}$'),
  day date not null
);
create index seen_day on nova_quality.seen(day);

create table nova_quality.daily (
  day date not null,
  catalog text not null check (catalog ~ '^[a-f0-9]{64}$'),
  item_id text not null check (item_id ~ '^nq-[a-zA-Z0-9-]{1,73}$'),
  revision integer not null check (revision between 1 and 1000000),
  lang text not null check (lang in ('en','fr','es','unknown')),
  grade integer not null check (grade between 1 and 5),
  challenge text not null check (challenge in ('standard','advanced','gifted-challenge')),
  skill text not null check (skill in ('Verbal','Math','Nonverbal','Spatial','Patterns','Analogies','Categories','Logic')),
  correct integer not null default 0,
  incorrect integer not null default 0,
  timeouts integer not null default 0,
  primary key (day,catalog,item_id,revision,lang)
);
alter table nova_quality.seen enable row level security;
alter table nova_quality.daily enable row level security;
revoke all on all tables in schema nova_quality from public;

create function nova_quality.record_attempt(
  p_token text, p_catalog text, p_item text, p_revision integer, p_lang text,
  p_grade integer, p_challenge text, p_skill text, p_result text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  today date := (statement_timestamp() at time zone 'UTC')::date;
begin
  if p_result is null or p_result not in ('correct','incorrect','timeout') then
    raise exception 'Invalid outcome';
  end if;
  insert into nova_quality.seen values (p_token, today) on conflict do nothing;
  if not found then return; end if;

  insert into nova_quality.daily as d
  values (today,p_catalog,p_item,p_revision,p_lang,p_grade,p_challenge,p_skill,
          (p_result='correct')::int,(p_result='incorrect')::int,(p_result='timeout')::int)
  on conflict (day,catalog,item_id,revision,lang) do update set
    correct=d.correct+excluded.correct, incorrect=d.incorrect+excluded.incorrect,
    timeouts=d.timeouts+excluded.timeouts;
end $$;

create function nova_quality.report(p_days integer)
returns table (catalog text, item_id text, revision integer, lang text, grade integer,
  challenge text, skill text, correct bigint, incorrect bigint, timeouts bigint)
language sql stable security definer set search_path = '' as $$
  select catalog,item_id,revision,lang,grade,challenge,skill,
         sum(correct),sum(incorrect),sum(timeouts)
  from nova_quality.daily
  where p_days between 1 and 90 and day > (statement_timestamp() at time zone 'UTC')::date - p_days
  group by catalog,item_id,revision,lang,grade,challenge,skill
$$;

-- Run daily as the owner, never from gameplay. Retain 90 UTC calendar days.
create function nova_quality.prune() returns void language sql set search_path = '' as $$
  delete from nova_quality.seen where day <= (statement_timestamp() at time zone 'UTC')::date - 90;
  delete from nova_quality.daily where day <= (statement_timestamp() at time zone 'UTC')::date - 90;
$$;
revoke all on all functions in schema nova_quality from public;
grant execute on function nova_quality.record_attempt to nova_quality_writer;
grant execute on function nova_quality.report to nova_quality_reader;
