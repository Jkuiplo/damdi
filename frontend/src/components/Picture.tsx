import { useState } from "react";
import {
  Beef, CakeSlice, Citrus, Coffee, CookingPot, CupSoda, Croissant, Fish, Flame, Hamburger, IceCreamCone, Pizza, Salad,
  Sandwich, Soup, UtensilsCrossed, Wheat, type LucideIcon,
} from "lucide-react";
import { Monogram } from "./ui";

/**
 * A restaurant or dish picture filling its box, or a placeholder when there is none or it cannot
 * be loaded (expired link, storage down): never a broken-image icon. Restaurants show their
 * initials; dishes a thin outline icon of their category on a neutral tile.
 * alt="" because the name is always written right next to it.
 */
export function Picture({ src, text, className = "", kind = "restaurant", category }: {
  src: string | null | undefined; text: string; className?: string;
  kind?: "restaurant" | "dish"; category?: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) {
    if (kind === "restaurant") return <Monogram text={text} className={className} />;
    const Icon = categoryIcon(`${category ?? ""} ${text}`);
    return (
      <div aria-hidden className={`flex items-center justify-center bg-placeholder text-muted ${className}`}>
        <Icon className="size-[28%] max-h-12 max-w-12 min-h-5 min-w-5" strokeWidth={1.25} />
      </div>
    );
  }
  return (
    <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(src)}
      className={`object-cover ${className}`} />
  );
}

/** Keyword → icon. Category name first, then the dish name; a plate when nothing matches. */
const ICONS: [RegExp, LucideIcon][] = [
  [/soup|borscht|shorpa|sorpa|lagman|noodle|ramen/i, Soup],
  [/salad|bowl|poke|vegan|veg/i, Salad],
  [/juice|smoothie|lemonade|citrus|fresh/i, Citrus],
  [/coffee|latte|cappuccino|espresso|tea|hot drink/i, Coffee],
  [/drink|ayran|kumis|cola|soda|water|beverage/i, CupSoda],
  [/burger/i, Hamburger],
  [/pizza/i, Pizza],
  [/roll|sushi|fish|salmon|tuna|seafood/i, Fish],
  [/sandwich|wrap|shawarma|doner|lavash/i, Sandwich],
  [/samsa|bread|bake|bakery|pastry|croissant|bun|nan\b|tandyr/i, Croissant],
  [/dessert|cake|sweet|baklava|chak/i, CakeSlice],
  [/ice cream|gelato/i, IceCreamCone],
  [/grill|shashlik|kebab|bbq|hot\b|spicy/i, Flame],
  [/plov|pilaf|rice|beshbarmak|main|stew|manti/i, CookingPot],
  [/meat|beef|lamb|steak|chicken|horse|kazy/i, Beef],
  [/side|fries|potato|grain|porridge/i, Wheat],
];

export function categoryIcon(words: string): LucideIcon {
  return ICONS.find(([re]) => re.test(words))?.[1] ?? UtensilsCrossed;
}
