-- カテゴリが2つずつできる不具合の片付けと、同じ人に同じ名前のカテゴリを1つだけにする決まり
-- （初めて予算画面を開いたとき、初期カテゴリを作る処理がほぼ同時に2回動いて、両方が作っていた）
-- 重複が無ければ片付けは何もしない

-- 1. 余分なカテゴリ（同じ人・同じ名前で、id がいちばん小さいもの以外）に結びついた支出を、残すほうに付け替える
update expenses e
set category_id = d.keep_id
from (
  select id, min(id) over (partition by user_id, name) as keep_id
  from categories
) d
where e.category_id = d.id
  and d.id <> d.keep_id;

-- 2. 余分なカテゴリを消す（予算の金額は、残すほうのまま）
delete from categories c
using (
  select id, min(id) over (partition by user_id, name) as keep_id
  from categories
) d
where c.id = d.id
  and d.id <> d.keep_id;

-- 3. 同じ人に同じ名前のカテゴリは1つだけ
alter table categories
  add constraint categories_user_id_name_key unique (user_id, name);
