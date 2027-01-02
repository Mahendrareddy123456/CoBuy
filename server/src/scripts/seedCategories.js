import { CATEGORY_SLUGS, FULFILLMENT_MODES } from '@cobuy/shared';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { Category } from '../models/index.js';

const PRIMARY_SEED = [
  {
    slug: CATEGORY_SLUGS.EYEWEAR,
    name: 'Eyewear',
    description: 'Eyeglasses, sunglasses, computer glasses, frames, lenses, and 1+1 offers.',
    icon: 'glasses',
    subcategories: ['Eyeglasses', 'Sunglasses', 'Computer Glasses', 'Frames', 'Lens Products'],
    fulfillmentMode: FULFILLMENT_MODES.SHIPPING,
    attributeSchemaKey: 'eyewear',
    displayOrder: 1,
    isActive: true,
  },
  {
    slug: CATEGORY_SLUGS.FASHION,
    name: 'Fashion',
    description: "Men's clothing, women's clothing, shoes, bags, accessories, BOGO, and B2G1.",
    icon: 'shirt',
    subcategories: ["Men's Clothing", "Women's Clothing", 'Shoes', 'Bags', 'Accessories'],
    fulfillmentMode: FULFILLMENT_MODES.SHIPPING,
    attributeSchemaKey: 'fashion',
    displayOrder: 2,
    isActive: true,
  },
  {
    slug: CATEGORY_SLUGS.MOVIES,
    name: 'Movies',
    description: 'Movie tickets, cinema bookings, BOGO tickets, and theater showtime pools.',
    icon: 'film',
    subcategories: ['Movie Tickets', 'Cinema Bookings', 'BOGO Tickets', 'Theater Promos'],
    fulfillmentMode: FULFILLMENT_MODES.DIGITAL_TICKET,
    attributeSchemaKey: 'movies',
    displayOrder: 3,
    isActive: true,
  },
  {
    slug: CATEGORY_SLUGS.OTHERS,
    name: 'Others',
    description: 'General group-buying splits across dining, electronics, travel, subscriptions, and more.',
    icon: 'tag',
    subcategories: ['Dining', 'Electronics', 'Travel', 'Subscriptions', 'Events'],
    fulfillmentMode: FULFILLMENT_MODES.SHIPPING,
    attributeSchemaKey: 'others',
    displayOrder: 4,
    isActive: true,
  },
];

async function seedCategories() {
  const connected = await connectDatabase();
  if (!connected) {
    throw new Error('MONGODB_URI must be configured before running seed:categories');
  }

  for (const cat of PRIMARY_SEED) {
    await Category.updateOne({ slug: cat.slug }, { $set: cat }, { upsert: true });
    console.log(`Upserted category: ${cat.slug}`);
  }

  await disconnectDatabase();
}

seedCategories().catch(async (err) => {
  console.error(err.message);
  await disconnectDatabase().catch(() => {});
  process.exit(1);
});
