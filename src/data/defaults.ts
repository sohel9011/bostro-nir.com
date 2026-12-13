import type { Banner, Category, SiteSettings } from '../types/store';
import { CATEGORY_IMAGE_DATA } from './categoryImages.ts';

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  brandNameBn: 'বস্ত্রনীড়',
  brandNameEn: 'Bostronir',
  taglineBn: 'প্রিমিয়াম কালেকশন',
  taglineEn: 'Premium Apparel',
  announcementBn: '৪০০০৳+ অর্ডারে সারাদেশে ফ্রি ডেলিভারি · ঢাকা ৭০৳ · ঢাকার বাইরে ১৩০৳',
  announcementEn: 'Free nationwide delivery on orders 4000৳+ · Dhaka 70৳ · Outside Dhaka 130৳',
  defaultLang: 'bn',
  primaryColor: '#111827',
  accentColor: '#B91C1C',
  logoDataUrl: 'https://i.imgur.com/s1kgEjy.png',
  whatsappNumber: '01604703820',
  facebookUrl: 'https://www.facebook.com/share/19BQVv6zUL/',
  youtubeUrl: 'https://www.youtube.com',
  tiktokUrl: 'https://www.tiktok.com',
  instagramUrl: 'https://www.instagram.com',
  bkashNumber: '01789637029',
  bkashType: 'Personal',
  nagadNumber: '01604703820',
  nagadType: 'Personal',
  rocketNumber: '01604703820',
  rocketType: 'Personal',
  bankEnabled: true,
  bankName: '',
  bankAccountName: '',
  bankAccountNumber: '',
  bankBranch: '',
  bankRouting: '',
  deliveryDhaka: 70,
  deliveryOutside: 130,
  freeDeliveryThreshold: 4000,
  steadfastRelayUrl: '',
  steadfastEnabled: true,
  highTrafficMode: true,
};

export const LEGACY_CATEGORY_IMAGES = new Set<string>([
  'https://i.imgur.com/63nBWSd.jpg',
  'https://imgur.com/63nBWSd.jpg',
  'https://i.imgur.com/UpxvTff.jpg',
  'https://imgur.com/UpxvTff',
  'https://i.imgur.com/riryl6a.jpg',
  'https://imgur.com/riryl6a.jpg',
  'https://i.imgur.com/Kmyx76W.jpg',
  'https://imgur.com/Kmyx76W.jpg',
  'https://i.imgur.com/dk1ZU5T.jpg',
  'https://imgur.com/dk1ZU5T.jpg',
  'https://i.imgur.com/xvoIUJh.jpg',
  'https://imgur.com/xvoIUJh.jpg',
]);

const LEGACY_BASE64_SIGNATURES: Array<{ len: number; tail: string }> = [
  { len: 23491, tail: '61B0xqa6ZpCJHzpIqj//2Q==' },
  { len: 26035, tail: 'eMTNF5cFJI4IH2r5v3wP/9k=' },
  { len: 26223, tail: 'ESzYqKJ75ZHUNbzIFUf/2Q==' },
  { len: 17511, tail: 'aLVj9qRsAkc4lwboDy2Qf//Z' },
  { len: 17603, tail: 'qjdR5iIT5aAJAQt8TACiP//Z' },
];

export function isLegacyCategoryImage(rawImg: string): boolean {
  const s = String(rawImg || '').trim();
  if (
    !s ||
    s.startsWith('/src/assets/') ||
    s.startsWith('/assets/categories/') ||
    s.startsWith('./assets/categories/') ||
    LEGACY_CATEGORY_IMAGES.has(s)
  ) {
    return true;
  }
  if (s.startsWith('data:image/jpeg;base64,')) {
    return LEGACY_BASE64_SIGNATURES.some((sig) => s.length === sig.len && s.endsWith(sig.tail));
  }
  return false;
}

export const DEFAULT_CATEGORIES: Category[] = [
  {
    id: 'cat-trouser',
    nameBn: 'ট্রাউজার',
    nameEn: 'Trousers',
    slug: 'trouser',
    image: CATEGORY_IMAGE_DATA.trouser,
    descriptionBn: 'প্রিমিয়াম স্ট্রেচ চিনো ও আধুনিক ফিট ট্রাউজার',
    descriptionEn: 'Tailored stretch chino & everyday joggers',
    sortOrder: 1,
    active: true,
  },
  {
    id: 'cat-three-quarter',
    nameBn: 'ত্রি-কোয়ার্টার',
    nameEn: 'Three-Quarter',
    slug: 'three-quarter',
    image: CATEGORY_IMAGE_DATA.threeQuarter,
    descriptionBn: 'কমফোর্ট ফিট ত্রি-কোয়ার্টার কার্গো ও অ্যাথলেটিক প্যান্ট',
    descriptionEn: 'Breathable 3/4 cargo & utility pants',
    sortOrder: 2,
    active: true,
  },
  {
    id: 'cat-two-quarter',
    nameBn: 'টু-কোয়ার্টার',
    nameEn: 'Two-Quarter',
    slug: 'two-quarter',
    image: CATEGORY_IMAGE_DATA.twoQuarter,
    descriptionBn: 'হালকা ও টেকসই সামার টু-কোয়ার্টার শর্টস',
    descriptionEn: 'Lightweight summer 2/4 athletic shorts',
    sortOrder: 3,
    active: true,
  },
  {
    id: 'cat-two-in-one',
    nameBn: 'টু-ইন-ওয়ান',
    nameEn: 'Two-in-One',
    slug: 'two-in-one',
    image: CATEGORY_IMAGE_DATA.twoInOne,
    descriptionBn: 'ম্যাচিং টি-শার্ট ও শর্টস টু-ইন-ওয়ান সেট',
    descriptionEn: 'Matching 2-in-1 activewear co-ord sets',
    sortOrder: 4,
    active: true,
  },
  {
    id: 'cat-jersey',
    nameBn: 'জার্সি',
    nameEn: 'Jersey',
    slug: 'jersey',
    image: CATEGORY_IMAGE_DATA.jersey,
    descriptionBn: 'ব্রিদেবল মেশ ও প্রিমিয়াম স্পোর্টস জার্সি',
    descriptionEn: 'Breathable performance knit sports jerseys',
    sortOrder: 5,
    active: true,
  },
  {
    id: 'cat-swiff-shirt',
    nameBn: 'সুইফ শার্ট',
    nameEn: 'Swiff Shirt',
    slug: 'swiff-shirt',
    image: CATEGORY_IMAGE_DATA.swiffShirt,
    descriptionBn: 'হেভিওয়েট কটন ফ্লিস সুইফ শার্ট কালেকশন',
    descriptionEn: 'Heavyweight cotton fleece swiff shirts',
    sortOrder: 6,
    active: true,
  },
];

export const DEFAULT_BANNERS: Banner[] = [
  {
    id: 'banner-1',
    titleBn: 'বস্ত্রনীড় প্রিমিয়াম কালেকশন',
    titleEn: 'Bostronir Premium Apparel',
    subtitleBn: 'দৈনন্দিন আরাম ও নিখুঁত ফিট — ট্রাউজার, জার্সি, সুইফ শার্ট এবং টু-ইন-ওয়ান সেট।',
    subtitleEn: 'Engineered comfort & modern silhouette across trousers, jerseys, swiff shirts, and 2-in-1 sets.',
    ctaTextBn: 'কালেকশন দেখুন',
    ctaTextEn: 'Explore Collection',
    ctaLink: '#catalog',
    image: 'https://i.imgur.com/ibQCEh2.jpg',
    sortOrder: 1,
    active: true,
  },
  {
    id: 'banner-2',
    titleBn: 'পারফরম্যান্স জার্সি ও টু-ইন-ওয়ান',
    titleEn: 'Performance Jersey & 2-in-1 Sets',
    subtitleBn: 'হালকা ব্রিদেবল ফেব্রিক ও আধুনিক ডিজাইন — ক্যাশ অন ডেলিভারিতে সারাদেশে।',
    subtitleEn: 'Breathable athletic weaves crafted for everyday movement with nationwide COD.',
    ctaTextBn: 'কালেকশন দেখুন',
    ctaTextEn: 'Explore Collection',
    ctaLink: '#catalog',
    image: 'https://i.imgur.com/UWbcD70.jpg',
    sortOrder: 2,
    active: true,
  },
  {
    id: 'banner-3',
    titleBn: 'এক্সক্লুসিভ ট্রেন্ডিং স্টাইল',
    titleEn: 'Exclusive Trending Styles',
    subtitleBn: '৪০০০৳+ অর্ডারে সারাদেশে ফ্রি ডেলিভারি — প্রিমিয়াম কোয়ালিটি ও দ্রুত ডেলিভারি।',
    subtitleEn: 'Free nationwide delivery on orders 4000৳+ — premium quality guaranteed.',
    ctaTextBn: 'কালেকশন দেখুন',
    ctaTextEn: 'Explore Collection',
    ctaLink: '#catalog',
    image: 'https://i.imgur.com/TWRSp2b.jpg',
    sortOrder: 3,
    active: true,
  },
];
