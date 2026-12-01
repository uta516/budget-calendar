import { describe, expect, it } from "vitest";
import { assertOwnEvent, assertOwnJob, type DataClient } from "./helpers";

/**
 * 1つのテーブルを読むだけの偽物の Supabase クライアント。
 * RLS と同じく、visibleIds（自分の行）だけが見える
 */
function fakeClient(
  table: string,
  visibleIds: number[],
  fail = false,
): { client: DataClient; asked: number[] } {
  const asked: number[] = [];
  const client = {
    from(name: string) {
      expect(name).toBe(table);
      return {
        select: () => ({
          eq: (_column: string, id: number) => ({
            maybeSingle: async () => {
              asked.push(id);
              if (fail) return { data: null, error: { message: "network" } };
              return { data: visibleIds.includes(id) ? { id } : null, error: null };
            },
          }),
        }),
      };
    },
  } as unknown as DataClient;
  return { client, asked };
}

describe("assertOwnEvent（支出を結びつける前に、自分の予定かを確かめる）", () => {
  it("自分の予定なら通る", async () => {
    const { client, asked } = fakeClient("events", [10, 11]);
    await expect(assertOwnEvent(10, client)).resolves.toBeUndefined();
    expect(asked).toEqual([10]);
  });

  it("他人の予定・存在しない予定（RLS で見えない）なら Error", async () => {
    const { client } = fakeClient("events", [10]);
    await expect(assertOwnEvent(999, client)).rejects.toThrow("結びつける予定が見つかりませんでした");
  });

  it("読み込みに失敗したら日本語の Error", async () => {
    const { client } = fakeClient("events", [10], true);
    await expect(assertOwnEvent(10, client)).rejects.toThrow("予定の読み込みに失敗しました");
  });
});

describe("assertOwnJob（予定にバイト先を付ける前に、自分のバイト先かを確かめる）", () => {
  it("自分のバイト先なら通る", async () => {
    const { client, asked } = fakeClient("jobs", [5]);
    await expect(assertOwnJob(5, client)).resolves.toBeUndefined();
    expect(asked).toEqual([5]);
  });

  it("他人のバイト先・存在しないバイト先（RLS で見えない）なら Error", async () => {
    const { client } = fakeClient("jobs", [5]);
    await expect(assertOwnJob(6, client)).rejects.toThrow("バイト先が見つかりませんでした");
  });

  it("読み込みに失敗したら日本語の Error", async () => {
    const { client } = fakeClient("jobs", [5], true);
    await expect(assertOwnJob(5, client)).rejects.toThrow("バイト先の読み込みに失敗しました");
  });
});
