import { useState } from "react";
import { updateMe } from "../api/endpoints";
import { useAuth } from "../auth/AuthContext";
import { changeLanguage, language, languages, tr } from "../i18n";

export function Language() {
  const { user, updateUser } = useAuth();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function select(code: string) {
    setBusy(true);
    try {
      if (user) updateUser(await updateMe({ language: code }));
      changeLanguage(code);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }
  return <div className="relative">
    <select className="cursor-pointer bg-transparent text-xs font-semibold uppercase text-muted"
      aria-label={tr("Language")} value={language()} disabled={busy} onChange={e => select(e.target.value)}>
      {languages().map(code => <option key={code} value={code}>{code.toUpperCase()}</option>)}
    </select>
    {failed && <span role="alert" className="absolute right-0 top-full bg-surface p-2 text-xs">{tr("Request failed")}</span>}
  </div>;
}
