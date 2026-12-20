import { tr } from "../../i18n";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Undo2 } from "lucide-react";
import { useRef, useState } from "react";
import { giveBackOrder } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import { Overlay, useOverlayClose } from "../../components/Overlay";
import { Button, ErrorBox, Field, Input } from "../../components/ui";

/** "Can't deliver this order" (only before pickup): it goes to the next courier. Asks first. */
export function GiveBack({ orderId }: { orderId: string }) {
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const closeRef = useRef<((force?: boolean) => void) | null>(null);
  const giveBack = useMutation({
    mutationFn: () => giveBackOrder(orderId, reason.trim()),
    onSuccess: () => {
      closeRef.current?.(true);
      queryClient.invalidateQueries({ queryKey: ["courier-orders"] });
      queryClient.invalidateQueries({ queryKey: ["available-orders"] });
    },
  });

  return (
    <>
      <Button variant="ghost" className="w-full" onClick={() => setAsking(true)}>
        <Undo2 className="size-4" aria-hidden /> {tr("Can't deliver this order")}
      </Button>
      {asking && (
        <Overlay kind="modal" title={tr("Give this order back?")} onClose={() => setAsking(false)} busy={giveBack.isPending}
          closeRef={closeRef} subtitle={tr("It will be offered to another courier. You will not get it again.")}>
          <div className="px-4 pb-6 sm:px-6">
            <Field label={tr("Reason (optional)")}>
              <Input value={reason} maxLength={300} placeholder={tr("e.g. flat tyre")} onChange={(e) => setReason(e.target.value)} />
            </Field>
            {giveBack.error && <div className="mt-4"><ErrorBox>{errorMessage(giveBack.error)}</ErrorBox></div>}
            <GiveBackActions busy={giveBack.isPending} onConfirm={() => giveBack.mutate()} />
          </div>
        </Overlay>
      )}
    </>
  );
}

function GiveBackActions({ busy, onConfirm }: { busy: boolean; onConfirm: () => void }) {
  const close = useOverlayClose();
  return (
    <div className="mt-6 flex gap-2">
      <Button variant="secondary" className="flex-1" disabled={busy} onClick={close}>{tr("Keep it")}</Button>
      <Button variant="danger" className="flex-1 bg-danger-tint text-danger-hover" loading={busy} onClick={onConfirm}>{tr("Give it back")}</Button>
    </div>
  );
}
