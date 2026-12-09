# データの関数の使い方（画面担当向け）

Supabase のデータを読み書きする関数です。中身は `src/lib/supabase/` にあります。

## 基本のルール

- **`"use client"` のコンポーネントから呼ぶ**（ブラウザ用の Supabase クライアントを使うため）
- import はまとめて 1か所から：

  ```ts
  import { getIncomes, addIncome } from "@/lib/supabase";
  ```

- 関数はすべて `async`。`await` で結果を受け取る
- **金額は円の整数**。小数やマイナスを渡すと Error になる
- **失敗したら日本語のメッセージで Error を投げる**。`try/catch` で受け取り、`error.message` をそのまま画面に出してよい
- 自分のデータしか読み書きできない（ログイン中のユーザーのものだけ）
- 戻り値の行は DB の列名のまま（`monthly_budget`、`spent_on` など、`src/lib/dummy.ts` と同じ形）。引数はキャメルケース（`monthlyBudget` など）

## 関数の一覧

| 種類 | 関数 | 戻り値 |
|---|---|---|
| 収入 | `getIncomes()` | 収入の配列（古い順） |
| | `addIncome(name, amount)` | 追加した収入 |
| | `updateIncome(id, name, amount)` | 変更した収入 |
| | `deleteIncome(id)` | なし |
| 固定費 | `getFixedCosts()` | 固定費の配列（古い順） |
| | `addFixedCost(name, amount)` | 追加した固定費 |
| | `updateFixedCost(id, name, amount)` | 変更した固定費 |
| | `deleteFixedCost(id)` | なし |
| カテゴリ | `getCategories()` | カテゴリの配列（古い順） |
| | `addCategory(name, monthlyBudget)` | 追加したカテゴリ |
| | `updateCategory(id, name, monthlyBudget)` | 変更したカテゴリ |
| | `deleteCategory(id)` | なし（そのカテゴリの支出は「カテゴリなし」になる） |
| | `ensureDefaultCategories()` | カテゴリの配列。0件なら 食費 25000、遊び・飲み会 12000、旅行 12000、交通費 3000、その他 10300 を作ってから返す（ほぼ同時に2回呼んでも2つずつにならない） |
| 支出 | `getExpenses(month)` | その月の支出の配列（新しい日付順）。`month` は `"2026-11"` の形 |
| | `addExpense({ amount, categoryId?, eventId?, spentOn? })` | 追加した支出。`spentOn`（`"2026-11-14"` の形）を省略したら今日。`eventId` を渡すとその予定と結びつく（予想と実際の「実際」に入る）。先に自分の予定かを確かめ、見つからなければ「結びつける予定が見つかりませんでした」の Error。**`eventId` があって `categoryId` を省略・null にすると、予定の種類からカテゴリを決める**（`KIND_TO_CATEGORY`。見つからなければ「その他」、それも無いときと work の予定はカテゴリなし）。`categoryId` を渡せばそちらを使う。予定もカテゴリも無ければ「カテゴリを選んでください」の Error（`CATEGORY_REQUIRED_MESSAGE`） |
| | `deleteExpense(id)` | なし |
| 目標 | `getGoal()` | 目標。まだ無ければ `null` |
| | `saveGoal({ name, targetAmount, months, savedAmount })` | 保存した目標（1人1つ。無ければ作成、あれば更新） |
| 設定 | `getSettings()` | `{ hourlyWage, nightRate, holidayBonus }`。まだ無ければ初期値（1100・1.25・0） |
| | `saveSettings({ hourlyWage, nightRate, holidayBonus })` | 保存した設定（プランと大きな出費の金額は変えない） |
| プラン | `getPlan()` | `"free"`（無料版）か `"paid"`（有料版）。まだ無ければ `"free"` |
| | `savePlan(plan)` | 保存したプラン。`"free"`・`"paid"` 以外は Error。本当の支払いは無く、切りかえるだけ |
| 大きな出費の金額 | `getBigExpenseThreshold()` | 円の整数。まだ無ければ `10000` |
| | `saveBigExpenseThreshold(amount)` | 保存した金額。1以上の整数（円）でなければ Error |
| こだわり | `getCommitments()` | こだわり（外せない出費）の配列（登録した順） |
| | `addCommitment(name, monthlyAmount)` | 追加したこだわり。`monthlyAmount` は月にだいたいいくら（0円以上） |
| | `updateCommitment(id, name, monthlyAmount)` | 変更したこだわり |
| | `deleteCommitment(id)` | なし |
| バイト先 | `getJobs()` | バイト先の配列（登録した順。いちばん上が「最初に登録したバイト先」） |
| | `addJob(name, hourlyWage)` | 追加したバイト先。同じ名前がもうあれば「同じ名前のバイト先がもうあります」の Error |
| | `updateJob(id, name, hourlyWage)` | 変更したバイト先（ほかと同じ名前にすると上と同じ Error） |
| | `deleteJob(id)` | なし（そのバイト先が付いていた予定は残り、バイト先だけ外れる） |
| | `setEventJob(eventId, jobId)` | 変更した予定。保存してある予定にバイト先を付ける（`null` で外す）。Google から来たバイトの予定などに使う。Google には何も送らない |
| 給料の見込み | `getShiftIncome(month)` | その月の給料の見込み `ShiftIncomeSummary`（下の「給料の見込み（#58）」）。ホーム・予算のまとめにも入っているので、ふだんはまとめのほうを使う |
| | `getShiftEvents(month)` | その月にかかるバイト（work）の予定（月をまたぐ勤務・終了日時が無い予定も入る） |
| 予定 | `getEvents(month)` | その月（日本時間）に始まる予定の配列（開始日時の早い順）。`month` は `"2026-11"` の形 |
| | `addEvent({ title, kind, startsAt, endsAt?, estimatedAmount, addToGoogle?, jobId? })` | 追加した予定 ＋ `google: { added, reason?, message? }`。`addToGoogle` を省略したら true で、**Googleカレンダーにも追加する**。Google に追加できなかったときも Error は投げず、アプリにだけ保存する |
| | `updateEvent(id, { title, kind, startsAt, endsAt?, estimatedAmount, jobId? })` | 変更した予定。Google とつながっている予定は **Googleカレンダーも変わる** |
| | `deleteEvent(id)` | なし。Google とつながっている予定は **本物の Googleカレンダーからも消える**（その予定に結びついた支出は残り、結びつきだけ外れる） |
| | `syncGoogleCalendar(month)` | `{ added, updated, deleted }`。Googleカレンダーのその月の予定をアプリに同期する（手動の同期。「今すぐ同期」ボタンなど） |
| | `autoSyncCalendar()` | `{ synced, reason?, added, updated, deleted, lastSyncedAt, error?, needsRelogin? }`。前の自動同期から30分以上たっていれば、今月と来月を同期する。**Error を投げない** |

型も import できます：`Income`、`FixedCost`、`Category`、`Expense`、`Goal`、`Settings`、`Plan`、`Commitment`、`Job`、`Event`、`EventKind`、`SyncResult`、`AutoSyncResult`、`ShiftIncomeSummary`、`ExcludedShift`、`NewEventInput`、`AddEventResult`、`GoogleAddResult`、`MissedEvent`、`EventActual`、`ActualsSummary`、`EventActualsResult`、`KindAverage`。

### 予定について

- `kind`（種類）は `drink`（飲み会）／`meal`（食事）／`fun`（遊び）／`trip`（旅行）／`shop`（買い物）／`work`（バイト）／`other`（その他）のどれか。それ以外は Error。一覧は `EVENT_KINDS` で import できる
- `startsAt`・`endsAt` は ISO 形式の文字列（例：`"2026-11-20T19:00:00+09:00"`）。戻り値の `starts_at` は UTC 表記（`...+00:00`）で返ってくるので、表示するときは `new Date(starts_at).toLocaleString("ja-JP")` などで日本時間にする
- `google_event_id` が入っている予定は Googleカレンダーとつながっている予定（Google から読み込んだもの、またはアプリから Google にも追加したもの）。null はアプリだけの予定
- **Googleカレンダーへの書き込み**（addEvent・updateEvent・deleteEvent）の決まり
  - Google に送るのは**タイトルと日時だけ**。予想金額と種類は送らない（お金の情報を Googleカレンダーに出さないため）
  - 終了日時が無い予定は、開始の1時間後を終了として Google に送る（アプリの `ends_at` にも同じ値が入る）
  - 終日の予定（日本時間の 0:00 から、何日か後の 0:00 まで）は、Google にも終日の予定として送る
  - **追加**：Google に追加できなかったとき（連携が切れている、など）も止めずに、アプリにだけ保存する。戻り値の `google.added` が false になり、`google.message`（例：「Googleカレンダーには追加できませんでした（もう一度ログインしてください）」）が入るので、画面に出す。`google.reason` が `"needs-relogin"` ならログインし直しを案内する
  - **変更・削除**：Google が失敗したら、アプリも変えずに Error を投げる（Google とアプリでずれないように）。Google ですでに消えていた予定は、エラーにせずアプリだけ処理する（変更のときは、その予定はアプリだけの予定になる）
  - Google から同期した予定も、タイトルと日時を変えられる（Google 側も同じように変わるので、次の同期で元に戻らない）
  - **削除の前に「Googleカレンダーからも消えます」と確認を出す**（`google_event_id` がある予定は、本物の Googleカレンダーから消えるため）
  - **Google を待つのは8秒まで**（トークンの準備を含む。`.env.local` の `CALENDAR_WRITE_TIMEOUT_MS` で変えられる）。Google がとても遅いときに「保存中…」のまま止まらないように
    - **追加**：時間切れも「Google に追加できなかった」と同じ扱い。アプリにだけ保存し、`google.added` が false、`google.reason` が `"error"` になる
      - 注意：時間切れでも、Google がもう予定を作り終えていることがある。そのときは次の同期で Google の予定がもう1件入り、アプリの中で同じ予定が2つになる（片方を消してもらう）
    - **変更・削除**：時間切れなら、アプリは変えずに Error を投げる（「Googleカレンダーの返事が無かったので、変更しませんでした。少し待ってからもう一度試してください（…）」など。メッセージをそのまま画面に出す）
      - 注意：時間切れでも、Google 側だけ変わっていることがある。削除は、次の同期でアプリからも消える。変更は、次の同期でタイトルと日時が Google に合わせてそろうが、種類と予想金額の変更は残らないので、もう一度直してもらう
- `syncGoogleCalendar` の決まり
  - 新しく入る予定は、タイトルから種類と予想金額を入れる（計算担当の `estimateEvent`。例：「サークル飲み会」→ drink・4,000円、「バイト」→ work・0円、当てはまらない「授業」など → other・0円）
  - **タイトルに登録したバイト先の名前があれば、バイトにする（#58。新しく入る予定だけ）**：`estimateEvent` の種類が other か work で、タイトルにバイト先の名前が入っていれば、work・0円にして、そのバイト先を付ける
    - 例（カフェ・塾を登録しているとき）：「カフェ」→ work・カフェ、「カフェ 10-15」→ work・カフェ
    - 言葉で種類が決まった予定は変えない：「カフェでランチ」→ meal のまま、「塾の友達と飲み会」→ drink のまま
    - **1文字の名前**（「塾」など）は、ほかの言葉にまぎれないよう、**タイトル全体がその名前のときだけ**バイトにする：「塾」→ work・塾、「塾長と面談」「学習塾の説明会」→ other のまま
    - 全角・半角（「ｶﾌｪ」と「カフェ」）、大文字・小文字、前後の空白は区別しない
    - すでにある予定の種類・予想金額は変えない（ユーザーが直した値を守るため）
  - すでにある予定は、タイトルと日時だけ更新する（ユーザーが直した種類と金額は消さない）。Google でタイトルを変えても、種類と金額は入れ直さない
  - **バイト先を自動で付ける（#58）**：同期した月に始まる、Google から来たバイト（work）の予定のうち、バイト先が空のものに付ける（新しく入る予定も、すでにある予定も）
    - タイトルにバイト先の名前があれば、そのバイト先（2つ以上なら名前の長いほう、同じ長さなら先に登録したほう。全角・半角、大文字・小文字は区別しない。すでにバイトと決まっているので、1文字の名前も部分一致で探す。「塾バイト」→ 塾）。無ければ、最初に登録したバイト先
    - すでにバイト先が付いている予定は変えない。バイト先が1つも無ければ付けない
    - アプリで手入力した予定（`google_event_id` が無い）には付けない。空のままなら、給料の見込みで「バイト先未設定」として外れた一覧に出る
  - Googleで消された予定は、アプリでも消える
  - 「もう一度ログインしてください」の Error が出たら、ログアウトしてログインし直してもらう
- 自動同期（`autoSyncCalendar`）の決まり
  - **ホームとカレンダーを開いたときに呼ぶ**。前の自動同期から30分たっていなければ、何もせずにすぐ返る（30分の判定はサーバー側なので、何度呼んでもよい）
  - 同期するのは今月と来月（日本時間）。決まりは `syncGoogleCalendar` と同じ
  - ログインした直後にも、今月と来月を自動で同期している（8秒を超えたら打ち切ってホームに移動し、ホームを開いたときの自動同期でやり直す）
  - 失敗しても Error は投げず、`synced: false, reason: "error", error: "…"` を返す。`needsRelogin` が true なら、ログインし直してもらう
  - 同期したあとは、`getEvents` や `getHomeSummary` を読み直すと新しい予定が反映される
  - 最後に自動同期した時刻は `lastSyncedAt`（google_tokens.last_synced_at）。手動の `syncGoogleCalendar` では変わらない
- 終日の予定は、その日の 0:00（日本時間）に始まり、翌日の 0:00 に終わる予定として入る

## 呼び出し例

### 画面での基本の形

```tsx
"use client";

import { useEffect, useState } from "react";
import { getIncomes, type Income } from "@/lib/supabase";

export default function IncomeList() {
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getIncomes()
      .then(setIncomes)
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <p className="text-red-600">{error}</p>;
  return (
    <ul>
      {incomes.map((i) => (
        <li key={i.id}>{i.name}：{i.amount.toLocaleString()}円</li>
      ))}
    </ul>
  );
}
```

### 収入

```ts
const incomes = await getIncomes();
const income = await addIncome("仕送り", 50000);
await updateIncome(income.id, "仕送り（12月）", 52000);
await deleteIncome(income.id);
```

- バイト代は、バイトの予定（シフト）から自動で計算して収入に足す（#58。下の「給料の見込み」）。手入力の収入は名前で見分けないので、「バイト」を手入力すると二重になる。画面で、手入力に入れないよう案内する

### 固定費

```ts
const costs = await getFixedCosts();
const cost = await addFixedCost("スマホ代", 3000);
await updateFixedCost(cost.id, "スマホ代", 3300);
await deleteFixedCost(cost.id);
```

### カテゴリ

```ts
// 初めて開いた画面では、これを呼べば必ずカテゴリがある状態になる
const categories = await ensureDefaultCategories();

const all = await getCategories();
const category = await addCategory("推し活", 5000);
await updateCategory(category.id, "推し活", 8000);
await deleteCategory(category.id);
```

- **同じ人に同じ名前のカテゴリは1つだけ**（`unique (user_id, name)`。`supabase/migrations/0014_categories_unique.sql`）。名前は前後の空白を取って比べる（全角・半角、大文字・小文字は別の名前）
  - `addCategory`・`updateCategory` で同じ名前にしようとすると、「同じ名前のカテゴリがすでにあります。別の名前にしてください」の Error（`DUPLICATE_CATEGORY_MESSAGE`）
- `ensureDefaultCategories()` は、同じ名前がすでにあれば入れない（upsert の `ignoreDuplicates`）。予算画面と記録画面などで、ほぼ同時に2回呼ばれても初期カテゴリが2つずつにならない（前は2つずつできる不具合があった）
- お試しの見本データ（`/api/trial/start`）も同じ決まりで入れる
- 0014 では、すでに重複していたカテゴリを片付けた（同じ人・同じ名前で id がいちばん小さいものを残し、予算の金額は残すほうのまま。余分なほうの支出は残すほうに付け替えてから消した）

### 支出

```ts
const expenses = await getExpenses("2026-11");

// 日付を省略すると今日
const expense = await addExpense({ amount: 850, categoryId: 1 });
// 日付と予定を指定する場合
await addExpense({ amount: 2500, categoryId: 2, eventId: 10, spentOn: "2026-11-10" });
// 予定を選んでカテゴリを選ばないときは、予定の種類から決まる（飲み会なら「遊び・飲み会」）
await addExpense({ amount: 3000, eventId: 10 });

await deleteExpense(expense.id);
```

### 目標

```ts
const goal = await getGoal(); // 無ければ null
await saveGoal({ name: "春休みの旅行資金", targetAmount: 30000, months: 3, savedAmount: 10000 });
```

### 設定

```ts
const settings = await getSettings(); // 無ければ { hourlyWage: 1100, nightRate: 1.25, holidayBonus: 0 }
await saveSettings({ ...settings, hourlyWage: 1200 });
```

### プラン・大きな出費の金額（#54・#56）

```ts
const plan = await getPlan();            // "free" か "paid"。無ければ "free"
await savePlan("paid");                  // 設定の切りかえスイッチ（本当の支払いは無い）

const threshold = await getBigExpenseThreshold(); // 無ければ 10000
await saveBigExpenseThreshold(15000);             // 1以上の整数（円）
```

- 時給などの `getSettings` / `saveSettings` とは別の関数。`saveSettings` を呼んでも、プランと大きな出費の金額は変わらない（逆も同じ）
- **まだ何にもつないでいない**：無料版で AI を止める処理（#54）、大きな出費でアドバイスを作り直す処理（#56）は、別の PR で入れる

### こだわり（#55）

```ts
const commitments = await getCommitments();     // [{ id, name, monthly_amount, user_id }, ...]
await addCommitment("推し活", 5000);            // 月にだいたい 5,000円
await updateCommitment(id, "推し活", 6000);
await deleteCommitment(id);
```

- こだわりの金額は**予算から引かない**。AI に「削らない出費」として伝えるだけ（AI に渡す処理は計算担当・別の PR）

### バイト先（#58）

```ts
const jobs = await getJobs();                   // [{ id, name, hourly_wage, user_id }, ...]（登録した順）
const cafe = await addJob("カフェ", 1100);
await updateJob(cafe.id, "カフェ", 1150);
await deleteJob(cafe.id);                       // 付いていた予定は残り、バイト先だけ外れる

// 予定にバイト先を付ける（バイト＝work の予定だけ）
await addEvent({ title: "カフェ", kind: "work", startsAt, endsAt, estimatedAmount: 0, jobId: cafe.id });
await updateEvent(id, { title, kind: "work", startsAt, endsAt, estimatedAmount: 0, jobId: cafe.id });
await setEventJob(eventId, cafe.id);            // 保存してある予定（Google から来た予定など）に付ける。null で外す
```

- 予定の `job_id` に、付いているバイト先の id が入る（無ければ null）
- バイト以外の予定にバイト先を付けると「バイト先はバイトの予定にだけ付けられます」の Error
- `updateEvent` で種類をバイト以外にすると、バイト先は自動で外れる。`jobId` を省略すると、今のバイト先のまま
- 自分のバイト先でない（存在しない）id を付けると「バイト先が見つかりませんでした」の Error
- Google から来たバイトの予定には、同期のときに自動でバイト先が付く（上の「予定について」の `syncGoogleCalendar` の決まり）
- settings の時給・深夜の倍率・休日手当（`getSettings`）は、今の設定画面が使っているので残してある。**給料の見込みには使わない**（時給はバイト先の `hourly_wage`、深夜の倍率は 1.25 で固定）

### 給料の見込み（#58。src/lib/supabase/shifts.ts）

```ts
const income = await getShiftIncome("2026-12");
// ふだんは getHomeSummary() の home.shiftIncome、getBudgetSummary() の budget.shiftIncome を使えばよい
```

戻り値 `ShiftIncomeSummary`：

| 項目 | 意味 |
|---|---|
| `month` | `"2026-12"` |
| `totalAmount` | その月の給料の見込みの合計（円）。エラーのときは 0 |
| `jobs` | バイト先ごと `{ jobId, jobName, hourlyWage, shiftCount, regularMinutes, nightMinutes, totalMinutes, amount }`（登録した順。シフトのあるバイト先だけ） |
| `shifts` | 予定ごと `{ eventId, title, jobId, jobName, startsAt, endsAt, amount, ... }`（月をまたぐ勤務は、その月に入る分だけ） |
| `excluded` | 計算から外れたバイトの予定 `{ eventId, title, date, reason }`。`reason` は「終了日時なし」「不正な日時」「終了日時が開始日時以下」「終日相当の予定」「バイト先未設定」「バイト先が存在しない」のどれか |
| `hasJobs` | バイト先が1つ以上あるか |
| `error` | 計算でエラーが出たときの理由。ふだんは `null` |

- 計算は計算担当の `estimateMonthlyShiftIncome`（日本時間 22〜翌5時は深夜で 1.25 倍。休憩・税は考えない）
- 読むのは、その月にかかるバイト（work）の予定：`starts_at < 月の終わり` かつ `ends_at > 月のはじめ`（月をまたぐ勤務も入り、その月の分だけ数える）。終了日時が無い予定は、その月に始まるものを読み、「終了日時なし」として外れた一覧に出す
- DB の日時（マイクロ秒が付くことがある）は、計算に渡す前にミリ秒までにそろえる
- **計算でエラーが出ても止めない**：`totalAmount` 0・`error` に理由を入れて返す（ホーム・予算のまとめも止まらない）。読み込み（DB）に失敗したときは、ほかの関数と同じく Error を投げる
- 画面での使い方の例
  - `hasJobs` が true なら「バイト代はシフトから自動で計算されます」と出す（手入力の収入に「バイト」を入れないよう案内する）
  - `excluded` があれば「〇月〇日の〇〇は終了時刻が無いので、給料の見込みに入っていません」などと出す
  - `error` があれば「給料の見込みを計算できませんでした」と出す

### 予定

```ts
const events = await getEvents("2026-11");

// Googleカレンダーにも追加する（addToGoogle を省略したら true）
const event = await addEvent({
  title: "サークルの飲み会",
  kind: "drink",
  startsAt: "2026-11-20T19:00:00+09:00",
  endsAt: "2026-11-20T22:00:00+09:00",
  estimatedAmount: 4000,
});
if (!event.google.added && event.google.reason !== "not-requested") {
  setNotice(event.google.message); // 「Googleカレンダーには追加できませんでした」（予定はアプリに保存できている）
}

// アプリにだけ追加する
await addEvent({ title: "家計簿の見直し", kind: "other", startsAt: "2026-11-21T10:00:00+09:00", estimatedAmount: 0, addToGoogle: false });

// 変更（Google とつながっていれば Google も変わる）
await updateEvent(event.id, {
  title: "サークルの飲み会",
  kind: "drink",
  startsAt: "2026-11-20T19:00:00+09:00",
  estimatedAmount: 3500,
});

// 削除（Google とつながっていれば、本物の Googleカレンダーからも消える）
if (!event.google_event_id || window.confirm("Googleカレンダーからも消えます。削除しますか？")) {
  await deleteEvent(event.id);
}

// 「今すぐ同期」ボタンなどで、指定した月を同期する
const { added, updated, deleted } = await syncGoogleCalendar("2026-11");
```

### 自動同期（ホーム・カレンダーを開いたとき）

```tsx
useEffect(() => {
  (async () => {
    const result = await autoSyncCalendar(); // Error は投げない
    if (result.needsRelogin) {
      setMessage("Googleカレンダーと連携するため、もう一度ログインしてください");
    } else if (result.synced && result.added + result.updated + result.deleted > 0) {
      setHome(await getHomeSummary()); // 予定が変わったので読み直す
    }
  })();
}, []);
```

### エラーの受け取り方

```ts
try {
  await addExpense({ amount: Number(input), categoryId });
} catch (e) {
  setError((e as Error).message); // 例：「金額は0以上の整数（円）で入力してください」
}
```

## 予想と実際（記録し忘れた予定・予想と実際・種類ごとの平均）

予定の「予想金額」と、実際に使った額を比べるための関数です（No.29・34・39 の土台）。中身は `src/lib/supabase/eventActuals.ts`、計算は `eventActualsCore.ts`（テスト付き）。

```ts
import { getMissedEvents, getEventActuals, getKindAverages, linkExpenseToEvent } from "@/lib/supabase";
```

**「実際」は、予定に結びついた支出（`expenses.event_id`）の合計です。** 支出を記録するときに `addExpense({ ..., eventId })` で予定を選んでおかないと、「実際」は空（記録なし）のままになります。支出の日付が予定と別の月でも、結びついていれば数えます。

| 関数 | 戻り値 |
|---|---|
| `getMissedEvents(month?)` | 記録し忘れた予定の配列 `{ eventId, title, kind, date, startsAt, endsAt, estimated }`（開始日時の早い順）。`month` を省略したら今月 |
| `getEventActuals(month?)` | `{ month, events, summary }`。`events` は予定ごとの `{ eventId, title, kind, date, startsAt, ended, estimated, actual, diff, expenseCount, recorded }`、`summary` はまとめ |
| `getKindAverages()` | 種類ごとの `{ kind, average, count, total }`（1回あたりの実際の支出・件数・合計） |
| `linkExpenseToEvent(expenseId, eventId)` | 記録済みの支出を予定に結びつける。`eventId` を `null` にすると結びつきを外す。戻り値は変更後の支出。`addExpense` と同じく、先に自分の予定かを確かめる。カテゴリが空の支出を結びつけるときは、予定の種類からカテゴリを入れる（カテゴリが入っている支出と、外すときは変えない） |

### 記録し忘れた予定（getMissedEvents）
- その月の予定のうち、**もう終わっていて**（終了日時が今より前。終了日時が無い予定は開始日時で判定）、**結びついた支出が1件も無い**もの
- **外すもの**：種類が `work`（バイトは出費ではないため）、**予想金額が0円の予定**（Google から同期した授業や会議などは other・0円で入るので、一覧がそれで埋まらないように）
- 予想金額を入れ直せば（0円 → 1円以上）、一覧に出るようになる

### 予想と実際（getEventActuals）
- `work` の予定は外す。予想金額が0円の予定は入れる（0円の予定に支出を結びつけた場合も見られるように）
- `actual`：結びついた支出の合計（記録が無ければ 0）。`expenseCount`：その件数。`recorded`：1件以上あるか
- `diff`：**実際 − 予想**（プラスなら予想より多く使った）。記録が無い予定は `null`
- `ended`：もう終わっているか（まだ終わっていない予定も一覧に入る）
- `summary`：`{ recordedCount, missedCount, upcomingCount, estimated, actual, diff }`
  - `estimated`・`actual`・`diff` は、**支出が記録されている予定だけ**の合計（記録が無い予定を混ぜると、差が意味を持たないため）
  - `missedCount` は `getMissedEvents` と同じ数え方（予想0円は数えない）

### 種類ごとの実際の平均（getKindAverages）
- もう終わっていて、支出が記録されている予定だけを使う（月は区切らず、過去の予定すべて）。`work` は外す
- `average` は1円単位で四捨五入。並びは種類の順（drink・meal・fun・trip・shop・other）
- 例：飲み会3回で 3,000円・5,500円・4,001円 → `{ kind: "drink", average: 4167, count: 3, total: 12501 }`

### 呼び出し例

```tsx
// 記録し忘れた予定を出し、押したら「記録する」画面へ（その予定の eventId を渡す）
const missed = await getMissedEvents();
missed.map((m) => <li key={m.eventId}>{m.date} {m.title}（予想 {m.estimated.toLocaleString()}円）</li>);

// 新しく記録するとき：予定を選んで eventId を渡す
await addExpense({ amount: 2800, categoryId, eventId: m.eventId });

// もう記録してある支出を、あとから予定に結びつける（外すときは null）
await linkExpenseToEvent(expense.id, m.eventId);

// 予想と実際
const { events, summary } = await getEventActuals();
events.filter((a) => a.recorded).map((a) => `${a.title}：予想 ${a.estimated}円・実際 ${a.actual}円（${a.diff! >= 0 ? "+" : ""}${a.diff}円）`);

// 種類ごとの平均（No.39：予想金額を自動で直すときに使う）
const averages = await getKindAverages();
```

## まとめの関数（src/lib/summary.ts）

データを読み込み、`src/lib/budget.ts` の計算までして、**画面がそのまま表示できる数字**を返す関数です。画面では、収入や支出を自分で合計したり、budget.ts を呼んだりしなくて大丈夫です。

```ts
import { getHomeSummary, getBudgetSummary } from "@/lib/summary";
```

- `"use client"` のコンポーネントから呼ぶ（中でデータの関数を使うため）
- 金額はすべて円の整数。データが0件でもエラーにせず、0円で返す
- 日付は日本時間、週は月曜はじまり
- 目標がある場合は、目標の「月にいくら」を貯金として引いてから、自由に使えるお金を計算する
- 型も import できる：`HomeSummary`、`DayGuide`、`UpcomingEvent`、`BudgetSummary`、`CategorySummary`、`GoalSummary`、`EstimatedSpending`、`EstimatedEvent`
- 記録していない過ぎた予定は、予想金額を「使った分」に数える（#94。下の「記録していない過ぎた予定（#94）」）

### getHomeSummary(today?) … ホーム画面

`today`（Date）を省略したら今。戻り値 `HomeSummary`：

| 項目 | 意味 |
|---|---|
| `today` / `month` | 今日 `"2026-11-18"`、今月 `"2026-11"`（日本時間） |
| `incomeTotal` | 今月の収入（手入力の収入 ＋ 給料の見込み） |
| `manualIncomeTotal` | 手入力の収入の合計 |
| `shiftIncome` | 今月の給料の見込み（`ShiftIncomeSummary`。上の「給料の見込み（#58）」） |
| `freeMoney` | 今月自由に使えるお金（収入 − 固定費 − 目標の月の貯金。収入は手入力 ＋ 給料の見込み） |
| `monthLeft` | 今月あと使えるお金（記録していない過ぎた予定の予想金額も引いてある） |
| `weekBudget` | 今週の予算 |
| `weekSpent` | 今週使った額（今週のうち、今日と同じ月の日の分だけ。記録していない過ぎた予定の予想金額も入る） |
| `weekLeft` | 今週あと使えるお金（予定で使う分も込み） |
| `todayGuide` | 今日の目安（`days` の今日の `guide` と同じ。今日の予定分も込み）。決め方は下の「日ごとの目安の決め方」 |
| `plannedTotal` | 今日〜（日曜と月末の早いほう）の予定で取り分けた額の合計 |
| `normalLeft` | 普段使いに回せる残り（`weekLeft − plannedTotal`。マイナスなら0） |
| `shortage` | 予定分が今週あとを超えた額（足りない額。超えなければ0）。1円以上なら「予定だけで今週の予算を超えています」などを出す |
| `plannedUntilMonthEnd` | `{ amount, count }`：今日から月末までの予定の予想金額の合計と件数（work・予想0円・記録済みの予定は入れない） |
| `dailyMoney` | 普段使いに回せるお金（今月あと − 予定で使う見込み。マイナスもそのまま） |
| `estimatedSpent` | 記録していない過ぎた予定を予想金額で数えている分 `{ amount, count, weekAmount, weekCount, events }`（今月。`weekAmount`・`weekCount` は今週の分）。下の「記録していない過ぎた予定（#94）」 |
| `days` | 今週（月〜日）の7日分。下の表 |
| `upcomingEvents` | これからの予定（今日以降、近い順に最大3件）：`{ id, title, kind, startsAt, date, estimatedAmount }` |

`days` の1日分（`DayGuide`）：

| 項目 | 意味 |
|---|---|
| `date` / `weekday` | `"2026-11-18"` / `"水"` |
| `isToday` / `isPast` | 今日か、今日より前か |
| `inMonth` | 今日と同じ月の日か（月をまたぐ週で、前後の月の日は false。灰色にするなどに使う） |
| `guide` | その日の目安（`normal + planned`）。過ぎた日は `null`。**翌月の日は 0**（今日の月の数字だけで計算するため。日付だけ出す） |
| `normal` | その日の普段使いの目安。過ぎた日と翌月の日は `null` |
| `planned` | その日に予定分として取り分けた額。過ぎた日と翌月の日は `null`。work・予想0円・記録済みの予定は入らない |
| `spent` | その日に使った額（今日と同じ月の日だけ。前の月の日は0）。記録していない過ぎた予定の予想金額も入る（その日の分は `estimatedSpent.events` の `date` で分かる） |
| `plannedAmount` / `eventCount` | その日の予定の予想金額の合計と件数（work・記録済みの予定も含む。目安の `planned` とは別） |

#### 日ごとの目安の決め方
計算は `src/lib/budget.ts` の `allocateDailyBudget(days, weekLeft, plans)`（計算担当）。summary.ts は、次の3つを用意して渡す。
- `days`：今日〜（その週の日曜と、今日の月の月末の早いほう）。翌月の日は渡さない
- `weekLeft`：今週あと（今までと同じ）
- `plans`：`days` の日に始まる予定のうち、次を外したもの（`{ date, amount }`）
  - 種類が `work`
  - 予想金額が0円
  - 記録済み（`expenses.event_id` で支出が1件でも結びついている。支出の日付が別の月でも記録済み）
  - 今日すでに終わった予定は、記録されていなければ入れる（時刻は見ない）
  - 何日もまたぐ予定は、始まる日の分として数える

`allocateDailyBudget` は、予定分を取り分けた残り（`normalLeft`）を `days` で均等に割って `normal`（10円単位で切り捨て）にし、予定のある日はその予定分を足して `guide` にする。

例：今週あと 6,000円、今日（水）〜日曜の5日、金曜に飲み会 2,000円
→ `plannedTotal` 2,000円・`normalLeft` 4,000円・`normal` 800円 → 今日の目安 800円、金曜の目安 2,800円

```tsx
const [home, setHome] = useState<HomeSummary | null>(null);
useEffect(() => {
  getHomeSummary().then(setHome).catch((e: Error) => setError(e.message));
}, []);

// 表示例
<p>今週あと {home.weekLeft.toLocaleString()}円</p>
<p>今日の目安 {home.todayGuide.toLocaleString()}円</p>
{home.days.map((d) => (
  <span key={d.date}>{d.weekday} {d.guide === null ? "−" : `${d.guide}円`}</span>
))}
```

### getBudgetSummary(month?) … 予算画面

`month`（`"2026-11"`）を省略したら今月。戻り値 `BudgetSummary`：

| 項目 | 意味 |
|---|---|
| `month` | `"2026-11"` |
| `incomeTotal` | 収入の合計（手入力の収入 ＋ その月の給料の見込み） |
| `manualIncomeTotal` | 手入力の収入の合計（収入の内訳に使う） |
| `shiftIncome` | その月の給料の見込み（`ShiftIncomeSummary`） |
| `monthLeft` | その月あと使えるお金（記録していない過ぎた予定の予想金額も引いてある） |
| `categories` | カテゴリごとの `{ id, name, budget, spent, estimated, estimatedEvents, planned, plannedEvents, left }`（予算・使った額・そのうち予想の分・その予定・予定の額・予定の一覧・残り）。下の表 |
| `uncategorizedSpent` | カテゴリなし（カテゴリを削除した）の支出の合計 ＋ 入れるカテゴリが見つからなかった（「その他」も無い）過ぎた予定の予想金額 |
| `uncategorizedEstimated` / `uncategorizedEstimatedEvents` | `uncategorizedSpent` のうち予想で数えた分と、その予定の一覧 |
| `uncategorizedPlanned` / `uncategorizedPlannedEvents` | 入れるカテゴリが見つからなかった予定（「その他」も無いとき）の予想金額の合計と、その一覧 |
| `goal` | `{ name, targetAmount, savedAmount, remaining, perMonth }`（目標額・たまった額・あといくら・月にいくら）。目標が無ければ `null` |
| `estimatedSpent` | 記録していない過ぎた予定を予想金額で数えている分 `{ amount, count, weekAmount, weekCount, events }`（その月。`weekAmount`・`weekCount` は0） |

`categories` の1件分（`CategorySummary`）：

| 項目 | 意味 |
|---|---|
| `budget` | 月の予算 |
| `spent` | 使った額（モックの緑）。支出 ＋ 記録していない過ぎた予定の予想金額（`estimated`） |
| `estimated` / `estimatedEvents` | `spent` のうち、記録していない過ぎた予定を予想金額で数えた分と、その予定 `{ id, title, date, amount }` の一覧 |
| `planned` | 予定で使う額（モックのオレンジ）。今日以降でその月の予定の予想金額を、予定の種類からカテゴリに振り分けた合計。記録済み（支出が結びついている）の予定は入れない |
| `plannedEvents` | そのカテゴリに入った予定 `{ id, title, date, amount }` の一覧（日付の早い順）。予想金額が0円・記録済みの予定は入れない |
| `left` | 残り（予算 − 使った額 − 予定の額）。マイナスもそのまま |

予定の種類 → カテゴリ（`KIND_TO_CATEGORY` で import できる。`@/lib/summary` からも `@/lib/supabase` からも同じもの。決め方は `categoryIdForEvent(kind, categories)`。支出の記録・記録画面でも同じ決まりを使う）：

| 種類 | カテゴリ |
|---|---|
| drink（飲み会）・fun（遊び） | 遊び・飲み会 |
| meal（食事） | 食費 |
| trip（旅行） | 旅行 |
| shop（買い物）・other（その他） | その他 |
| work（バイト） | 数えない |

- カテゴリは名前で探す。名前を変えたなどで見つからなければ「その他」に入れ、「その他」も無ければ `uncategorizedPlanned` に入る
- `planned` の対象は今日以降の予定だけ。過去の月を指定すると予定の額は0、来月以降を指定するとその月の予定すべて
- 昨日までの予定で記録していないものは、同じ対応表で `spent`（`estimated`）に入る。過去の月を指定するとその月の予定すべてが対象、来月以降は0件
- Googleから新しく同期した予定は、タイトルから種類と予想金額が入る（当てはまらないタイトルは other・0円なので数えない）。この決まりより前に同期した予定は other・0円のまま

`perMonth` は（目標額 − たまった額）÷ 月数を1円単位で切り上げた額です。達成したら0になります。

```tsx
const summary = await getBudgetSummary();

// 表示例：遊び・飲み会　使った 2,500円　予定 7,500円（サークル飲み会・映画）　残り 2,000円
summary.categories.map((c) => (
  <p key={c.id}>
    {c.name}　使った {c.spent.toLocaleString()}円
    {c.planned > 0 && `　予定 ${c.planned.toLocaleString()}円（${c.plannedEvents.map((e) => e.title).join("・")}）`}
    　残り {c.left.toLocaleString()}円
  </p>
));

if (summary.goal) console.log(`あと${summary.goal.remaining}円、月に${summary.goal.perMonth}円`);
```

※ カテゴリが0件の人には、先に `ensureDefaultCategories()` を呼んでおく（`getBudgetSummary` はカテゴリを作らない）

### 記録していない過ぎた予定（#94）

予定が終わって支出を記録しないと、その予定のお金がどこにも数えられず、残りが多く見えてしまう。そこで、ホーム・予算のまとめでは、**記録していない過ぎた予定の予想金額を「使った分」として数える**。

- 対象：その月の1日〜**昨日**に始まった予定（日本時間の開始日。何日もまたぐ予定は始まる日の分）で、次のどれでもないもの
  - 種類が `work`
  - 予想金額が0円
  - 記録済み（`expenses.event_id` で支出が1件でも結びついている。支出の日付が別の月でも記録済み）
- 今日の予定は数えない。記録するまでは今日の目安に予定分として取り分けているので、日付が変わってから数える
- 入るところ：ホームの `monthLeft`・`weekSpent`（→ `weekLeft`・日ごとの目安）・`days[].spent`・`dailyMoney`、予算の `monthLeft`・カテゴリの `spent`（→ `left`）。カテゴリは上の `KIND_TO_CATEGORY` で決める
- 支出を記録して予定に結びつける（`addExpense` に `eventId` を渡す、または `linkExpenseToEvent`）と、その予定は対象から外れ、**実際の金額だけ**を数える（二重に数えない）
- 同じ決まりで、記録済みの予定は「予定で使う見込み」（ホームの `plannedUntilMonthEnd`、予算の `planned`）にも入れない（支出はもう使った額に入っているため）
- 画面に「〇件の予定を予想の金額で数えています」と出すときは、件数・一覧に **`estimatedSpent.events`** を使う（`getMissedEvents` は終わった時刻で判定するので、今日すでに終わった予定も入り、件数が合わないことがある）

```tsx
const home = await getHomeSummary();
if (home.estimatedSpent.count > 0) {
  // 例：記録していない予定 2件・3,000円を、予想の金額で使った分に数えています
  <p>記録していない予定 {home.estimatedSpent.count}件・{home.estimatedSpent.amount.toLocaleString()}円を、予想の金額で使った分に数えています</p>
}
```

## AI の先読みアドバイス（src/lib/ai/advice.ts）

ホームのまとめ（今週あと、今日の目安、予定で使う見込み、これからの予定など）をもとに、AI（Gemini）が短いアドバイスを1〜2文で作ります。

```ts
import { getAdvice } from "@/lib/ai/advice";
```

- `"use client"` のコンポーネントから呼ぶ（AI の鍵はサーバー側だけで使う。`src/lib/ai/gemini.ts` は画面から import しない。import すると build エラーになる）
- **Error は投げない**。失敗も戻り値で返す
- **AI を使うのは有料版（plan が `"paid"`）だけ**（#54）。無料版（`"free"`）は AI を呼ばず、決まった応援の言葉を返す（`source: "cheer"`、`reason: "free-plan"`、`plan: "free"`）。回数も数えない。プランを読めなかったときも AI を呼ばない（`reason: "error"`）
  - 応援の言葉は数字の入らない5つの言葉から、日付で1つを選ぶ（同じ日は同じ言葉）。中身は `src/lib/ai/cheer.ts` で、**画面担当が自由に直してよい**
  - 以下の「使い回し」「1日10回」「決まった文」は有料版の話
- **作り直すのは次のときだけ**（#56・#55）。それ以外は、その日に作ったアドバイスを使い回す（AI を呼ばないので速い）
  - その日のアドバイスがまだ無い（日付が変わった・初めて開いた）
  - 前に作ったときから、**大きな出費**が増えた・変わった・消えた
  - 前に作ったときから、**こだわり**が増えた・変わった（名前・金額）・消えた
  - **AI への指示の版**（計算担当の `prompts.ts` の `PROMPT_VERSION`）が上がった
  - 小さな支出や予定が変わっただけなら作り直さない（AI には、今日の目安などの変わる金額を書かせない決まりにしているので、使い回してもずれない）
  - 比べるのは、この3つ（大きな出費・こだわり・指示の版）から作った指紋（`src/lib/ai/adviceKey.ts`、テスト付き）。お試しの人どうしの使い回し（`trial_advice`）も同じ指紋で探す
  - 大きな出費かこだわりを読めなかったときは、作り直すかを決められないので AI を呼ばない（その日のアドバイスがあれば使い回し、無ければ決まった文）
- **AI に渡すもの**：`toAdviceInput(ホームのまとめ, { bigExpenses, commitments })`（形は計算担当の `prompts.ts`）
  - こだわりは `{ name, monthlyAmount }[]`。予算からは引かず、AI にも削るように言わせない（計算担当の指示）
- **大きな出費**：金額が設定の「大きな出費の金額」（`getBigExpenseThreshold()`、最初は 10,000円）以上のもの
  - 予定：予想金額がその金額以上で、**今日〜13日後（2週間）**に始まるもの（バイトは外す）。月をまたいでも見る
  - 支出：金額がその金額以上で、**今月**のもの
  - 大きな出費の金額を変えて一覧が変わったときも作り直す
  - AI にも、大きな出費の一覧（日付・名前・金額）を渡す。中身は `src/lib/ai/bigExpenses.ts`（テスト付き）
- AI での作り直しは1人1日10回まで（失敗した回も数える。お試しの人は3回で、お試しの人どうしで使い回す。下の「お試しモード」）。使い切ったら、決まった文になる
- AI が使えないとき（鍵が無い・失敗・時間切れ・回数の上限）は、決まった文（例：「金曜にサークル飲み会（4,000円）があるので、木曜までは1日1,200円以内がおすすめです。」）を返す

戻り値 `AdviceResult`：

| 項目 | 意味 |
|---|---|
| `advice` | アドバイスの文（無料版は応援の言葉）。取得そのものに失敗したとき（ログインしていないなど）だけ `null` |
| `source` | `"ai"`＝AIで作った、`"fallback"`＝決まった文（有料版で AI が使えなかった）、`"cheer"`＝応援の言葉（無料版。AI は呼んでいない）。取得に失敗したときは `null` |
| `plan` | `"free"`（無料版）か `"paid"`（有料版）。取得に失敗した・プランを読めなかったときは `null` |
| `reason` | 決まった文・応援の言葉になった理由：`"free-plan"`（無料版）、`"no-key"`（鍵が無い）、`"limit"`（今日の10回を使い切った）、`"timeout"`（10秒以内に答えなかった）、`"error"`（そのほかの失敗・プランを読めなかった） |
| `cached` | 今日作ったアドバイスを使い回したか（大きな出費が変わっていないとき） |
| `bigExpenses` | 大きな出費の一覧 `{ date, name, amount, type: "予定" \| "支出" }[]`（有料版だけ）。この一覧が変わったときだけ作り直す。支出の `name` は、結びついた予定のタイトル → カテゴリ名 → 「支出」 |
| `remainingToday` | 今日あと何回 AI で作り直せるか（無料版は `null`） |
| `error` / `needsRelogin` | 取得そのものに失敗したときのメッセージ／再ログインが必要か |

```tsx
const [advice, setAdvice] = useState<string | null>(null);
useEffect(() => {
  getAdvice().then((r) => setAdvice(r.advice)); // Error は投げない
}, []);

{advice && <p>💡 {advice}</p>}
```

- 支出を入れたあとなどに呼び直すと、大きな出費が変わっていれば新しいアドバイスになる（小さな支出なら、その日のアドバイスのまま）
- AI で作ったか決まった文かで見た目を変えたいときは、`source` を見る
- AI キャラクター（#59）は、`plan === "free"`（または `source === "cheer"`）なら応援の言葉、`"paid"` なら AI のアドバイスとして、`advice` をそのまま話させればよい
- AI に何を聞くか（プロンプト）は計算担当の `src/lib/ai/prompts.ts`

### アドバイスを見るために有料版に切りかえる（デモ・確認のとき）

プランは最初 `"free"`（無料版）なので、そのままだとホームには応援の言葉しか出ません。AI のアドバイスを見るときは `"paid"` に切りかえます（本当の支払いは無い）。

- **手元（`npm run dev`）**：http://localhost:3000/dev/data-check の「プラン（無料版・有料版）」で「有料版にする」を押す（「今のプランを見る」で確かめられる）。戻すときは「無料版にする」
- **本番（Vercel）**：`/dev` は本番では開けないので、設定画面のプランの切りかえ（#54 の画面の分）ができるまでは、Supabase の Table Editor で `settings` の自分の行の `plan` を `paid` にする
  - 自分の行が無いときは、設定画面で時給を一度保存すると行ができる（`plan` は `free` で入る）
  - 自分の行は `user_id` で見分ける（Authentication の Users で自分の User UID を確かめる）
- 切りかえたら、ホームを開き直すとアドバイスが変わる

## AI の金額の予想（#57。src/lib/ai/estimate.ts・estimateEvents.ts）

予定のタイトルから、AI（Gemini）が種類と予想金額を予想します。使うところは2つです。

1. **予定の追加画面の「AIで種類と金額を予想」ボタン**（`src/components/event/AiEstimateButton.tsx`）：押したときだけ AI を呼ぶ
2. **Google 同期で新しく入る予定**：1回の同期で、新しい予定のタイトルをまとめて AI に聞く（すでにある予定の種類・金額は変えない）

どちらも、**AI に聞く前に「覚えた金額」を探します**（下の「覚えた金額」）。覚えていれば AI を呼ばずに使います。

```ts
import { estimateEventWithAi } from "@/lib/ai/estimate";

const r = await estimateEventWithAi("ゼミの打ち上げ"); // Error は投げない
// r = { kind: "drink", estimatedAmount: 4000, source: "ai" }
setKind(r.kind);
setAmountText(String(r.estimatedAmount));
```

- `"use client"` のコンポーネントから呼ぶ（中で `/api/ai/estimate` を呼ぶ。AI の鍵はサーバー側だけで使う）
- **Error は投げない**。AI が使えないときは、タイトルの言葉（`estimateEvent`）の予想を返す（`source: "keyword"`）
- **AI を使うのは有料版（plan が `"paid"`）とお試しの人だけ**。無料版は AI を呼ばずに、覚えた金額（本人の記録だけ）かキーワードの予想（回数も数えない）
- **回数**：1人1日、有料版は20回・お試しの人は5回まで（日本時間の日付で数える。失敗した回も数える。アドバイスの回数とは別）。使い切ったらキーワードの予想
  - 数えるのは `ai_usage` テーブル（`supabase/migrations/0012_ai_usage.sql`）。`kind` が `"estimate"` の行
  - Google 同期の1回（最大20件をまとめて聞く）も1回と数える
- **8秒**で答えなければ打ち切って、キーワードの予想
- **AI の答えを使わないとき**（キーワードの予想に戻す）：種類が決まった7つ（drink / meal / fun / trip / shop / work / other）以外、金額が0円未満・100,000円より大きい・整数でない、番号（index）が無い・重なる、答えが抜けている（その1件だけキーワードの予想に戻す）。バイト（work）の金額は0円にそろえる。中身は `src/lib/ai/estimateResult.ts`（テスト付き）
- **Google 同期では**
  - 覚えた金額があるタイトルは、それを使う。覚えていないタイトルだけを AI に聞く
  - 同じタイトルは1回だけ聞く。1回の同期で聞くのは最大20件（今月と来月を合わせて、覚えていない分だけで数える）。それより多い分はキーワードの予想
  - タイトルに登録したバイト先の名前がある予定（#58。「カフェ」など）は、覚えた金額も AI も使わずにバイト（work・0円）にして、そのバイト先を付ける
  - AI がバイト（work）と予想した予定には、バイト先を付ける（タイトルに名前があればそれ、無ければ最初に登録したバイト先）
- AI に何を聞くか（プロンプト）は計算担当の `src/lib/ai/prompts.ts`（`buildEstimatePrompt`・`ESTIMATE_SCHEMA`・`ESTIMATE_PROMPT_VERSION`）。仮の `estimatePrompt.ts` は消した（#57）

戻り値 `EventEstimateResult`：

| 項目 | 意味 |
|---|---|
| `kind` | 予定の種類（drink / meal / fun / trip / shop / work / other） |
| `estimatedAmount` | 予想金額（円の整数） |
| `source` | `"memory"`＝覚えた金額（AI は呼んでいない。画面では「前に使った金額です」）、`"ai"`＝AI で予想した、`"keyword"`＝タイトルの言葉で決めた（無料版・鍵が無い・失敗・時間切れ・回数の上限・答えがおかしい） |

### 覚えた金額（estimate_memory。src/lib/ai/estimateMemory.ts・src/lib/supabase/estimateMemory.ts）
AI を呼ぶ回数を減らして費用を抑え、金額をすぐ出すために、その人ごとに「予定のタイトル → 種類・金額」を覚えます。

- **覚えるのは本人の分だけ**（`estimate_memory` テーブル。RLS で本人の行だけ読み書きできる。ほかの人とは共有しない）。元のタイトルは保存せず、そろえた形（`title_key`）だけを入れる
- **タイトルのそろえ方**（`titleKey`）：前後の空白を取り、全角・半角（NFKC）と大文字・小文字をそろえる。そろえたあとで**完全に同じときだけ**使う（「ゼミの打ち上げ」と「ゼミ打ち上げ」は別。途中の空白もそのまま）
- **覚えるとき**
  - 本人が予定を保存・変更したとき（`/api/calendar/events` の追加、`/api/calendar/events/[id]` の変更）：その種類と金額を `source: "user"` で覚え直す。**AI の予想より優先される**。キーワードの金額をそのまま保存したときも、本人が決めた金額として覚える
  - AI が予想したとき：AI の答えを使えたものを `source: "ai"` で覚える（覚えていないタイトルだけを聞いているので、本人の記録を上書きしない）。そのときの AI への指示の版（`ESTIMATE_PROMPT_VERSION` を文字にしたもの）を `prompt_version` に入れる。本人の記録は `null`
  - 覚えないもの：Google 同期で入った・変わった予定、お試しの見本データ、空・200文字を超えるタイトル
  - 覚えられなくても、予定の保存や予想は失敗にしない（ログ `[estimate-memory]` だけ）
- **使うとき**
  - 本人の記録（`user`）は期限なし
  - AI の記録（`ai`）は**有料版だけ**、**90日以内**で、**`prompt_version` が今の指示の版と同じもの**だけ使う（古い・版が違う・`null` ならもう一度 AI に聞き、新しい版で覚え直す）。無料版は本人の記録だけ使う
  - 本人の記録は版を見ない
  - 覚えた金額を使ったときは、AI を呼ばず、回数も数えない
  - 記録を読めなかったときは、覚えていないものとして進める
- 予定を消しても、覚えた金額は残る（次に同じタイトルの予定を入れるときに使う）
- 版をつなぐ前に覚えた AI の記録（`prompt_version` が `null`）は消さずに残しているが、使わない。同じタイトルで次に AI に聞いたとき、今の版で上書きされる

### 確かめ方
- http://localhost:3000/dev/data-check の「AI の金額の予想」にタイトルを入れて「AIで予想」を押す。「今日の回数と覚えた金額を読む」で `ai_usage` の今日の回数と、覚えた金額の一覧が分かる
- 覚えた金額を使ったときは `source: memory` になり、回数は増えない
- 有料版で試すときは、同じページの「プラン（無料版・有料版）」で「有料版にする」を押す
- 失敗の理由はターミナルの `[ai-estimate]` のログに出る

### 0012（ai_usage）・0013（estimate_memory）・0014（categories の決まり）の記録の合わせ方（あとでやること）
0012・0013・0014 は、データベースの入口（プーラー）につながらなかったので、**Supabase のダッシュボードの SQL Editor で直接動かして入れました**（テーブル・RLS・決まりはできている）。
そのため、Supabase の「入れた migration の記録」には 0012・0013・0014 がまだ載っていません。入口につながるようになったら、次の手順で「入れ済み」として記録します。

```
npx supabase migration list --remote                                    # 0012〜0014 が Local にだけあり、Remote が空なのを確かめる
npx supabase migration repair 0012 0013 0014 --status applied --remote  # 「入れ済み」として記録する（SQL は動かさない。テーブルは作り直さない）
npx supabase migration list --remote                                    # 0012〜0014 が Local・Remote の両方に並んだのを確かめる
```

- **記録する前に `db push` をしない**：0012 をもう一度動かそうとして「relation "ai_usage" already exists」で止まる（0015 以降も入らない）
- 次に migration を足す人は、先にこの記録をしてから `db push` する
- 型ファイル（`src/types/database.ts`）は、入口を通らない管理用の API（`npx supabase gen types typescript --remote`）で作り直し済み

## スクショから予定を読み込む（#61。src/lib/ai/screenshot.ts）

シフト表・予定の一覧・カレンダーアプリの**月の表示**などのスクショ（画像）から、AI（Gemini）が予定（タイトル・日付・時刻）を読み取ります。**読み取るだけで保存はしません**。候補を画面で確かめて直してから、今の `addEvent` で1件ずつ保存します。

```ts
import { getScreenshotStatus, readScheduleScreenshot } from "@/lib/ai/screenshot";

const status = await getScreenshotStatus();
// { allowed: true, remaining: 1, limit: 1, period: "month", reason: null, message: null }
if (!status.allowed) setMessage(status.message); // 「有料版の機能です」「1か月に1回までです」など

const { candidates, skipped } = await readScheduleScreenshot(file); // 使えない・失敗・時間切れは Error
// candidates = [{ title: "カフェ", startsAt: "2026-12-10T10:00:00+09:00", endsAt: "...", allDay: false, kind: "work", estimatedAmount: 0, jobId: 1, source: "job" }]
//   時刻なし（月の表示など）：{ title: "ゼミ合宿", startsAt: "2026-12-14T00:00:00+09:00", endsAt: "2026-12-17T00:00:00+09:00", allDay: true, ... }
// skipped = { invalid: 0 }  → 「〇件は日付などが読み取れなかったので外しました」
```

- `"use client"` のコンポーネントから呼ぶ（中で `/api/ai/screenshot` を呼ぶ。AI の鍵はサーバー側だけで使う）
- **使える人と回数**（`ai_usage` の `kind` が `"screenshot"` の行で数える。テーブルは 0012 のまま）
  - 有料版：1か月（日本時間）に1回
  - お試しの人：全部で1回
  - 無料版：使えない（API が 403。画面では入口を出し、押すと「有料版の機能です」）
  - **読み取れたら、予定が0件でも1回と数える**。AI の失敗・時間切れ・鍵が無いときは数えない（`estimate` は失敗した回も数えるので、決まりが違う）
  - 数える前に同時に2回送られると、2回とも通ることがある（1回の小さな上限なので許している）
- **画像**：PNG・JPEG、1枚、4MB まで（中身の先頭のバイトで確かめる）。**保存せず、ログにも中身を出さない**（ログはトークン数の `[gemini-usage] feature=screenshot` と件数の `[ai-screenshot]` だけ）
- **送る前に小さくする**（`shrinkScreenshot`）：長い辺を 2000px 以下、JPEG（画質 0.85）に描き直す。本番（Vercel）に送れる大きさ（約4.5MB）を超えないようにするため。iPhone の写真（HEIC）なども、ブラウザで表示できれば JPEG にして送れる。トークン数は画像の大きさでは変わらなかった（架空のシフト表で、元の PNG も小さくした JPEG も画像 1,078 トークン）
- **時間切れ**：AI の読み取りは **20秒**。そのあとの種類と金額の予想は、今までどおり8秒
- **読み取った行のチェック**（`src/lib/ai/screenshotResult.ts`。テスト付き）
  - **開始の時刻が読めない行は外さず、時刻なし（`allDay: true`）の候補にする**（月の表示は時刻が出ないことが多いため）。その日の 0:00 〜 次の日の 0:00 で、アプリの終日の予定と同じ形（Google 同期の終日の予定・`isAllDay`・Google への書き込みと同じ）。終了の時刻だけ読めても使わない
  - 何日も続く時刻なしの予定（月の表示の横長の帯）は、AI が最後の日（`endDate`）を返し、**1件**の終日の予定にする（最初の日の 0:00 〜 最後の日の次の日の 0:00。月をまたいでもよい）。`endDate` は時刻なしの予定だけで使う
  - タイトルが空・100文字を超える、日付が暦に無い・今日から1年より離れている、時刻の形が違う、`endDate` が暦に無い・最初の日より前・31日より先、同じ予定（タイトル・開始）が2回、50件を超えた分は外して `skipped.invalid` に数える（`skipped.noTime` は無くした）
  - 終了が読めなければ `endsAt` は null。終了が開始と同じか前なら次の日に終わる（22:00〜5:00 など）。"24:00" は次の日の 0:00
  - 年が書かれていない表は、今日にいちばん近い日付になる年にする（指示に今日の日付を入れている）
- **種類と金額**（Google 同期の新しい予定と同じ順）：タイトルに登録したバイト先の名前があれば work・0円・そのバイト先（`source: "job"`）→ 覚えた金額 → AI の予想 → キーワード（`estimateEventsWithAi`。AI の予想は `estimate` の回数で数える）。work の予定にはバイト先を付ける
- AI に何を聞くか（プロンプト）は計算担当の `src/lib/ai/prompts.ts`（`buildScreenshotPrompt`・`SCREENSHOT_SCHEMA`・`SCREENSHOT_SYSTEM`・`SCREENSHOT_PROMPT_VERSION`。版は 2）。仮の `screenshotPrompt.ts` は消した（#61）
  - 月の表示の決まり：見出しの年と月とマスの日にちで日付を決める、前後の月の薄いマスはその月の日付、同じ週の行・同じ列の日にちで決める、途中で切れた名前は見えているところまで、祝日・行事の名前・六曜・「+2」・色の点だけのものは入れない
  - 架空の月の表示（2026年12月、予定15件・帯2本・祝日・六曜・「+2」・点あり。923×2000 の JPEG）で3回試して、15件を3回とも正しい日付で読めた。入力 1,791 トークン（画像 1,078）、出力 約600〜830 トークン、1回 約0.3〜0.4円。マスの端で切れた名前は、毎回少し違う読み方になった（画面で直す）
- 画面（`/events/import`、入口はカレンダー画面の右上の「📷 スクショから読み込む」）はデータ担当が最小限で作った。画面担当があとで自由に作り直してよい
  - 候補 → 入力欄の行・行 → `addEvent` の形は `src/components/import/importRows.ts`（テスト付き）
  - 時刻なしの行は「時刻なし（終日の予定として保存）」と出し、最後の日を直せる。時刻を入れれば時刻つきの予定になる
  - **バイトの行で時刻が無いときは「時刻を入れてください」で保存できない**（終日の予定は給料の見込みから外れるため）
  - 画面の案内：「月の表示でも読めます。時刻も入れたいときは、予定の一覧（リスト）表示のスクショがおすすめ」「『+2』のように隠れている予定は読めません」

`ScreenshotCandidate`（`candidates` の1件）：

| 項目 | 意味 |
|---|---|
| `title` | タイトル |
| `startsAt` / `endsAt` | 日本時間の ISO 形式。`endsAt` は読めなければ null。時刻なしは 0:00 〜 最後の日の次の日の 0:00 |
| `allDay` | 時刻が読めなかった予定（終日の予定として保存する） |
| `kind` / `estimatedAmount` | 種類と予想金額 |
| `jobId` | バイト先（種類がバイトのときだけ） |
| `source` | `"job"`＝バイト先の名前、`"memory"`・`"ai"`・`"keyword"`＝予想の決め方 |

### 確かめ方
- http://localhost:3000/dev/data-check の「スクショからの予定の読み取り」で画像を選んで「読み取る（保存しない）」を押す。候補（時刻なしは「時刻なし（終日〜…）」）と時刻なし・外した数、使える回数が出る
- 「小さくしないで送る」にチェックすると、元の画像のまま送る（トークン数を比べる用）
- ターミナルの `[gemini-usage] feature=screenshot` にトークン数、`[ai-screenshot]` に件数と失敗の理由が出る

## お試しモード（#60。src/lib/supabase/trial.ts）

ログインせずに、見本データでアプリを使ってみるためのモードです（Supabase の匿名ログイン）。

```ts
import { startTrial, getTrialStatus, endTrial } from "@/lib/supabase";
```

| 関数 | 意味 |
|---|---|
| `startTrial()` | 匿名ログインし、見本データを入れる（`/api/trial/start`）。成功したらホームへ移動してよい。失敗したら日本語の Error（混んでいて断られたときは「少し待ってからもう一度」） |
| `getTrialStatus()` | お試し中（匿名ログイン）なら `true` |
| `endTrial()` | お試しをやめる（ログアウト）。このあと呼んだ側でログイン画面へ移動する。お試しのデータは残り、発表後にまとめて消す |

- 画面：ログイン画面の「お試しで使ってみる（ログインなし）」ボタン、ホームの上の「お試し中」の印と「やめる」（`TrialBadge`）
- **見本データ**（`src/lib/supabase/trialSeed.ts` の `buildTrialSeed(今日)`。テスト付き）：収入・固定費・カテゴリ（初期の5つ）・目標・こだわり・バイト先（カフェ・塾）・予定・支出
  - 日付は、お試しを始めた日（日本時間）に合わせる。予定・支出はどれも今月の中。今日〜（日曜と月末の早いほう）に予定があるので、日別グラフに予定分が乗る
  - 今月の中に今日より前の日があれば、過ぎた予定を2つ入れる（「ランチ会」は支出と結びついて予想と実際に出る。「カラオケ」は記録し忘れに出る）
  - `/api/trial/start` がサーバーでテーブルごとにまとめて入れる。**匿名の人だけ**（ふつうのアカウントは 403）。もう入っていれば何もしない
  - 中身は確認ページの「お試しの見本データの中身を見る」で見られる（DB には入れない）
- **お試しの人は有料版（paid）**。AI アドバイスも見られる
  - AI での作り直しは1人1日3回まで（ふつうは10回）
  - お試しの人どうしで、今日・同じデータのアドバイスを使い回す（`trial_advice` テーブル）。見本データは全員同じ形なので、さわっていなければ AI を呼ぶのは最初の1人だけ
- **お試しの人では Google を動かさない**（エラーにせず静かに飛ばす）
  - `autoSyncCalendar()` は `{ synced: false, reason: "trial" }`（カレンダー画面は「お試し中（Googleカレンダーとはつながっていません）」と出る）
  - `syncGoogleCalendar()` は `{ added: 0, updated: 0, deleted: 0 }`
  - `addEvent()` は Google に入れず、`google.reason` が `"not-requested"`（予定の追加画面に知らせは出ない）

### 発表の前に
- Supabase の Authentication → Sign In / Providers で、匿名ログイン（Allow anonymous sign-ins）がオンになっていること
- 匿名ログインの回数の上限（Authentication → Rate Limits）は、**今は360回/時**（同じ IP アドレスごと。会場の Wi-Fi はみんな同じ IP になる）。足りないときはここで上げる
- Gemini の上限はプロジェクト全体（1分・1日の回数）。AI Studio の Rate limits で、今の数字を確かめておく。上限を超えても、決まった文になるだけで画面は壊れない

### 発表のあとに（お試しのデータをまとめて消す）
発表のあとに、上から順にそのまま使えます。SQL は Supabase のダッシュボードの **SQL Editor** で動かします（入口（プーラー）を通らないので、つながらないときでも使える）。

**0. 新しいお試しの人が増えないようにする**

Authentication → Sign In / Providers で、**匿名ログイン（Allow anonymous sign-ins）をオフにする**。

**1. 数える（消す前）**

次の SQL を動かし、結果を**メモしておく**（スクショでもよい）。いちばん下の「Google でログインした人」の数は、消したあとに同じかを比べる。

```sql
with trial as (select id from auth.users where is_anonymous is true)
select 'お試しの人' as 表, count(*) as 件数 from trial
union all select 'settings',        count(*) from settings        where user_id in (select id from trial)
union all select 'incomes',         count(*) from incomes         where user_id in (select id from trial)
union all select 'fixed_costs',     count(*) from fixed_costs     where user_id in (select id from trial)
union all select 'categories',      count(*) from categories      where user_id in (select id from trial)
union all select 'events',          count(*) from events          where user_id in (select id from trial)
union all select 'expenses',        count(*) from expenses        where user_id in (select id from trial)
union all select 'goals',           count(*) from goals           where user_id in (select id from trial)
union all select 'google_tokens',   count(*) from google_tokens   where user_id in (select id from trial)
union all select 'ai_advice',       count(*) from ai_advice       where user_id in (select id from trial)
union all select 'commitments',     count(*) from commitments     where user_id in (select id from trial)
union all select 'jobs',            count(*) from jobs            where user_id in (select id from trial)
union all select 'ai_usage',        count(*) from ai_usage        where user_id in (select id from trial)
union all select 'estimate_memory', count(*) from estimate_memory where user_id in (select id from trial)
union all select 'trial_advice',    count(*) from trial_advice
union all select '（消さない）Google でログインした人', count(*) from auth.users where is_anonymous is not true;
```

- 「お試しの人」が0件なら、消すものは無い（ここで終わり）
- お試しの人は匿名ログイン（`is_anonymous is true`）なので、Google でログインした人とは分けて数えられる

**2. 消す**

```sql
delete from auth.users where is_anonymous is true;
delete from trial_advice;
```

- お試しの人を消すと、その人の settings・incomes・fixed_costs・categories・events・expenses・goals・google_tokens・ai_advice・commitments・jobs・ai_usage・estimate_memory は `on delete cascade` でいっしょに消える（どの表も `user_id` が `auth.users` を指していて、`on delete cascade` が付いている。0001〜0013 で確かめた）
- `trial_advice` はお試しの人どうしで使い回すアドバイスで、人と結びついていないので、別に消す
- 消したものは戻せない。1の数をメモしてから動かす

**3. 確かめる（消したあと）**

1と同じ SQL をもう一度動かす。

- 「お試しの人」から `trial_advice` までが、**全部0件**になっていること
- 「（消さない）Google でログインした人」が、**1でメモした数と同じ**であること（減っていたら、すぐに3人で相談する）

**4. あと片付け**

- 発表のあとにお試しを続けないなら、匿名ログインはオフのままにする。ログイン画面の「お試しで使ってみる」を押すと、「お試しを始められませんでした。もう一度お試しください」と出る（ボタンは残る）
- 続けるなら、匿名ログインをオンに戻す

## 動作確認ページ

`npm run dev` のあと、ログインして http://localhost:3000/dev/data-check を開き、「すべて試す」を押すと各関数を順に試せます（本番では開けません）。
