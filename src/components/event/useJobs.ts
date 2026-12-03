"use client";

import { useEffect, useState } from "react";
import { getJobs, type Job } from "@/lib/supabase";

/**
 * バイト先の一覧を読む（読み込み中は jobs が null）。
 * 予定の画面は、ほかの画面に移っても隠れて残る（Cache Components の決まり）が、
 * 画面が見えるたびにこの effect が動くので、設定でバイト先を足して戻ったときも新しい一覧になる
 */
export function useJobs() {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;
    getJobs()
      .then((list) => {
        if (ignore) return;
        setJobs(list);
        setError(null);
      })
      .catch((e: Error) => {
        if (!ignore) setError(e.message);
      });
    return () => {
      ignore = true;
    };
  }, []);

  return { jobs, error };
}
