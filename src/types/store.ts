export type Language = 'bn' | 'en';

export type ProductSection =
  | 'new_arrivals'
  | 'best_sellers'
  | 'special'
  | 'featured'
  | 'trending'
  | 'discount_deals'
  | 'you_may_like';

export type PaymentMethod = 'cod' | 'bkash' | 'nagad' | 'rocket' | 'bank';

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'processing'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export interface SiteSettings {
  brandNameBn: string;
  brandNameEn: string;
  taglineBn: string;
  taglineEn: string;
  announcementBn: string;
  announcementEn: string;
  defaultLang: Language;
  primaryColor: string;
  accentColor: string;
  logoDataUrl: string;
  whatsappNumber: string;
  facebookUrl: string;
  youtubeUrl: string;
  tiktokUrl: string;
  instagramUrl: string;
  bkashNumber: string;
  bkashType: string;
  nagadNumber: string;
  nagadType: string;
  rocketNumber: string;
  rocketType: string;
  bankEnabled: boolean;
  bankName: string;
  bankAccountName: string;
  bankAccountNumber: string;
  bankBranch: string;
  bankRouting: string;
  deliveryDhaka: number;
  deliveryOutside: number;
  freeDeliveryThreshold: number;
  steadfastRelayUrl: string;
  steadfastEnabled: boolean;
  highTrafficMode: boolean;
  updatedAt?: string;
}

export interface Category {
  id: string;
  nameBn: string;
  nameEn: string;
  slug: string;
  image: string;
  descriptionBn: string;
  descriptionEn: string;
  sortOrder: number;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface Product {
  id: string;
  titleBn: string;
  titleEn: string;
  slug: string;
  categoryId: string;
  categoryNameBn: string;
  categoryNameEn: string;
  price: number;
  comparePrice: number;
  stock: number;
  sku: string;
  sizes: string[];
  colors: string[];
  images: string[];
  youtubeUrl: string;
  descriptionBn: string;
  descriptionEn: string;
  sections: ProductSection[];
  badgeText: string;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface Banner {
  id: string;
  titleBn: string;
  titleEn: string;
  subtitleBn: string;
  subtitleEn: string;
  ctaTextBn: string;
  ctaTextEn: string;
  ctaLink: string;
  image: string;
  sortOrder: number;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface Coupon {
  id: string;
  code: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  minOrder: number;
  maxDiscount: number;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface Review {
  id: string;
  productId: string;
  userId: string;
  customerName: string;
  rating: number;
  comment: string;
  approved: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface OrderItem {
  productId: string;
  titleBn: string;
  titleEn: string;
  image: string;
  price: number;
  quantity: number;
  size: string;
  color: string;
}

export interface Order {
  id: string;
  userId: string;
  customerName: string;
  phone: string;
  email: string;
  district: string;
  thana?: string;
  address: string;
  note: string;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  discount: number;
  couponCode: string;
  total: number;
  paymentMethod: PaymentMethod;
  trxId: string;
  status: OrderStatus;
  steadfastConsignmentId: string;
  steadfastTrackingCode: string;
  steadfastStatus: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerProfile {
  uid: string;
  name: string;
  email: string;
  phone: string;
  district: string;
  thana?: string;
  address: string;
  wishlist: string[];
  ordersCount?: number;
  totalSpent?: number;
  lastOrderAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface NewsletterSubscriber {
  id: string;
  email: string;
  createdAt: string;
}

export interface CartItem {
  key: string;
  productId: string;
  titleBn: string;
  titleEn: string;
  image: string;
  price: number;
  size: string;
  color: string;
  quantity: number;
  stock: number;
}

export interface PublicCatalogPayload {
  version: number;
  cloudVersion?: number;
  hydratedFromCloud: boolean;
  updatedAt: string;
  settings: SiteSettings;
  categories: Category[];
  banners: Banner[];
  products: Product[];
  reviews: Review[];
}
