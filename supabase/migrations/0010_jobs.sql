-- #58 バイト先（バイトの掛け持ち）と、予定にどのバイト先かを付ける列
create table jobs (
  id bigint generated always as identity primary key,     -- 小さい順が「登録した順」（最初に登録したバイト先を決めるのに使う）
  user_id uuid not null references auth.users on delete cascade,
  name text not null,                                     -- 例：カフェ。予定のタイトルにこの名前があれば、そのバイト先にする
  hourly_wage int not null check (hourly_wage >= 0),      -- 時給（円）
  unique (user_id, name)                                  -- 同じ人の中で名前が重ならないように（タイトルから探すときに迷わないため）
);

-- 本人だけが読み書きできるようにする
alter table jobs enable row level security;

create policy "own rows" on jobs
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 予定のバイト先。バイト先を消したら、予定からは外れるだけ（予定は残る）
-- 外部キーの確認は RLS を通らないので、本人のバイト先かはアプリ側で確かめる
alter table events
  add column job_id bigint references jobs on delete set null;
