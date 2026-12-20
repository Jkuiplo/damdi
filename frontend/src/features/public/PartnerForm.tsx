import { tr } from "../../i18n";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import { useId, useState } from "react";
import { submitPartnerRequest } from "../../api/endpoints";
import { ApiError, errorMessage } from "../../api/client";
import { Overlay, useOverlayClose } from "../../components/Overlay";
import { Button, ErrorBox, Field, Input, Textarea } from "../../components/ui";
import { isPhoneOrEmail } from "../../lib/contact";

const LABELS: Record<string, string> = {
  name: tr("Your name"), restaurantName: tr("Restaurant name"), contact: tr("Phone or email"), message: tr("Message"),
};

/** "Contact us / Add your restaurant": no login. Opened from the landing page footer. */
export function PartnerForm({ onClose }: { onClose: () => void }) {
  const [form, setForm] = useState({ name: "", restaurantName: "", contact: "", message: "", website: "" });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => {
    const value = e.target.value;
    setForm((f) => ({ ...f, [k]: value }));
  };
  const formId = useId();
  const send = useMutation({ mutationFn: () => submitPartnerRequest(form) });
  // the server's per-field messages, next to the fields
  const fieldError = (k: string) => send.error instanceof ApiError
    ? send.error.fieldErrors.find((e) => e.field === k)?.message : undefined;
  const localError = form.contact.trim() && !isPhoneOrEmail(form.contact) ? tr("a phone number or an email address") : undefined;
  const ready = form.name.trim().length >= 2 && form.restaurantName.trim().length >= 2 && isPhoneOrEmail(form.contact);

  return (
    <Overlay title={tr("Add your restaurant")} onClose={onClose} busy={send.isPending}
      subtitle={send.isSuccess ? undefined : tr("Tell us about your place and how to reach you. Questions about an order? Write here too.")}
      footer={send.isSuccess ? undefined : (
        <Button type="submit" form={formId} size="lg" className="w-full" disabled={!ready} loading={send.isPending}>{tr("Send")}</Button>
      )}>
      <div className="px-4 pb-6 sm:px-6">
        {send.isSuccess ? (
          <div className="py-8 text-center" role="status">
            <span className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-action-tint text-action">
              <CheckCircle2 className="size-7" aria-hidden />
            </span>
            <p className="h3">{tr("Thanks, we'll get in touch.")}</p>
            <p className="mt-1 text-sm text-muted">{tr("Usually within one working day.")}</p>
            <CloseButton />
          </div>
        ) : (
          <form id={formId} className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ready) send.mutate(); }} noValidate>
            {(["name", "restaurantName"] as const).map((k) => (
              <Field key={k} label={LABELS[k]} error={fieldError(k)}>
                <Input value={form[k]} onChange={set(k)} maxLength={k === "name" ? 100 : 120} required
                  autoComplete={k === "name" ? "name" : "organization"} />
              </Field>
            ))}
            <Field label={LABELS.contact} error={fieldError("contact") ?? localError}>
              <Input value={form.contact} onChange={set("contact")} maxLength={120} required autoComplete="tel"
                placeholder={tr("+7 701 000 00 00 or you@example.kz")} />
            </Field>
            <Field label={`${LABELS.message} (optional)`} error={fieldError("message")} hint={`${form.message.length}/1000`}>
              <Textarea value={form.message} onChange={set("message")} maxLength={1000} rows={4} />
            </Field>
            {/* Honeypot: hidden from people (and screen readers); bots fill every field. */}
            <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
              <label>{tr("Website")} <input tabIndex={-1} autoComplete="off" value={form.website} onChange={set("website")} /></label>
            </div>
            {send.error && !(send.error instanceof ApiError && send.error.fieldErrors.length) && (
              <ErrorBox>{errorMessage(send.error)}</ErrorBox>
            )}
            <p className="text-[13px] text-muted">{tr("We use these details only to contact you about this request.")}</p>
          </form>
        )}
      </div>
    </Overlay>
  );
}

function CloseButton() {
  const close = useOverlayClose();
  return <Button className="mt-6" variant="secondary" onClick={close}>{tr("Close")}</Button>;
}
