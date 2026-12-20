import { TranslationEditor } from "./TranslationEditor";
import { tr } from "../../i18n";
import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, BookOpen, Pencil, Plus, Trash2 } from "lucide-react";
import {
  createCategory, createItem, deleteCategory, deleteItem, getMenu, updateCategory, updateItem,
  type ItemBody,
} from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { Menu, MenuItem, Nutrition } from "../../api/types";
import { Overlay, useOverlayClose } from "../../components/Overlay";
import { Button, Card, EmptyState, ErrorBox, Field, IconButton, Input, Select, Spinner, Switch, Textarea } from "../../components/ui";
import { money } from "../../lib/format";
import { Picture } from "../../components/Picture";
import { RatingBadge } from "../../components/Stars";
import { ImagePicker } from "./ImagePicker";
import { useToggleSoldOut } from "./useToggleSoldOut";

type Category = Menu["categories"][number];
type CloseRef = React.MutableRefObject<((force?: boolean) => void) | null>;

/** Who is being edited right now: at most one dialog is open. */
type Editing =
  | { kind: "category"; category?: Category }
  | { kind: "item"; item?: MenuItem; categoryId: string }
  | { kind: "delete-item"; item: MenuItem }
  | { kind: "delete-category"; category: Category };

/**
 * Menu editing for the owner and the admin: categories (add, rename, reorder, delete when
 * empty) and their items (add, edit, sold out, delete). Past orders are not affected by any of
 * it: an order keeps the name and price it was placed with.
 */
export function MenuEditor({ restaurantId }: { restaurantId: string }) {
  const queryClient = useQueryClient();
  const menu = useQuery({ queryKey: ["menu", restaurantId], queryFn: () => getMenu(restaurantId, true) });
  const [editing, setEditing] = useState<Editing | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["menu", restaurantId] });

  const move = useMutation({
    // renumber all categories 1..n in the new order (positions in old data may repeat)
    mutationFn: async ({ order, from, to }: { order: Category[]; from: number; to: number }) => {
      const list = [...order];
      const [moved] = list.splice(from, 1);
      list.splice(to, 0, moved);
      await Promise.all(list.map((c, i) => (c.position === i + 1 ? null : updateCategory(restaurantId, c.id, { name: c.name, position: i + 1 }))));
    },
    onSettled: refresh,
  });
  const toggle = useToggleSoldOut(restaurantId);

  if (menu.isLoading) return <Spinner />;
  if (menu.error || !menu.data) return <ErrorBox>{errorMessage(menu.error)}</ErrorBox>;
  const categories = [...menu.data.categories].sort((a, b) => a.position - b.position);

  return (
    <div>
      <div className="mb-6 flex flex-wrap gap-2">
        <Button onClick={() => setEditing({ kind: "category" })}><Plus className="size-4" aria-hidden /> {tr("Add category")}</Button>
      </div>
      {(move.error || toggle.error) && <div className="mb-4"><ErrorBox>{errorMessage(move.error ?? toggle.error)}</ErrorBox></div>}
      {categories.length === 0 && (
        <EmptyState icon={<BookOpen />} title={tr("The menu is empty")}>{tr("Add a category first, then its dishes.")}</EmptyState>
      )}
      <div className="space-y-6">
        {categories.map((c, i) => (
          <Card key={c.id} label={tr("Category {{v0}}", { v0: c.name })} className="p-2">
            <div className="flex flex-wrap items-center gap-2 px-2 pb-2 pt-2 sm:px-4 sm:pt-4">
              <h2 className="h3 mr-auto min-w-0 truncate text-xl!">{c.name}</h2>
              <div className="flex flex-wrap items-center gap-1">
                <IconButton label={tr("Move {{v0}} up", { v0: c.name })} disabled={i === 0 || move.isPending}
                  onClick={() => move.mutate({ order: categories, from: i, to: i - 1 })}><ArrowUp className="size-4" aria-hidden /></IconButton>
                <IconButton label={tr("Move {{v0}} down", { v0: c.name })} disabled={i === categories.length - 1 || move.isPending}
                  onClick={() => move.mutate({ order: categories, from: i, to: i + 1 })}><ArrowDown className="size-4" aria-hidden /></IconButton>
                <Button variant="secondary" size="sm" onClick={() => setEditing({ kind: "category", category: c })}>{tr("Rename")}</Button>
                <Button variant="danger" size="sm" onClick={() => setEditing({ kind: "delete-category", category: c })}>{tr("Delete")}</Button>
                <Button size="sm" onClick={() => setEditing({ kind: "item", categoryId: c.id })}>
                  <Plus className="size-4" aria-hidden /> {tr("Add dish")}
                </Button>
              </div>
            </div>
            {c.items.length === 0 && <p className="px-2 pb-4 pt-2 text-sm text-muted sm:px-4">{tr("No dishes yet.")}</p>}
            <ul>
              {c.items.map((item) => (
                <li key={item.id} aria-label={item.name}
                  className="row-hover group/row grid grid-cols-[56px_minmax(0,1fr)] items-center gap-x-4 gap-y-2 rounded-[var(--radius-field)] p-2 sm:px-4 md:flex">
                  <Picture src={item.imageUrl} text={item.name} kind="dish" category={c.name}
                    className="size-14 shrink-0 rounded-[var(--radius-field)]" />
                  <div className="min-w-0 md:flex-1">
                    <p className={`truncate font-semibold ${item.available ? "" : "text-muted line-through"}`}>{item.name}</p>
                    {item.description && <p className="truncate text-sm text-muted">{item.description}</p>}
                  </div>
                  <div className="col-span-2 flex flex-wrap items-center justify-end gap-x-4 gap-y-1 md:col-auto md:flex-nowrap">
                    <RatingBadge rating={item.rating} className="mr-auto md:mr-0" />
                    <span className="num w-20 text-right font-semibold">{money(item.priceMinor)}</span>
                    <Switch checked={!item.available} onChange={() => toggle.mutate(item)} label={tr("{{v0}} sold out", { v0: item.name })}>
                      {tr("Sold out")}
                    </Switch>
                    <span className="row-actions flex items-center">
                      <IconButton label={tr("Edit {{v0}}", { v0: item.name })}
                        onClick={() => setEditing({ kind: "item", item, categoryId: item.categoryId })}><Pencil className="size-4" aria-hidden /></IconButton>
                      <IconButton tone="danger" label={tr("Delete {{v0}}", { v0: item.name })}
                        onClick={() => setEditing({ kind: "delete-item", item })}><Trash2 className="size-4" aria-hidden /></IconButton>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>

      {editing?.kind === "category" && (
        <CategoryDialog restaurantId={restaurantId} category={editing.category} nextPosition={categories.length + 1}
          onClose={() => setEditing(null)} onSaved={refresh} />
      )}
      {editing?.kind === "item" && (
        <ItemDialog restaurantId={restaurantId} item={editing.item} categoryId={editing.categoryId} categories={categories}
          // the picture is saved on its own, so the dialog shows the item as it is now in the menu
          currentImageUrl={editing.item && menu.data?.categories.flatMap((c) => c.items)
            .find((i) => i.id === editing.item?.id)?.imageUrl}
          onClose={() => setEditing(null)} onSaved={refresh} />
      )}
      {editing?.kind === "delete-item" && (
        <ConfirmDelete title={tr("Delete {{v0}}?", { v0: editing.item.name })}
          text={tr("It disappears from the menu. Orders that already contain it keep their name and price.")}
          action={() => deleteItem(restaurantId, editing.item.id)} onClose={() => setEditing(null)} onDone={refresh} />
      )}
      {editing?.kind === "delete-category" && (
        <ConfirmDelete title={tr("Delete the category {{v0}}?", { v0: editing.category.name })}
          text={tr("Only an empty category can be deleted: move or delete its dishes first.")}
          action={() => deleteCategory(restaurantId, editing.category.id)} onClose={() => setEditing(null)} onDone={refresh} />
      )}
    </div>
  );
}

/** Cancel (ghost) + Save (primary) for a form whose buttons sit in the overlay's sticky footer. */
function FormFooter({ formId, busy }: { formId: string; busy: boolean }) {
  const close = useOverlayClose();
  return (
    <div className="flex justify-end gap-2">
      <Button type="button" variant="ghost" onClick={close} disabled={busy}>{tr("Cancel")}</Button>
      <Button type="submit" form={formId} loading={busy} className="min-w-28">{tr("Save")}</Button>
    </div>
  );
}

function CategoryDialog({ restaurantId, category, nextPosition, onClose, onSaved }: {
  restaurantId: string; category?: Category; nextPosition: number; onClose: () => void; onSaved: () => void;
}) {
  const formId = useId();
  const closeRef: CloseRef = useRef(null);
  const [name, setName] = useState(category?.name ?? "");
  const save = useMutation({
    mutationFn: () => (category
      ? updateCategory(restaurantId, category.id, { name, position: category.position })
      : createCategory(restaurantId, { name, position: nextPosition })),
    onSuccess: () => { onSaved(); closeRef.current?.(true); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };
  return (
    <Overlay title={category ? tr("Rename {{v0}}", { v0: category.name }) : tr("New category")} onClose={onClose} busy={save.isPending}
      closeRef={closeRef} footer={<FormFooter formId={formId} busy={save.isPending} />}>
      <TranslationEditor entityType="CATEGORY" entityId={category?.id} rid={restaurantId} formId={formId} onSaved={() => { onSaved(); closeRef.current?.(true); }}>
        <form id={formId} onSubmit={submit} className="space-y-4 px-4 pb-6 sm:px-6">
          <Field label={tr("Category name")}><Input required maxLength={80} autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
          {save.error && <ErrorBox>{errorMessage(save.error)}</ErrorBox>}
        </form>
      </TranslationEditor>
    </Overlay>
  );
}

type NutritionKey = keyof Nutrition;
/** [field, label, max]: the same limits as the server. */
const NUTRITION_FIELDS: [NutritionKey, string, number][] = [
  ["weightGrams", tr("Weight (g)"), 5000], ["kcal", tr("kcal"), 5000], ["proteinG", tr("Protein (g)"), 1000],
  ["fatG", tr("Fat (g)"), 1000], ["carbsG", tr("Carbs (g)"), 1000],
];

/** A titled group of fields inside the edit drawer. */
function FormSection({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="border-t border-line-soft pt-6 first:border-t-0 first:pt-0">
      <h3 className="eyebrow mb-4 flex items-baseline gap-2">{title}{aside}</h3>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function ItemDialog({ restaurantId, item, categoryId, categories, currentImageUrl, onClose, onSaved }: {
  restaurantId: string; item?: MenuItem; categoryId: string; categories: Category[]; currentImageUrl?: string | null;
  onClose: () => void; onSaved: () => void;
}) {
  const formId = useId();
  const closeRef: CloseRef = useRef(null);
  const [form, setForm] = useState({
    name: item?.name ?? "",
    description: item?.description ?? "",
    price: item ? String(item.priceMinor / 100) : "",   // shown in tenge, stored in tiyn
    categoryId,
    available: item?.available ?? true,
    nutrition: Object.fromEntries(NUTRITION_FIELDS.map(([key]) => [key, item?.nutrition?.[key]?.toString() ?? ""])) as
      Record<NutritionKey, string>,
  });
  const save = useMutation({
    mutationFn: () => {
      const body: ItemBody = {
        categoryId: form.categoryId, name: form.name.trim(), description: form.description.trim() || null,
        priceMinor: Math.round(Number(form.price) * 100), available: form.available,
        // an empty field = not given
        nutrition: Object.fromEntries(NUTRITION_FIELDS.map(([key]) =>
          [key, form.nutrition[key] === "" ? null : Number(form.nutrition[key])])) as unknown as Nutrition,
      };
      return item ? updateItem(restaurantId, item.id, body) : createItem(restaurantId, body);
    },
    onSuccess: () => { onSaved(); closeRef.current?.(true); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };
  const category = categories.find((c) => c.id === form.categoryId)?.name;
  return (
    <Overlay title={item ? tr("Edit {{v0}}", { v0: item.name }) : tr("New dish")} onClose={onClose} busy={save.isPending} closeRef={closeRef}
      footer={<FormFooter formId={formId} busy={save.isPending} />}>
      <TranslationEditor entityType="MENU_ITEM" entityId={item?.id} rid={restaurantId} formId={formId} onSaved={() => { onSaved(); closeRef.current?.(true); }}>
        <form id={formId} onSubmit={submit} className="space-y-6 px-4 pb-6 sm:px-6">
          <FormSection title={tr("Basics")}>
            <Field label={tr("Name")}><Input required maxLength={120} autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label={tr("Description")}>
              <Textarea maxLength={1000} rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
          </FormSection>
          <FormSection title={tr("Price & category")}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={tr("Price (₸)")} hint={tr("New orders use the new price; placed orders keep theirs")}>
                <Input required type="number" min={0} step="1" inputMode="numeric" value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })} />
              </Field>
              <Field label={tr("Category")}>
                <Select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </Field>
            </div>
            <Switch checked={!form.available} onChange={(e) => setForm({ ...form, available: !e.target.checked })}>
              {tr("Sold out")}
            </Switch>
          </FormSection>
          <FormSection title={tr("Nutrition per portion")} aside={<span className="font-medium normal-case tracking-normal">{tr("(optional)")}</span>}>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {NUTRITION_FIELDS.map(([key, label, max]) => (
                <Field key={key} label={label}>
                  <Input type="number" min={key === "weightGrams" ? 1 : 0} max={max} step="1" inputMode="numeric"
                    value={form.nutrition[key]}
                    onChange={(e) => setForm({ ...form, nutrition: { ...form.nutrition, [key]: e.target.value } })} />
                </Field>
              ))}
            </div>
          </FormSection>
          <FormSection title={tr("Picture")}>
            {item ? (
              <ImagePicker restaurantId={restaurantId} target="MENU_ITEM" targetId={item.id} name={item.name}
                imageUrl={currentImageUrl ?? null} onChanged={onSaved} category={category} />
            ) : (
              <p className="text-sm text-muted">{tr("Save the dish first, then add a picture.")}</p>
            )}
          </FormSection>
          {save.error && <ErrorBox>{errorMessage(save.error)}</ErrorBox>}
        </form>
      </TranslationEditor>
    </Overlay>
  );
}

function ConfirmDelete({ title, text, action, onClose, onDone }: {
  title: string; text: string; action: () => Promise<unknown>; onClose: () => void; onDone: () => void;
}) {
  const closeRef: CloseRef = useRef(null);
  const del = useMutation({ mutationFn: action, onSuccess: () => { onDone(); closeRef.current?.(true); } });
  return (
    <Overlay kind="modal" title={title} onClose={onClose} busy={del.isPending} closeRef={closeRef}>
      <div className="px-4 pb-6 sm:px-6">
        <p className="text-[15px] text-muted">{text}</p>
        {del.error && <div className="mt-4"><ErrorBox>{errorMessage(del.error)}</ErrorBox></div>}
        <ConfirmActions busy={del.isPending} onConfirm={() => del.mutate()} />
      </div>
    </Overlay>
  );
}

function ConfirmActions({ busy, onConfirm }: { busy: boolean; onConfirm: () => void }) {
  const close = useOverlayClose();
  return (
    <div className="mt-6 flex justify-end gap-2">
      <Button variant="ghost" onClick={close} disabled={busy}>{tr("Cancel")}</Button>
      <Button variant="danger" className="bg-danger-tint text-danger-hover" loading={busy} onClick={onConfirm}>{tr("Delete")}</Button>
    </div>
  );
}
