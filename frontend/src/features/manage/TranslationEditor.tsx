import { useState, type ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "../../api/client";
import { Button, ErrorBox, Field, Input, Segmented, Textarea } from "../../components/ui";
import { languages, tr } from "../../i18n";
import { runtimeConfig } from "../../lib/runtimeConfig";

type Entity = "RESTAURANT" | "CATEGORY" | "MENU_ITEM";
type Row = {
  entityType: Entity;
  entityId: string;
  field: "name" | "description";
  sourceLanguage: string;
  sourceText: string;
  lang: string | null;
  value: string | null;
  origin: "AUTO" | "MANUAL" | null;
  status: "PENDING" | "FAILED" | "OK" | null;
  review: boolean;
};
type Editor = { automatic: boolean; fields: Row[] };
type Props = {
  rid: string;
  entityType: Entity;
  entityId?: string;
  formId?: string;
  children: ReactNode;
  onSaved?: () => void;
};

function status(row?: Row) {
  if (row?.review) return tr("Source changed, please review");
  if (row?.origin === "MANUAL") return tr("Edited by you");
  if (row?.status === "FAILED") return tr("Translation failed");
  if (row?.status === "PENDING") return tr("Translation pending");
  return row?.value ? tr("Auto-translated") : tr("No translation");
}

// The original source form owns its draft. Other languages submit only fields typed by the editor.
export function TranslationEditor({ rid, entityId, entityType, formId, children, onSaved }: Props) {
  const [selected, select] = useState<string>();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const path = `/api/restaurants/${rid}/translations`;
  const query = useQuery({
    queryKey: ["translations", rid],
    queryFn: () => api<Editor>(path),
    enabled: !!entityId,
    refetchInterval: selected ? 4000 : false,
    staleTime: 0,
  });
  const rows = query.data?.fields.filter(r => r.entityType === entityType && r.entityId === entityId) ?? [];
  const source = rows[0]?.sourceLanguage ?? runtimeConfig().defaultLanguage;
  const lang = selected ?? source;
  const fields = [...new Set(rows.map(r => r.field))].sort().reverse();
  const save = useMutation({
    mutationFn: async (reset?: string) => {
      for (const field of fields) {
        const value = drafts[lang + field];
        if (reset ? field !== reset : value === undefined) continue;
        await api<void>(path, { method: "PUT", json: { entityId, entityType, field, lang, value, reset: !!reset } });
        setDrafts(old => {
          const next = { ...old };
          delete next[lang + field];
          return next;
        });
      }
      await query.refetch();
      if (!reset) onSaved?.();
    },
  });
  if (!entityId) return children;
  const padding = formId ? "px-4 sm:px-6" : "";
  return <>
    <div className={`mb-4 overflow-x-auto ${padding}`}>
      <Segmented label={tr("Language")}>
        {[source, ...languages().filter(code => code !== source)].map(code =>
          <button key={code} type="button" aria-pressed={lang === code} disabled={save.isPending}
            onClick={() => { select(code === source ? undefined : code); save.reset(); if (code !== source) void query.refetch(); }}>
            {code.toUpperCase()}
          </button>)}
      </Segmented>
    </div>
    {lang === source ? children : (
      <form id={formId} className={`space-y-4 pb-6 ${padding}`} onSubmit={e => {
        e.preventDefault();
        if (!save.isPending && fields.some(field => drafts[lang + field] !== undefined)) save.mutate(undefined);
      }}>
        {fields.map(field => {
          const row = rows.find(r => r.lang === lang && r.field === field);
          const placeholder = rows.find(r => r.field === field)!.sourceText;
          const key = lang + field;
          const props = {
            placeholder, maxLength: 2000, disabled: save.isPending, required: drafts[key] !== undefined,
            value: drafts[key] ?? row?.value ?? "",
            onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
              setDrafts(old => ({ ...old, [key]: e.target.value }));
              save.reset();
            },
          };
          return <div key={field}>
            <Field label={field === "description" ? tr("Description") : entityType === "CATEGORY" ? tr("Category name") : tr("Name")}>
              {field === "description" && entityType === "MENU_ITEM" ? <Textarea rows={3} {...props} /> : <Input {...props} />}
            </Field>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
              <span>{status(row)}</span>
              {query.data?.automatic && placeholder && (!row || row.origin === "MANUAL" || row.status === "FAILED") ? (
                <button className="link-quiet" type="button" disabled={save.isPending} onClick={() => save.mutate(field)}>
                  {row?.origin === "MANUAL" ? tr("Reset to auto") : row?.status === "FAILED" ? tr("Retry") : tr("Translate automatically")}
                </button>
              ) : null}
            </div>
          </div>;
        })}
        {(query.error || save.error) && <ErrorBox>{errorMessage(query.error ?? save.error)}</ErrorBox>}
        {!formId && <Button type="submit" loading={save.isPending}>{tr("Save details")}</Button>}
        {save.isSuccess && !save.variables && <span role="status" className="text-sm">{tr("Saved.")}</span>}
      </form>
    )}
  </>;
}
