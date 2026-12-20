import { tr } from "../../i18n";
import { useMutation } from "@tanstack/react-query";
import { useId, useRef, useState, type ChangeEvent } from "react";
import { removePicture, uploadPicture, type PictureTarget } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import { Picture } from "../../components/Picture";
import { Button, ErrorBox } from "../../components/ui";
import { checkPictureFile, PICTURE_TYPES, shrinkPicture } from "../../lib/pictures";

/**
 * Choose, replace or remove the picture of a restaurant or a dish. It is saved at once (not with
 * the form's Save button): the file goes straight to storage, then the server checks it.
 */
export function ImagePicker({ restaurantId, target, targetId, name, imageUrl, onChanged, category }: {
  restaurantId: string; target: PictureTarget; targetId: string; name: string;
  imageUrl: string | null; onChanged: () => void; category?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const [problem, setProblem] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const upload = useMutation({
    mutationFn: async (file: File) => uploadPicture(restaurantId, target, targetId, await shrinkPicture(file)),
    onSuccess: onChanged,
    onSettled: () => setPreview((p) => { if (p) URL.revokeObjectURL(p); return null; }),
  });
  const remove = useMutation({ mutationFn: () => removePicture(restaurantId, target, targetId), onSuccess: onChanged });
  const busy = upload.isPending || remove.isPending;

  const choose = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";                       // choosing the same file again still triggers
    if (!file) return;
    const error = checkPictureFile(file);
    setProblem(error);
    if (error) return;
    setPreview(URL.createObjectURL(file));
    upload.mutate(file);
  };

  const error = problem ?? (upload.error ? errorMessage(upload.error) : remove.error ? errorMessage(remove.error) : null);
  return (
    <div className="flex flex-wrap items-start gap-4">
      <Picture src={preview ?? imageUrl} text={name} kind={target === "MENU_ITEM" ? "dish" : "restaurant"} category={category}
        className={`size-24 shrink-0 rounded-[var(--radius-field)] text-2xl transition-opacity ${busy ? "opacity-60" : ""}`} />
      <div className="min-w-0 flex-1 space-y-2">
        <input ref={input} id={inputId} type="file" accept={PICTURE_TYPES.join(",")} className="sr-only"
          aria-label={tr("Picture of {{v0}}", { v0: name })} onChange={choose} disabled={busy} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" size="sm" loading={upload.isPending} disabled={busy}
            onClick={() => input.current?.click()}>
            {imageUrl ? tr("Change picture") : tr("Add picture")}
          </Button>
          {imageUrl && (
            <Button type="button" variant="danger" size="sm" loading={remove.isPending} disabled={busy}
              onClick={() => remove.mutate()}>{tr("Remove picture")}</Button>
          )}
        </div>
        <p className="text-[13px] text-muted">{tr("JPEG, PNG or WebP. Large photos are made smaller before upload.")}</p>
        {upload.isSuccess && !busy && <p role="status" className="text-[13px] font-semibold text-ink">{tr("Picture saved.")}</p>}
        {error && <ErrorBox>{error}</ErrorBox>}
      </div>
    </div>
  );
}
