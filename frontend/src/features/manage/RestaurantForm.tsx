import { TranslationEditor } from "./TranslationEditor";
import { tr } from "../../i18n";
import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { reverseGeocode, type RestaurantDetails } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { Restaurant } from "../../api/types";
import { Button, ErrorBox, Field, Input } from "../../components/ui";
import type { LatLng } from "../../lib/geo";
import { runtimeConfig } from "../../lib/runtimeConfig";
import { LocationPicker } from "../../map/LocationPicker";

/**
 * Restaurant details, for creating (admin) and editing (admin, owner). Moving the pin fills the
 * address from the map, like in the cart; the address can still be typed by hand afterwards.
 */
export function RestaurantForm({ initial, prefill, submitLabel, onSave, onSaved }: {
  initial?: Restaurant;
  /** a new restaurant started from a partner request: fields to fill in (the admin can change them) */
  prefill?: { name?: string; phone?: string; description?: string };
  submitLabel: string;
  onSave: (details: RestaurantDetails) => Promise<unknown>;
  onSaved?: () => void;
}) {
  const [lng, lat] = runtimeConfig().mapCenter;
  const [form, setForm] = useState({
    name: initial?.name ?? prefill?.name ?? "",
    cuisine: initial?.cuisine ?? "",
    description: initial?.description ?? prefill?.description ?? "",
    phone: initial?.phone ?? prefill?.phone ?? "",
    address: initial?.address ?? "",
    avgPrepMinutes: initial?.avgPrepMinutes ?? 20,
  });
  const [pos, setPos] = useState<LatLng>(initial ? { lat: initial.lat, lng: initial.lng } : { lat, lng });
  const [saved, setSaved] = useState(false);
  const set = (changes: Partial<typeof form>) => { setForm((f) => ({ ...f, ...changes })); setSaved(false); };

  const save = useMutation({
    // "" clears an optional field on the server; every field is sent, so nothing is left as it was by accident
    mutationFn: () => onSave({ ...form, lat: pos.lat, lng: pos.lng }),
    onSuccess: () => { setSaved(true); onSaved?.(); },
  });
  const movePin = (p: LatLng) => {
    setPos(p);
    setSaved(false);
    reverseGeocode(p).then((a) => { if (a.label) set({ address: a.label }); }).catch(() => { /* keep the typed one */ });
  };
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };

  return (
    <TranslationEditor entityType="RESTAURANT" entityId={initial?.id} rid={initial?.id ?? ""} onSaved={onSaved}>
      <form onSubmit={submit} className="grid gap-6 md:grid-cols-2">
        <div className="space-y-4">
          <Field label={tr("Name")}><Input required maxLength={120} value={form.name} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field label={tr("Cuisine")}><Input required maxLength={60} value={form.cuisine} onChange={(e) => set({ cuisine: e.target.value })} /></Field>
          <Field label={tr("Description")}>
            <Input maxLength={1000} value={form.description} onChange={(e) => set({ description: e.target.value })} />
          </Field>
          <Field label={tr("Phone")} hint={tr("Shown to customers and couriers")}>
            <Input type="tel" value={form.phone} placeholder="+7 7172 00 00 00" onChange={(e) => set({ phone: e.target.value })} />
          </Field>
          <Field label={tr("Average preparation time (min)")}>
            <Input type="number" min={1} max={180} required value={form.avgPrepMinutes}
              onChange={(e) => set({ avgPrepMinutes: Number(e.target.value) })} />
          </Field>
          <Field label={tr("Address")}><Input required maxLength={300} value={form.address} onChange={(e) => set({ address: e.target.value })} /></Field>
        </div>
        <div>
          <p className="mb-2 text-[13px] font-semibold">{tr("Location (click the map or drag the pin)")}</p>
          <LocationPicker value={pos} onChange={movePin} className="h-72 md:h-[calc(100%-28px)] md:min-h-72" />
        </div>
        {save.error && <div className="md:col-span-2"><ErrorBox>{errorMessage(save.error)}</ErrorBox></div>}
        <div className="flex items-center gap-4 md:col-span-2">
          <Button type="submit" loading={save.isPending}>{submitLabel}</Button>
          {saved && <span role="status" className="text-sm font-semibold text-ink">{tr("Saved.")}</span>}
        </div>
      </form>
    </TranslationEditor>
  );
}
