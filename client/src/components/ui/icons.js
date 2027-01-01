// The app's icon set, named by meaning. Pages import from here, never from lucide-react,
// so an icon is chosen once (Delete is always the same trash can) and the library can
// be swapped in one file. Each icon is imported on its own (lucide-react/icons/<name>)
// so dev and tests load only these, not all ~1,500. Lucide icons draw in the current
// text colour and are hidden from screen readers by default (aria-hidden), so the text
// next to them stays the name.
//
// Sizes: ICON_SM in buttons, pills and alerts; ICON_MD in navigation and headers;
// ICON_LG on dashboard cards and empty states.
export const ICON_SM = 16;
export const ICON_MD = 20;
export const ICON_LG = 24;

// Storefront and account
export { default as HomeIcon } from 'lucide-react/icons/house';
export { default as ShopIcon } from 'lucide-react/icons/store';
export { default as CartIcon } from 'lucide-react/icons/shopping-cart';
export { default as WishlistIcon } from 'lucide-react/icons/heart';
export { default as AccountIcon } from 'lucide-react/icons/circle-user';
export { default as ProfileIcon } from 'lucide-react/icons/user-round';
export { default as AddressIcon } from 'lucide-react/icons/map-pin';
export { default as PasswordIcon } from 'lucide-react/icons/key-round';
export { default as SignInIcon } from 'lucide-react/icons/log-in';
export { default as CheckoutIcon } from 'lucide-react/icons/lock';
export { default as VoucherIcon } from 'lucide-react/icons/tag';
export { default as MinusIcon } from 'lucide-react/icons/minus';
export { default as MenuIcon } from 'lucide-react/icons/menu';
export { default as CloseIcon } from 'lucide-react/icons/x';
export { default as LightIcon } from 'lucide-react/icons/sun';
export { default as DarkIcon } from 'lucide-react/icons/moon';
export { default as SystemIcon } from 'lucide-react/icons/monitor';
export { default as MarkReadIcon } from 'lucide-react/icons/check-check';
export { default as NextStepIcon } from 'lucide-react/icons/arrow-right';
export { default as StarIcon } from 'lucide-react/icons/star';
export { default as ShowPasswordIcon } from 'lucide-react/icons/eye';
export { default as HidePasswordIcon } from 'lucide-react/icons/eye-off';
export { default as InstallIcon } from 'lucide-react/icons/download';
export { default as MailIcon } from 'lucide-react/icons/mail';
export { default as PhoneIcon } from 'lucide-react/icons/phone';
export { default as WalletIcon } from 'lucide-react/icons/wallet';
// Shop categories (features/catalog/categoryIcon.js picks one from the category's name)
export { default as AllCategoriesIcon } from 'lucide-react/icons/layout-grid';
export { default as ClothingIcon } from 'lucide-react/icons/shirt';
export { default as ShoesIcon } from 'lucide-react/icons/footprints';
export { default as BagsIcon } from 'lucide-react/icons/backpack';
export { default as JewelryIcon } from 'lucide-react/icons/gem';
export { default as WatchesIcon } from 'lucide-react/icons/watch';
export { default as PhonesIcon } from 'lucide-react/icons/smartphone';
export { default as ComputersIcon } from 'lucide-react/icons/laptop';
export { default as AudioIcon } from 'lucide-react/icons/headphones';
export { default as GamesIcon } from 'lucide-react/icons/gamepad-2';
export { default as FurnitureIcon } from 'lucide-react/icons/sofa';
export { default as KitchenIcon } from 'lucide-react/icons/cooking-pot';
export { default as FoodIcon } from 'lucide-react/icons/utensils';
export { default as BeautyIcon } from 'lucide-react/icons/sparkles';
export { default as SportsIcon } from 'lucide-react/icons/dumbbell';
export { default as BooksIcon } from 'lucide-react/icons/book-open';
export { default as BabyIcon } from 'lucide-react/icons/baby';
export { default as PetsIcon } from 'lucide-react/icons/paw-print';
export { default as ToolsIcon } from 'lucide-react/icons/wrench';
export { default as CarIcon } from 'lucide-react/icons/car';
// Admin areas
export { default as DashboardIcon } from 'lucide-react/icons/layout-dashboard';
export { default as OrdersIcon } from 'lucide-react/icons/shopping-bag';
export { default as ProductsIcon } from 'lucide-react/icons/package';
export { default as CategoriesIcon } from 'lucide-react/icons/folder-tree';
export { default as InventoryIcon } from 'lucide-react/icons/boxes';
export { default as VouchersIcon } from 'lucide-react/icons/ticket-percent';
export { default as ReviewsIcon } from 'lucide-react/icons/star';
export { default as CustomersIcon } from 'lucide-react/icons/users';
export { default as TeamIcon } from 'lucide-react/icons/shield-check';
export { default as SettingsIcon } from 'lucide-react/icons/settings';
export { default as BackupIcon } from 'lucide-react/icons/database-backup';
export { default as NotificationsIcon } from 'lucide-react/icons/bell';
// Navigation
export { default as ViewStoreIcon } from 'lucide-react/icons/external-link';
export { default as SignOutIcon } from 'lucide-react/icons/log-out';
export { default as BackIcon } from 'lucide-react/icons/arrow-left';
export { default as PreviousIcon } from 'lucide-react/icons/chevron-left';
export { default as NextIcon } from 'lucide-react/icons/chevron-right';
export { default as ExpandIcon } from 'lucide-react/icons/chevron-down';
// Actions
export { default as SearchIcon } from 'lucide-react/icons/search';
export { default as FiltersIcon } from 'lucide-react/icons/sliders-horizontal';
export { default as ClearIcon } from 'lucide-react/icons/x';
export { default as AddIcon } from 'lucide-react/icons/plus';
export { default as EditIcon } from 'lucide-react/icons/pencil';
export { default as DeleteIcon } from 'lucide-react/icons/trash-2';
export { default as SaveIcon } from 'lucide-react/icons/save';
export { default as ArchiveIcon } from 'lucide-react/icons/archive';
export { default as UploadIcon } from 'lucide-react/icons/upload';
export { default as MoveUpIcon } from 'lucide-react/icons/arrow-up';
export { default as MoveDownIcon } from 'lucide-react/icons/arrow-down';
export { default as RetryIcon } from 'lucide-react/icons/refresh-cw';
export { default as PublishIcon } from 'lucide-react/icons/send';
export { default as DownloadIcon } from 'lucide-react/icons/download';
export { default as RestoreIcon } from 'lucide-react/icons/archive-restore';
export { default as InviteIcon } from 'lucide-react/icons/user-plus';
// Feedback
export { default as SuccessIcon } from 'lucide-react/icons/circle-check';
export { default as ErrorIcon } from 'lucide-react/icons/circle-alert';
export { default as WarningIcon } from 'lucide-react/icons/triangle-alert';
export { default as EmptyIcon } from 'lucide-react/icons/inbox';
// Dashboard figures
export { default as RevenueIcon } from 'lucide-react/icons/trending-up';
// Order status
export { default as AwaitingPaymentIcon } from 'lucide-react/icons/hourglass';
export { default as PlacedIcon } from 'lucide-react/icons/receipt-text';
export { default as ProcessingIcon } from 'lucide-react/icons/clock';
export { default as PackedIcon } from 'lucide-react/icons/package-check';
export { default as ShippedIcon } from 'lucide-react/icons/truck';
export { default as DeliveredIcon } from 'lucide-react/icons/check';
export { default as DeliveryFailedIcon } from 'lucide-react/icons/package-open';
export { default as ReturnedIcon } from 'lucide-react/icons/undo-2';
export { default as CancelledIcon } from 'lucide-react/icons/ban';
// Payment status
export { default as CashIcon } from 'lucide-react/icons/banknote';
export { default as PaidIcon } from 'lucide-react/icons/credit-card';
export { default as PaymentFailedIcon } from 'lucide-react/icons/circle-x';
