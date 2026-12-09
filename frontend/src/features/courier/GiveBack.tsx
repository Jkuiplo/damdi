import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Undo2 } from "lucide-react";
import { useState } from "react";
import { giveBackOrder } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import { Button, Dialog, ErrorBox, Field, Input } from "../../components/ui";

/** "Can't deliver this order" (only before pickup): it goes to the next courier. Asks first. */
export function GiveBack({ orderId }: { orderId: string }) {
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const giveBack = useMutation({
    mutationFn: () => giveBackOrder(orderId, reason.trim()),
    onSuccess: () => {
      setAsking(false);
      queryClient.invalidateQueries({ queryKey: ["courier-orders"] });
      queryClient.invalidateQueries({ queryKey: ["available-orders"] });
    },
  });

  return (
    <>
      <Button variant="ghost" className="w-full text-sm" onClick={() => setAsking(true)}>
        <Undo2 className="size-4" /> Can't deliver this order
      </Button>
      {asking && (
        <Dialog title="Give this order back?" onClose={() => setAsking(false)} busy={giveBack.isPending}>
          <p className="mb-3 text-sm text-ink-muted">It will be offered to another courier. You will not get it again.</p>
          <Field label="Reason (optional)">
            <Input value={reason} maxLength={300} placeholder="e.g. flat tyre" onChange={(e) => setReason(e.target.value)} />
          </Field>
          {giveBack.error && <div className="mt-3"><ErrorBox>{errorMessage(giveBack.error)}</ErrorBox></div>}
          <div className="mt-4 flex gap-2">
            <Button variant="secondary" className="flex-1" disabled={giveBack.isPending} onClick={() => setAsking(false)}>Keep it</Button>
            <Button variant="danger" className="flex-1" loading={giveBack.isPending} onClick={() => giveBack.mutate()}>Give it back</Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
