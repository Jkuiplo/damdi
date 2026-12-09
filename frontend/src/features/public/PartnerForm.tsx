import { useMutation } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import { useState } from "react";
import { submitPartnerRequest } from "../../api/endpoints";
import { ApiError, errorMessage } from "../../api/client";
import { BottomSheet } from "../../components/BottomSheet";
import { Button, ErrorBox, Field, Input } from "../../components/ui";
import { isPhoneOrEmail } from "../../lib/contact";

const LABELS: Record<string, string> = {
  name: "Your name", restaurantName: "Restaurant name", contact: "Phone or email", message: "Message",
};

/** "Contact us / Add your restaurant": no login. Opened from the landing page footer. */
export function PartnerForm({ onClose }: { onClose: () => void }) {
  const [form, setForm] = useState({ name: "", restaurantName: "", contact: "", message: "", website: "" });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => {
    const value = e.target.value;
    setForm((f) => ({ ...f, [k]: value }));
  };
  const send = useMutation({ mutationFn: () => submitPartnerRequest(form) });
  // the server's per-field messages, next to the fields
  const fieldError = (k: string) => send.error instanceof ApiError
    ? send.error.fieldErrors.find((e) => e.field === k)?.message : undefined;
  const localError = form.contact.trim() && !isPhoneOrEmail(form.contact) ? "a phone number or an email address" : undefined;
  const ready = form.name.trim().length >= 2 && form.restaurantName.trim().length >= 2 && isPhoneOrEmail(form.contact);

  return (
    <BottomSheet title="Add your restaurant" onClose={onClose}>
      <div className="space-y-4 p-5">
        <p aria-hidden className="pr-10 text-lg font-bold">Add your restaurant</p>
        {send.isSuccess ? (
          <div className="py-6 text-center" role="status">
            <CheckCircle2 className="mx-auto mb-2 size-10 text-primary" />
            <p className="font-semibold">Thanks, we'll get in touch.</p>
            <p className="text-sm text-ink-muted">Usually within one working day.</p>
            <Button className="mt-4" variant="secondary" onClick={onClose}>Close</Button>
          </div>
        ) : (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (ready) send.mutate(); }} noValidate>
            <p className="text-sm text-ink-muted">Tell us about your place and how to reach you. Questions about an order? Write here too.</p>
            {(["name", "restaurantName"] as const).map((k) => (
              <Field key={k} label={LABELS[k]} hint={fieldError(k)}>
                <Input value={form[k]} onChange={set(k)} maxLength={k === "name" ? 100 : 120} required
                  autoComplete={k === "name" ? "name" : "organization"} />
              </Field>
            ))}
            <Field label={LABELS.contact} hint={fieldError("contact") ?? localError}>
              <Input value={form.contact} onChange={set("contact")} maxLength={120} required autoComplete="tel"
                placeholder="+7 701 000 00 00 or you@example.kz" />
            </Field>
            <Field label={`${LABELS.message} (optional)`} hint={fieldError("message") ?? `${form.message.length}/1000`}>
              <textarea value={form.message} onChange={set("message")} maxLength={1000} rows={4}
                className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30" />
            </Field>
            {/* Honeypot: hidden from people (and screen readers); bots fill every field. */}
            <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
              <label>Website <input tabIndex={-1} autoComplete="off" value={form.website} onChange={set("website")} /></label>
            </div>
            {send.error && !(send.error instanceof ApiError && send.error.fieldErrors.length) && (
              <ErrorBox>{errorMessage(send.error)}</ErrorBox>
            )}
            <p className="text-xs text-ink-muted">We use these details only to contact you about this request.</p>
            <Button type="submit" className="w-full py-3" disabled={!ready} loading={send.isPending}>Send</Button>
          </form>
        )}
      </div>
    </BottomSheet>
  );
}
