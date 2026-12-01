-- #60 お試しモード：お試しの人どうしで、同じデータのアドバイスを使い回す（Gemini の回数を守るため）
-- お試しの見本データは全員同じ形なので、さわっていなければアドバイスに使うデータ（の指紋）も同じになる。
-- 入れるのはアドバイスの文とデータの指紋だけ（個人の情報は入れない。user_id も持たない）
create table trial_advice (
  advice_date date not null,                        -- 日本時間の日付
  data_hash text not null,                          -- アドバイスを作ったときのデータの指紋（ai_advice と同じ作り方）
  advice text not null
    check (char_length(advice) between 1 and 100),  -- AI のアドバイス（ADVICE_MAX_LENGTH と同じ上限）
  created_at timestamptz not null default now(),
  primary key (advice_date, data_hash)              -- 同じ日・同じデータは1つだけ（先に入れたものを使う）
);

-- お試し（匿名ログイン）の人だけが読み書きできる。変更・削除はできない（入れたら使い回すだけ）
alter table trial_advice enable row level security;

create policy "trial users can read" on trial_advice
  for select
  to authenticated
  using ((auth.jwt() ->> 'is_anonymous')::boolean is true);

create policy "trial users can insert" on trial_advice
  for insert
  to authenticated
  with check ((auth.jwt() ->> 'is_anonymous')::boolean is true);
