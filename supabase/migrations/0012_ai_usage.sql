-- AI を呼んだ回数（人・日・種類ごと）。#57 の金額の予想から使う。#61（スクショの取り込み）などでも使い回せるように、種類（kind）で分ける
-- アドバイスの回数（ai_advice.ai_count）とは別に数える
create table ai_usage (
  user_id uuid not null references auth.users on delete cascade,
  usage_date date not null,                              -- 日本時間の日付
  kind text not null
    check (kind ~ '^[a-z][a-z0-9_]{0,29}$'),             -- 例：estimate（予定の種類と金額の予想）、screenshot（#61 で使う予定）
  count int not null default 0 check (count >= 0),     -- その日に AI を呼んだ回数（失敗した回も数える）
  updated_at timestamptz not null default now(),
  primary key (user_id, usage_date, kind)
);

-- 本人だけが読み書きできるようにする
alter table ai_usage enable row level security;

create policy "own rows" on ai_usage
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
