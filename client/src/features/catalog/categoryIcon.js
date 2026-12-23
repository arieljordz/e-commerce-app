import {
  AllCategoriesIcon,
  AudioIcon,
  BabyIcon,
  BagsIcon,
  BeautyIcon,
  BooksIcon,
  CarIcon,
  ClothingIcon,
  ComputersIcon,
  FoodIcon,
  FurnitureIcon,
  GamesIcon,
  JewelryIcon,
  KitchenIcon,
  PetsIcon,
  PhonesIcon,
  ShoesIcon,
  SportsIcon,
  ToolsIcon,
  WatchesIcon,
} from '../../components/ui/icons.js';

// First match wins, so the specific words come first ("headphones" before "phones").
const RULES = [
  [/headphone|earphone|audio|speaker|music/, AudioIcon],
  [/smartwatch|watch/, WatchesIcon],
  [/phone|mobile|gadget|electronic/, PhonesIcon],
  [/laptop|computer|\bpc\b|office/, ComputersIcon],
  [/game|gaming|toy/, GamesIcon],
  [/shoe|footwear|sneaker|sandal/, ShoesIcon],
  [/bag|luggage|travel/, BagsIcon],
  [/jewel|accessor/, JewelryIcon],
  [/baby|kid|child/, BabyIcon],
  [/cloth|apparel|fashion|shirt|dress|wear/, ClothingIcon],
  [/kitchen|cook|dining/, KitchenIcon],
  [/food|grocer|snack|drink|beverage/, FoodIcon],
  [/beauty|cosmetic|skin|health|personal care/, BeautyIcon],
  [/sport|fitness|gym|outdoor/, SportsIcon],
  [/book|stationer|school/, BooksIcon],
  [/\bpets?\b/, PetsIcon],
  [/tool|hardware|garden/, ToolsIcon],
  [/\bcars?\b|auto|motor/, CarIcon],
  [/home|furniture|living|bed|decor/, FurnitureIcon],
];

/** Categories have no image of their own, so the icon is picked from the name. */
export function categoryIcon(name) {
  const text = name.toLowerCase();
  return RULES.find(([pattern]) => pattern.test(text))?.[1] ?? AllCategoriesIcon;
}
