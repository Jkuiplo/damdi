import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UserPlus, Users } from "lucide-react";
import { createStaff, listStaff } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import { Overlay, useOverlayClose } from "../../components/Overlay";
import { Button, ErrorBox, Field, Input, Spinner } from "../../components/ui";
import { tr } from "../../i18n";

export function RestaurantTeam({ restaurantId }: { restaurantId: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button variant="secondary" onClick={() => setOpen(true)}><Users size={18} />{tr("My team")}</Button>
    {open && <TeamPanel restaurantId={restaurantId} onClose={() => setOpen(false)} />}
  </>;
}

function TeamPanel({ restaurantId, onClose }: { restaurantId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const queryKey = ["owner-staff", restaurantId];
  const team = useQuery({ queryKey, queryFn: listStaff });
  const create = useMutation({
    mutationFn: createStaff,
    gcTime: 0,
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey }); },
  });

  return (
    <Overlay title={tr("My team")} onClose={onClose} busy={create.isPending}>
      <div className="grid gap-6 px-4 pb-6 sm:px-6">
        {create.data ? (
          <div className="grid gap-3" role="status">
            <h3 className="font-semibold break-words">{tr("Temporary password for {{v0}}", { v0: create.variables.fullName })}</h3>
            <code aria-label={tr("Temporary password")} className="select-all rounded-[var(--radius-field)] bg-surface-2 px-4 py-3 text-center text-lg tracking-wider">
              {create.data.temporaryPassword}
            </code>
            <p className="text-sm text-muted">{tr("It is shown only once.")} {tr("Give it to them in person or by phone.")}</p>
            <Done />
          </div>
        ) : (
          <form className="grid gap-3" onSubmit={e => {
            e.preventDefault();
            if (create.isPending) return;
            const form = new FormData(e.currentTarget);
            const field = (name: string) => String(form.get(name) ?? "").trim();
            create.mutate({ fullName: field("fullName"), email: field("email"), phone: field("phone") || undefined });
          }}>
            <p className="text-sm text-muted">{tr("New staff must change their temporary password at first sign-in.")}</p>
            <Field label={tr("Full name")}><Input name="fullName" required maxLength={120} autoComplete="off" /></Field>
            <Field label={tr("Email")}><Input name="email" type="email" required maxLength={200} autoComplete="off" /></Field>
            <Field label={tr("Phone")}><Input name="phone" type="tel" maxLength={30} autoComplete="off" /></Field>
            {create.error && <ErrorBox>{errorMessage(create.error)}</ErrorBox>}
            <Button type="submit" loading={create.isPending}><UserPlus size={18} />{tr("Add staff member")}</Button>
          </form>
        )}
        {team.isLoading && <Spinner />}
        {team.error && <ErrorBox>{errorMessage(team.error)}</ErrorBox>}
        {team.data && <ul className="divide-y divide-line">
          {team.data.map(person => (
            <li key={person.id} className="flex items-center justify-between gap-2 py-3">
              <div className="min-w-0 break-words">
                <div className="font-semibold">{person.fullName}</div>
                <div className="text-sm text-muted">{person.email}</div>
              </div>
              <span className="shrink-0 text-sm text-muted">{person.enabled ? tr("Active") : tr("Blocked")}</span>
            </li>
          ))}
        </ul>}
      </div>
    </Overlay>
  );
}

function Done() {
  const close = useOverlayClose();
  return <Button onClick={close}>{tr("Done")}</Button>;
}
