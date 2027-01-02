import { CATEGORY_SLUGS, OFFER_TYPES } from '@cobuy/shared';

export const CATEGORY_TABS = [
  { slug: 'all', label: 'All' },
  { slug: CATEGORY_SLUGS.EYEWEAR, label: 'Eyewear' },
  { slug: CATEGORY_SLUGS.FASHION, label: 'Fashion' },
  { slug: CATEGORY_SLUGS.MOVIES, label: 'Movies' },
  { slug: CATEGORY_SLUGS.OTHERS, label: 'Others' },
];

export const PRIMARY_CATEGORY_CARDS = [
  {
    slug: CATEGORY_SLUGS.EYEWEAR,
    name: 'Eyewear',
    tagline: 'Lenskart-style 1+1 frames, sunglasses & computer glasses',
    items: ['Eyeglasses', 'Sunglasses', 'Computer Glasses', 'Frames', 'Lens Products'],
    badgeClass: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
    accentClass: 'from-indigo-500 to-blue-500',
    fulfillmentLabel: 'Combined / Individual Shipping',
    offerHighlights: ['1+1 Offers', 'Frame + Lens Pairing'],
  },
  {
    slug: CATEGORY_SLUGS.FASHION,
    name: 'Fashion',
    tagline: 'Clothing, shoes, bags & accessories with shared promo codes',
    items: ["Men's Clothing", "Women's Clothing", 'Shoes', 'Bags', 'Accessories'],
    badgeClass: 'bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-200',
    accentClass: 'from-purple-500 to-fuchsia-500',
    fulfillmentLabel: 'Product-level Shipping',
    offerHighlights: ['Buy 1 Get 1', 'Buy 2 Get 1', '% Discounts'],
  },
  {
    slug: CATEGORY_SLUGS.MOVIES,
    name: 'Movies',
    tagline: 'Cinema bookings, theater-specific promos & showtime pooling',
    items: ['Movie Tickets', 'Cinema Bookings', 'BOGO Tickets', 'Theater Promos'],
    badgeClass: 'bg-sky-50 text-sky-700 ring-sky-200',
    accentClass: 'from-blue-500 to-cyan-500',
    fulfillmentLabel: 'Digital Ticket Issuance',
    offerHighlights: ['BOGO Tickets', 'Showtime Pools'],
  },
  {
    slug: CATEGORY_SLUGS.OTHERS,
    name: 'Others',
    tagline: 'Any other eligible offer — dining, electronics, travel & more',
    items: ['Dining', 'Electronics', 'Travel', 'Subscriptions', 'Events'],
    badgeClass: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    accentClass: 'from-emerald-500 to-teal-500',
    fulfillmentLabel: 'Flexible Fulfillment',
    offerHighlights: ['Custom Splits', 'Shared Promos'],
  },
];

export const FUTURE_CATEGORIES = [
  { slug: CATEGORY_SLUGS.RESTAURANTS, name: 'Restaurants' },
  { slug: CATEGORY_SLUGS.ELECTRONICS, name: 'Electronics' },
  { slug: CATEGORY_SLUGS.TRAVEL, name: 'Travel' },
  { slug: CATEGORY_SLUGS.ENTERTAINMENT, name: 'Entertainment' },
];

export const OFFER_TYPE_OPTIONS = [
  { value: 'all', label: 'All Offers' },
  { value: OFFER_TYPES.ONE_PLUS_ONE, label: '1+1 Offer' },
  { value: OFFER_TYPES.BUY_1_GET_1, label: 'Buy 1 Get 1 (BOGO)' },
  { value: OFFER_TYPES.BUY_2_GET_1, label: 'Buy 2 Get 1' },
  { value: OFFER_TYPES.PERCENTAGE_DISCOUNT, label: 'Percentage Discount' },
  { value: OFFER_TYPES.FLAT_DISCOUNT, label: 'Flat Discount' },
  { value: OFFER_TYPES.THEATER_PROMO, label: 'Theater Promo' },
];

export const POPULAR_LOCATIONS = [
  'All Locations',
  'Hyderabad',
  'Bengaluru',
  'Mumbai',
  'Delhi NCR',
  'Chennai',
  'Pune',
];
