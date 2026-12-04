import LogoutButton from "@/components/LogoutButton";
import { CardTitle } from "./SettingsIcons";

// アカウント（ログアウト）
export default function AccountCard() {
  return (
    <section className="flex items-center justify-between rounded-3xl bg-white p-4 shadow-sm">
      <CardTitle icon="account">アカウント</CardTitle>
      <LogoutButton />
    </section>
  );
}
