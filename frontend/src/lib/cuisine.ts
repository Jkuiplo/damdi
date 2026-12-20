import { language } from "../i18n";

const cuisines = [
  ["Среднеазиатская кухня", "Орталық Азия асханасы", "Central Asian"],
  ["Здоровое питание", "Дұрыс тамақтану", "Healthy"],
  ["Японская кухня", "Жапон асханасы", "Japanese", "Японская", "Японский"],
  ["Бургеры", "Бургерлер", "Burgers"],
  ["Фастфуд", "Фастфуд", "Fast food"],
  ["Кофейня и фастфуд", "Кофехана және фастфуд", "Coffee shop and fast food"],
  ["Итальянская кухня", "Италия асханасы", "Italian"],
  ["Восточная кухня", "Шығыс асханасы", "Eastern"],
  ["Азиатская кухня", "Азия асханасы", "Asian"],
];

export function cuisineLabel(value: string) {
  const key = value.trim().toLowerCase();
  const row = cuisines.find(labels => labels.some(label => label.toLowerCase() === key));
  return row?.[language() === "kk" ? 1 : language() === "en" ? 2 : 0] ?? value;
}
