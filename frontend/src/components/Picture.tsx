import { useState } from "react";
import { Monogram } from "./ui";

/**
 * A restaurant or dish picture filling its box, or the letter placeholder when there is none
 * or it cannot be loaded (expired link, storage down): never a broken-image icon.
 * alt="" because the name is always written right next to it.
 */
export function Picture({ src, text, className = "" }: { src: string | null | undefined; text: string; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) return <Monogram text={text} className={className} />;
  return (
    <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(src)}
      className={`object-cover ${className}`} />
  );
}
