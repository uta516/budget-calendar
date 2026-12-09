<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
# プロジェクトのルール
- 技術：Next.js（App Router）、TypeScript、Tailwind、Supabase、FullCalendar、Vitest
- 金額はすべて「円の整数」で扱う
- データの型は src/types/database.ts を使う（手で書き換えない）
- 担当外のファイルは変更しない
  - 画面：src/app の各ページ、src/components
  - データ・連携：src/lib/supabase（src/lib/supabase の中のテストを含む）、src/lib/summary.ts、src/lib/summary.test.ts、src/lib/ai（prompts.ts を除く。Gemini を呼ぶ仕組み）、src/lib/ai の中のテスト（prompts.ts のテストを除く）、src/app/api/ai、src/app/api/calendar、src/app/api/trial、src/app/login、src/app/auth、src/app/dev、src/proxy.ts、supabase/、docs/data-functions.md
  - 計算：src/lib/budget.ts、テスト、src/lib/ai/prompts.ts（AI に何を聞くか）
- 計算処理は src/lib/budget.ts に書き、必ずテストを付ける
- APIキーなどの秘密はコードに書かず、環境変数を使う

## プルリクエスト
- main に直接 push しない。必ずブランチを作り、PRを出す
- ブランチ名は feature/〇〇（機能）、fix/〇〇（修正）、chore/〇〇（設定など）
- PRの本文は .github/pull_request_template.md の形に従って、全項目を埋める
- PRは1つの機能（ユーザーストーリー1〜3個）ごとに小さく出す
- PRのユーザーストーリー番号は docs/user-stories.md を見て No.〇 の形で書く。作業が終わったら状態を更新する
- 他の1人以上が確認してから main に入れる

## 計算の関数（src/lib/budget.ts）
ホームの今日の目安・日ごとの目安は、予定分を取り分ける allocateDailyBudget で出す（todayGuide はホームでは使っていない）。

| 関数 | 意味 | 決まり |
|---|---|---|
| freeMoney(収入合計, 固定費合計, 貯金) | 今月自由に使えるお金 | 収入 − 固定費 − 貯金。マイナスなら0 |
| monthLeft(自由に使えるお金, 今月使った額) | 今月あと使えるお金 | 引き算。マイナスもそのまま返す |
| weekBudget(自由に使えるお金, 今日の日付) | 今週の予算 | 自由に使えるお金 ÷ その月の日数 × 月曜〜日曜のうち今日の月に含まれる日数。計算の最後に10円単位で切り捨て |
| weekLeft(今週の予算, 今週使った額) | 今週あと使えるお金 | 引き算。マイナスもそのまま返す |
| todayGuide(今週あと, 今日の日付) | 今日の目安（予定を考えない版。ホームでは使っていない） | 今週あと ÷ 日曜までの残り日数（今日を含む）。10円単位で切り捨て。マイナスなら0 |
| categoryLeft(カテゴリの予算, そのカテゴリで使った額) | カテゴリ別の残り | 引き算。マイナスもそのまま返す |
| allocateDailyBudget(対象日, 今週あと, 予定) | 日ごとの目安（予定分込み） | 予定分を取り分けた残り（マイナスなら0）を対象日で均等に割り、10円単位で切り捨てて普段分にする。予定のある日は予定分を足す。足りない額も返す |
| estimateEvent(タイトル) | 予定の種類と予想金額 | タイトルの言葉で種類を決め、種類ごとの仮の金額を返す。複数の種類に当てはまるか、どれにも当てはまらなければ other・0円 |
| estimateShiftPay(開始日時, 終了日時, 時給, 深夜倍率?) | 1勤務区間の給料の見込み | 日本時間22:00以上〜翌05:00未満を深夜とし、通常・深夜の勤務分数から計算。倍率の省略時は1.25 |
| estimateMonthlyShiftIncome(月, 予定, バイト先, 深夜倍率?) | 予定別・バイト先別・月全体の給料の見込み | workの予定とjob_idで対応するバイト先の現在の時給を使い、対象月と重なる時間だけ計上。計算できない予定は加算せずexcludedにIDと理由を返す |

- ホーム（summary.ts）が allocateDailyBudget に渡すもの：対象日は今日〜（日曜と月末の早いほう）。予定は対象日に始まるもののうち、work・予想0円・記録済み（event_id で支出が結びついている）を外したもの。何日もまたぐ予定は始まる日の分。翌月の日の目安は0。渡す今週あと（weekLeft）は、記録していない過ぎた予定の予想金額を今週使った額に入れてから出す（#94）
- Google 同期は、新しく保存する予定にだけ estimateEvent で種類と予想金額を入れる。すでにある予定の種類・金額は変えない
  - そのとき estimateEvent が other か work で、タイトルに登録したバイト先の名前があれば、work・0円にしてそのバイト先を付ける（1文字の名前はタイトル全体がその名前のときだけ。言葉で決まった種類は変えない。src/app/api/calendar/_lib/newEventRow.ts）

- 週は月曜はじまり
- 月をまたぐ週は、今日がある月の数字で計算する。週予算の日数は「今日以降」ではなく週全体と今月が重なる日数（今日より前の今月の日も含む）。月をまたがなければ7日分
- 金額は円の整数で扱う

### 給料の見込みと収入（#58）
- 給料は給料日ではなく勤務した月に計上し、対象月の過去・未来のシフトを含めた見込みとする。通常分と深夜分を途中で丸めず、対象月内の予定1件の合計を最後に1円単位で切り捨てる。バイト先別・月合計は、その予定別金額を合計する
- 休憩の自動控除、休日手当、時間外割増、税金などは扱わず、過去の時給履歴も使わない。終日相当（日本時間00:00〜別の日の00:00で24時間以上）の除外は簡易判定であり、勤務と完全に区別するものではない
- 収入見込みは「手入力収入 ＋ シフト給与見込み」。給与見込みをincomesへ自動保存せず、集計時に加える。手入力にはシフト計算と重複するバイト代を入れない。既存の手入力収入を名前で自動削除・除外しない
- 計算関数は深夜倍率を引数で受け取れるが、現在のアプリはsrc/lib/supabase/shifts.tsのSHIFT_NIGHT_RATE（1.25）を渡す。時給はjobs.hourly_wageを使い、settingsのhourly_wage・night_rate・holiday_bonusは給与見込みには使わない。旧設定の関数・列・画面は残っているため、削除済みとは扱わない
- バイト先の対応付け、DB取得、summary.tsへの接続はデータ担当。前月開始・今月終了の勤務も取得する（開始 < 翌月初、終了 > 今月初）。終了日時なしは今月開始分を別に取得してexcludedで案内する。DB日時のマイクロ秒は、データ側でミリ秒までに正規化して計算へ渡す
- 給与計算関数とそのテストは計算担当。手入力の二重計上を防ぐ注意書きや、excluded・errorの表示は画面担当。個別の不備はexcludedへ返し、getShiftIncomeは計算全体のエラーを合計0円・error付きで返す。DBの読み込み失敗はErrorを投げる

## データの関数（src/lib/supabase/）
使い方と呼び出し例は docs/data-functions.md を見る。`import { ... } from "@/lib/supabase"` で、"use client" のコンポーネントから呼ぶ。
- 収入：getIncomes、addIncome(name, amount)、updateIncome(id, name, amount)、deleteIncome(id)
- 固定費：getFixedCosts、addFixedCost(name, amount)、updateFixedCost(id, name, amount)、deleteFixedCost(id)
- カテゴリ：getCategories、addCategory(name, monthlyBudget)、updateCategory(id, name, monthlyBudget)、deleteCategory(id)、ensureDefaultCategories()（同じ人に同じ名前は1つだけ。同じ名前にすると「同じ名前のカテゴリがすでにあります」の Error。ensureDefaultCategories は同時に2回呼んでも2つずつにならない）
- 支出：getExpenses("2026-11")、addExpense({ amount, categoryId?, eventId?, spentOn? })、deleteExpense(id)（eventId があって categoryId が無いときは、予定の種類から KIND_TO_CATEGORY でカテゴリを決める。見つからなければ「その他」、それも無ければカテゴリなし。選んだカテゴリが優先。予定もカテゴリも無ければ「カテゴリを選んでください」の Error。決め方は categoryIdForEvent(kind, categories)。src/lib/supabase/eventCategory.ts）
- 目標：getGoal()（無ければ null）、saveGoal({ name, targetAmount, months, savedAmount })（1人1つ）
- 設定：getSettings()（無ければ初期値）、saveSettings({ hourlyWage, nightRate, holidayBonus })（旧設定画面用。給与見込みには使わない）
- プラン：getPlan()（"free" か "paid"。無ければ "free"）、savePlan(plan)（本当の支払いは無く、切りかえだけ）
- 大きな出費の金額：getBigExpenseThreshold()（無ければ 10000）、saveBigExpenseThreshold(amount)
- こだわり：getCommitments、addCommitment(name, monthlyAmount)、updateCommitment(id, name, monthlyAmount)、deleteCommitment(id)（予算からは引かず、AI に伝えるだけ）
- バイト先：getJobs（登録した順）、addJob(name, hourlyWage)、updateJob(id, name, hourlyWage)、deleteJob(id)、setEventJob(eventId, jobId | null)（バイト＝work の予定にだけ付けられる）。Google 同期は、Google から来たバイトの予定でバイト先が空のものに自動で付ける（タイトルにバイト先の名前があればそれ、無ければ最初に登録したバイト先。付いているもの・手入力の予定は変えない）
- 給料の見込み：getShiftIncome(month)（estimateMonthlyShiftIncome で計算。深夜の倍率は 1.25 で固定。外れた予定 excluded・バイト先があるか hasJobs・エラーの理由 error も返す。計算のエラーでは止めず0円）。収入は「手入力の収入 ＋ 給料の見込み」で、ホーム・予算のまとめの shiftIncome にも入っている
- お試しモード：startTrial()（匿名ログインして見本データを入れる。お試しの人は有料版）、getTrialStatus()（お試し中なら true）、endTrial()（ログアウト）。お試しの人では Google の同期・書き込みをエラーにせず飛ばす（autoSyncCalendar の reason が "trial"）。発表後にデータを消す手順は docs/data-functions.md の「お試しモード」
- 予定：getEvents("2026-11")、addEvent({ title, kind, startsAt, endsAt?, estimatedAmount, addToGoogle?, jobId? })（addToGoogle の省略時は true で Googleカレンダーにも追加。Google に追加できなくても Error は投げず、戻り値の google.added で分かる）、updateEvent(id, { title, kind, startsAt, endsAt?, estimatedAmount, jobId? })・deleteEvent(id)（Google とつながっている予定は Google も変更・削除する。Google が失敗したらアプリも変えずに Error）。追加・変更・削除とも Google を待つのは8秒まで（CALENDAR_WRITE_TIMEOUT_MS で変えられる。時間切れは、追加なら google.added が false、変更・削除なら Error）、syncGoogleCalendar("2026-11")（Googleカレンダーのその月の予定を同期し、{ added, updated, deleted } を返す）、autoSyncCalendar()（ホーム・カレンダーを開いたときに呼ぶ。前の自動同期から30分以上たっていれば今月と来月を同期する。Error は投げず、結果を戻り値で返す）
- 予想と実際：getMissedEvents(month?)（記録し忘れた予定。終わっていて結びついた支出が無いもの。work と予想0円は外す）、getEventActuals(month?)（予定ごとの予想・実際・差とまとめ）、getKindAverages()（種類ごとの実際の平均）、linkExpenseToEvent(expenseId, eventId | null)（記録済みの支出を予定に結びつける・外す。カテゴリが空の支出を結びつけるときは、予定の種類からカテゴリを入れる）。「実際」は expenses.event_id で結びついた支出の合計なので、支出を記録するときは addExpense に eventId を渡す
- まとめ（src/lib/summary.ts）：getHomeSummary(today?)（ホーム画面の数字。予定分込みの日ごとの目安と plannedTotal・normalLeft・shortage、収入の incomeTotal・manualIncomeTotal・shiftIncome も返す）、getBudgetSummary(month?)（予算画面の数字）。記録していない過ぎた予定（その月の1日〜昨日に始まり、work・予想0円・記録済みでないもの）は、予想金額を使った分（今月あと・今週使った・カテゴリの spent）に数え、estimatedSpent（件数・合計・一覧）で返す。今日の予定は日付が変わってから数える。記録済みの予定は予想を数えず実際の支出だけ（予定で使う見込みにも入れない）。画面の件数は getMissedEvents ではなく estimatedSpent.events を使う（#94）。`import { ... } from "@/lib/summary"`
- AI（src/lib/ai/advice.ts）：getAdvice()（先読みアドバイス1〜2文。Error は投げず、AIで作ったか決まった文かも返す）。AI を使うのは有料版（plan が "paid"）だけで、無料版は AI を呼ばずに決まった応援の言葉を返す（source が "cheer"、plan が "free"。言葉は src/lib/ai/cheer.ts で、画面担当が直してよい）。有料版で作り直すのは、その日のアドバイスがまだ無いときと、大きな出費（予定は今日〜2週間、支出は今月で、大きな出費の金額以上）・こだわり・AI への指示の版（prompts.ts の PROMPT_VERSION）のどれかが変わったときだけ（指紋は src/lib/ai/adviceKey.ts）。AI には toAdviceInput(ホームのまとめ, { bigExpenses, commitments }) を渡す。`import { getAdvice } from "@/lib/ai/advice"`。src/lib/ai/gemini.ts はサーバー専用なので画面から import しない
- AI の金額の予想（#57。src/lib/ai/estimate.ts）：estimateEventWithAi(title)（予定のタイトルから { kind, estimatedAmount, source }。Error は投げず、AI が使えなければタイトルの言葉の予想で source が "keyword"）。AI を使うのは有料版とお試しの人だけで、1日に有料版20回・お試し5回（ai_usage テーブルで数える）。Google 同期の新しい予定もまとめて AI で予想する（タイトルにバイト先の名前がある予定は AI に聞かずにバイト）。AI への指示は src/lib/ai/prompts.ts（buildEstimatePrompt・ESTIMATE_SCHEMA・ESTIMATE_PROMPT_VERSION）
  - 覚えた金額（estimate_memory。本人の分だけ）：AI に聞く前に、タイトル（前後の空白・全角半角・大文字小文字をそろえて完全に同じもの）で探し、あれば AI を呼ばず回数も数えない（source が "memory"）。本人が予定を保存・変更したときの種類・金額（期限なし。AI より優先）と、AI の予想（有料版だけ、90日以内、指示の版 prompt_version が今の ESTIMATE_PROMPT_VERSION と同じもの。違う・null は使わずもう一度 AI に聞く）を使う。無料版は本人の記録だけ。バイト先の名前で決まる予定はそちらが先（src/lib/ai/estimateMemory.ts）
  - 0012_ai_usage.sql・0013_estimate_memory.sql・0014_categories_unique.sql は SQL Editor で直接入れたので、入口につながったら `migration repair 0012 0013 0014 --status applied --remote` で記録してから db push する（docs/data-functions.md の「0012（ai_usage）・0013（estimate_memory）・0014（categories の決まり）の記録の合わせ方」）
- スクショから予定を読み込む（#61。src/lib/ai/screenshot.ts）：getScreenshotStatus()（使えるか・残りの回数・使えないときの文）、readScheduleScreenshot(file)（送る前に長い辺2000px・JPEG に小さくして /api/ai/screenshot に送り、保存の候補 candidates と外した数 skipped（invalid）を返す。月の表示も読め、時刻が読めない予定は外さず allDay の候補（その日 0:00〜次の日 0:00 の終日の予定。何日も続く帯は最後の日まで1件）にする。時刻なしのバイトの行は時刻を入れるまで保存できない。保存はしないので、画面で確かめて直してから addEvent で保存する）。有料版は1か月1回・お試しの人は1回・無料版は使えない（ai_usage の kind "screenshot"。読み取れたら0件でも数え、失敗・時間切れは数えない）。画像は PNG・JPEG・1枚・4MB まで、保存せずログにも出さない。AI は20秒で打ち切る。種類と金額はバイト先の名前 → 覚えた金額 → AI の予想 → キーワード。AI への指示は src/lib/ai/prompts.ts（buildScreenshotPrompt・SCREENSHOT_SCHEMA・SCREENSHOT_SYSTEM・SCREENSHOT_PROMPT_VERSION）。画面 /events/import はデータ担当が最小限で作った（画面担当が作り直してよい）
- 失敗したときは日本語のメッセージの Error を投げる
- これらができるまで、画面は src/lib/dummy.ts の仮データを使う

## 中間発表ToDo（Issue #11）
- PRを作ったら、このPRで終わった項目を Issue #11 でチェックする
- やり方：
  1. 書きかえる直前に gh issue view 11 --json body で最新の本文を取る
  2. 終わった項目の行だけ「- [ ]」を「- [x]」にし、行の最後に「（PR #番号）」を足す
  3. ほかの行は1文字も変えない
  4. gh issue edit 11 --body-file で保存する
- どの項目が終わったか分からないときは、チェックせずに PR の本文で聞く
- PRの本文の最後に「Issue #11 でチェックした項目」を書く
