-- #55 こだわり（外せない出費）。予算からは引かず、AI に「削らない出費」として伝えるだけ
create table commitments (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  name text not null,                                     -- 例：推し活
  monthly_amount int not null check (monthly_amount >= 0) -- 月にだいたいいくら（円）
);

-- 本人だけが読み書きできるようにする
alter table commitments enable row level security;

create policy "own rows" on commitments
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
