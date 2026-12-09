import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from "lucide-react";
import {
  createCategory, createItem, deleteCategory, deleteItem, getMenu, updateCategory, updateItem,
  type ItemBody,
} from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { Menu, MenuItem, Nutrition } from "../../api/types";
import { Button, Card, Dialog, EmptyState, ErrorBox, Field, Input, Select, Spinner } from "../../components/ui";
import { money } from "../../lib/format";
import { Picture } from "../../components/Picture";
import { RatingBadge } from "../../components/Stars";
import { ImagePicker } from "./ImagePicker";
import { useToggleSoldOut } from "./useToggleSoldOut";

type Category = Menu["categories"][number];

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
  const menu = useQuery({ queryKey: ["menu", restaurantId], queryFn: () => getMenu(restaurantId) });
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
      <div className="mb-4 flex flex-wrap gap-2">
        <Button onClick={() => setEditing({ kind: "category" })}><Plus className="size-4" /> Add category</Button>
      </div>
      {(move.error || toggle.error) && <div className="mb-3"><ErrorBox>{errorMessage(move.error ?? toggle.error)}</ErrorBox></div>}
      {categories.length === 0 && <EmptyState title="The menu is empty">Add a category first, then its dishes.</EmptyState>}
      {categories.map((c, i) => (
        <Card key={c.id} label={`Category ${c.name}`} className="mb-4 p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="mr-auto text-lg font-bold">{c.name}</h2>
            <Button variant="ghost" className="px-2" aria-label={`Move ${c.name} up`} disabled={i === 0 || move.isPending}
              onClick={() => move.mutate({ order: categories, from: i, to: i - 1 })}><ArrowUp className="size-4" /></Button>
            <Button variant="ghost" className="px-2" aria-label={`Move ${c.name} down`} disabled={i === categories.length - 1 || move.isPending}
              onClick={() => move.mutate({ order: categories, from: i, to: i + 1 })}><ArrowDown className="size-4" /></Button>
            <Button variant="secondary" onClick={() => setEditing({ kind: "category", category: c })}>Rename</Button>
            <Button variant="danger" onClick={() => setEditing({ kind: "delete-category", category: c })}>Delete</Button>
            <Button variant="secondary" onClick={() => setEditing({ kind: "item", categoryId: c.id })}>
              <Plus className="size-4" /> Add dish
            </Button>
          </div>
          {c.items.length === 0 && <p className="text-sm text-ink-muted">No dishes yet.</p>}
          <ul className="divide-y divide-line">
            {c.items.map((item) => (
              <li key={item.id} aria-label={item.name} className="flex flex-wrap items-center gap-3 py-2">
                <Picture src={item.imageUrl} text={item.name} className="size-12 shrink-0 rounded-lg text-sm" />
                <div className="min-w-0 flex-1">
                  <p className={`font-semibold ${item.available ? "" : "text-ink-muted line-through"}`}>{item.name}</p>
                  {item.description && <p className="truncate text-sm text-ink-muted">{item.description}</p>}
                </div>
                <RatingBadge rating={item.rating} />
                <span className="font-semibold">{money(item.priceMinor)}</span>
                <label className="flex items-center gap-1.5 text-sm">
                  <input type="checkbox" checked={!item.available} onChange={() => toggle.mutate(item)} />
                  Sold out
                </label>
                <Button variant="ghost" className="px-2" aria-label={`Edit ${item.name}`}
                  onClick={() => setEditing({ kind: "item", item, categoryId: item.categoryId })}><Pencil className="size-4" /></Button>
                <Button variant="ghost" className="px-2 text-danger" aria-label={`Delete ${item.name}`}
                  onClick={() => setEditing({ kind: "delete-item", item })}><Trash2 className="size-4" /></Button>
              </li>
            ))}
          </ul>
        </Card>
      ))}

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
        <ConfirmDelete title={`Delete ${editing.item.name}?`}
          text="It disappears from the menu. Orders that already contain it keep their name and price."
          action={() => deleteItem(restaurantId, editing.item.id)} onClose={() => setEditing(null)} onDone={refresh} />
      )}
      {editing?.kind === "delete-category" && (
        <ConfirmDelete title={`Delete the category ${editing.category.name}?`}
          text="Only an empty category can be deleted: move or delete its dishes first."
          action={() => deleteCategory(restaurantId, editing.category.id)} onClose={() => setEditing(null)} onDone={refresh} />
      )}
    </div>
  );
}

function CategoryDialog({ restaurantId, category, nextPosition, onClose, onSaved }: {
  restaurantId: string; category?: Category; nextPosition: number; onClose: () => void; onSaved: () => void;
}) {
  const [name, setName] = useState(category?.name ?? "");
  const save = useMutation({
    mutationFn: () => (category
      ? updateCategory(restaurantId, category.id, { name, position: category.position })
      : createCategory(restaurantId, { name, position: nextPosition })),
    onSuccess: () => { onSaved(); onClose(); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };
  return (
    <Dialog title={category ? `Rename ${category.name}` : "New category"} onClose={onClose} busy={save.isPending}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Category name"><Input required maxLength={80} autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
        {save.error && <ErrorBox>{errorMessage(save.error)}</ErrorBox>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={save.isPending}>Cancel</Button>
          <Button type="submit" loading={save.isPending}>Save</Button>
        </div>
      </form>
    </Dialog>
  );
}

type NutritionKey = keyof Nutrition;
/** [field, label, max]: the same limits as the server. */
const NUTRITION_FIELDS: [NutritionKey, string, number][] = [
  ["weightGrams", "Weight (g)", 5000], ["kcal", "kcal", 5000], ["proteinG", "Protein (g)", 1000],
  ["fatG", "Fat (g)", 1000], ["carbsG", "Carbs (g)", 1000],
];

function ItemDialog({ restaurantId, item, categoryId, categories, currentImageUrl, onClose, onSaved }: {
  restaurantId: string; item?: MenuItem; categoryId: string; categories: Category[]; currentImageUrl?: string | null;
  onClose: () => void; onSaved: () => void;
}) {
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
    onSuccess: () => { onSaved(); onClose(); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };
  return (
    <Dialog title={item ? `Edit ${item.name}` : "New dish"} onClose={onClose} busy={save.isPending}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Name"><Input required maxLength={120} autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Description">
          <Input maxLength={1000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        <Field label="Price (₸)" hint="New orders use the new price; placed orders keep theirs">
          <Input required type="number" min={0} step="1" inputMode="numeric" value={form.price}
            onChange={(e) => setForm({ ...form, price: e.target.value })} />
        </Field>
        <Field label="Category">
          <Select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Nutrition per portion <span className="font-normal text-ink-muted">(optional)</span></legend>
          <div className="grid grid-cols-3 gap-2">
            {NUTRITION_FIELDS.map(([key, label, max]) => (
              <Field key={key} label={label}>
                <Input type="number" min={key === "weightGrams" ? 1 : 0} max={max} step="1" inputMode="numeric"
                  value={form.nutrition[key]}
                  onChange={(e) => setForm({ ...form, nutrition: { ...form.nutrition, [key]: e.target.value } })} />
              </Field>
            ))}
          </div>
        </fieldset>
        <div>
          <p className="mb-1.5 text-sm font-medium">Picture</p>
          {item ? (
            <ImagePicker restaurantId={restaurantId} target="MENU_ITEM" targetId={item.id} name={item.name}
              imageUrl={currentImageUrl ?? null} onChanged={onSaved} />
          ) : (
            <p className="text-sm text-ink-muted">Save the dish first, then add a picture.</p>
          )}
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={!form.available} onChange={(e) => setForm({ ...form, available: !e.target.checked })} />
          Sold out
        </label>
        {save.error && <ErrorBox>{errorMessage(save.error)}</ErrorBox>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={save.isPending}>Cancel</Button>
          <Button type="submit" loading={save.isPending}>Save</Button>
        </div>
      </form>
    </Dialog>
  );
}

function ConfirmDelete({ title, text, action, onClose, onDone }: {
  title: string; text: string; action: () => Promise<unknown>; onClose: () => void; onDone: () => void;
}) {
  const del = useMutation({ mutationFn: action, onSuccess: () => { onDone(); onClose(); } });
  return (
    <Dialog title={title} onClose={onClose} busy={del.isPending}>
      <p className="mb-3 text-sm">{text}</p>
      {del.error && <div className="mb-3"><ErrorBox>{errorMessage(del.error)}</ErrorBox></div>}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={del.isPending}>Cancel</Button>
        <Button variant="danger" loading={del.isPending} onClick={() => del.mutate()}>Delete</Button>
      </div>
    </Dialog>
  );
}
