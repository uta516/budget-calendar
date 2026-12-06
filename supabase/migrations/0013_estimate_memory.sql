-- 予定のタイトルごとに「種類・金額」を覚えておく（#57 の続き。AI を呼ぶ回数を減らし、金額をすぐ出すため）
-- 覚えるのは本人の分だけ（ほかの人とは共有しない）
create table estimate_memory (
  user_id uuid not null references auth.users on delete cascade,
  title_key text not null
    check (char_length(title_key) between 1 and 200),  -- そろえたタイトル（前後の空白を取り、全角・半角と大文字・小文字をそろえたもの）
  kind text not null
    check (kind in ('drink', 'meal', 'fun', 'trip', 'shop', 'work', 'other')),
  amount int not null check (amount >= 0),             -- 金額（円の整数）
  source text not null check (source in ('user', 'ai')), -- user：本人が予定を保存・変更した、ai：AI の予想
  prompt_version text,                                 -- AI の予想のときの、AI への指示の版（本人の記録は null）
  updated_at timestamptz not null default now(),
  primary key (user_id, title_key)
);

-- 本人だけが読み書きできるようにする
alter table estimate_memory enable row level security;

create policy "own rows" on estimate_memory
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
