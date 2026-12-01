-- #54 プラン（無料版・有料版）と、#56 大きな出費の金額を設定に足す
-- settings の RLS（本人の行だけ）は 0001 で付けてある
alter table settings
  add column plan text not null default 'free'
    check (plan in ('free', 'paid')),                     -- free：無料版、paid：有料版（本当の支払いは無い。切りかえだけ）
  add column big_expense_threshold int not null default 10000
    check (big_expense_threshold >= 1);                   -- この金額（円）以上の予定・支出が入ったらアドバイスを作り直す
