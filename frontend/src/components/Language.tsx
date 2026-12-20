import { Check, ChevronDown, Globe2, Moon, Sun } from "lucide-react";
import { useCallback, useState } from "react";
import { updateMe } from "../api/endpoints";
import { useAuth } from "../auth/AuthContext";
import { changeLanguage, language, languages, tr } from "../i18n";
import { setTheme } from "../lib/theme";
import { Overlay, OVERLAY_PAD } from "./Overlay";

const names: Record<string, string> = { ru: "Русский", kk: "Қазақша", en: "English" };

export function Language() {
  const { user, updateUser } = useAuth();
  const [open, setOpen] = useState(false);
  const [dark, setDark] = useState(document.documentElement.dataset.theme === "dark");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  async function select(code: string) {
    if (code === language()) return close();
    setBusy(true);
    setFailed(false);
    try {
      if (user) updateUser(await updateMe({ language: code }));
      changeLanguage(code);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return <>
    <button type="button" aria-label={tr("Language")} aria-haspopup="dialog" aria-expanded={open}
      className="inline-flex min-h-10 min-w-10 items-center justify-center gap-1.5 rounded-full text-xs font-semibold uppercase hover:bg-line-soft sm:px-3"
      onClick={() => { setFailed(false); setOpen(true); }}>
      <Globe2 className="hidden size-4 sm:block" />{language()}<ChevronDown className="size-3" />
    </button>
    {open && <Overlay kind="modal" title={tr("Language and theme")} onClose={close} busy={busy}>
      <div className={`space-y-6 ${OVERLAY_PAD}`}>
        <div role="group" aria-label={tr("Language")} className="space-y-1">
          {languages().map(code => (
            <button type="button" key={code} lang={code} disabled={busy} aria-pressed={language() === code}
              onClick={() => select(code)}
              className="flex w-full items-center gap-3 rounded-[var(--radius-field)] px-4 py-3 font-medium hover:bg-line-soft aria-pressed:bg-action-tint">
              <span aria-hidden className="text-xs font-bold uppercase text-muted">{code}</span>
              {names[code] ?? code}
              {language() === code && <Check className="ml-auto size-5 text-action" />}
            </button>
          ))}
        </div>
        {failed && <p role="alert" className="text-sm text-danger">{tr("Request failed")}</p>}
        <fieldset>
          <legend className="eyebrow mb-3">{tr("Theme")}</legend>
          <div className="grid grid-cols-2 gap-3">
            {[false, true].map(night => {
              const Icon = night ? Moon : Sun;
              return <button type="button" key={String(night)} aria-pressed={dark === night}
                onClick={() => { setTheme(night); setDark(night); }}
                className="flex flex-col items-start gap-3 rounded-2xl border border-line bg-surface-2 p-4 text-sm font-semibold aria-pressed:border-action aria-pressed:bg-action-tint">
                <Icon className="size-5 text-action" />{night ? tr("Dark") : tr("Light")}
              </button>;
            })}
          </div>
        </fieldset>
      </div>
    </Overlay>}
  </>;
}
