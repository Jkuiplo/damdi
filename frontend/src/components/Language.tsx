import { Check, ChevronDown, Moon, Sun } from "lucide-react";
import { useCallback, useState } from "react";
import { updateMe } from "../api/endpoints";
import { useAuth } from "../auth/AuthContext";
import { changeLanguage, language, languages, tr } from "../i18n";
import { setTheme } from "../lib/theme";
import { Overlay, OVERLAY_PAD } from "./Overlay";

const names: Record<string, string> = { ru: "Русский", kk: "Қазақша", en: "English" };

/** The language and theme dialog. row: a full-width line on the account page (phones), else a small header button. */
export function Language({ row = false }: { row?: boolean }) {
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
      className={row ? "flex min-h-13 w-full items-center justify-between gap-4 border-b border-line-soft text-left"
        : "inline-flex min-h-10 min-w-10 items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-medium uppercase hover:bg-line-soft"}
      onClick={() => { setFailed(false); setOpen(true); }}>
      {row
        ? <><span>{tr("Language and theme")}</span><span className="text-muted">{names[language()] ?? language()}</span></>
        : <>{language()}<ChevronDown className="size-3" aria-hidden /></>}
    </button>
    {open && <Overlay kind="modal" title={tr("Language and theme")} onClose={close} busy={busy}>
      <div className={`space-y-6 ${OVERLAY_PAD}`}>
        <div role="group" aria-label={tr("Language")} className="space-y-1">
          {languages().map(code => (
            <button type="button" key={code} lang={code} disabled={busy} aria-pressed={language() === code}
              onClick={() => select(code)}
              className="flex min-h-12 w-full items-center gap-3 border-b border-line-soft text-left aria-pressed:font-semibold">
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
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-surface-2 text-[15px] font-medium aria-pressed:bg-ink aria-pressed:text-on-dark">
                <Icon className="size-4" aria-hidden />{night ? tr("Dark") : tr("Light")}
              </button>;
            })}
          </div>
        </fieldset>
      </div>
    </Overlay>}
  </>;
}
