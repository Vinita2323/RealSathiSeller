// Adds the default customer FAQs that are missing from the database, and renames the
// old "ShippNex" brand in the original seed FAQs. FAQs added or edited by an admin are
// left as they are. Safe to run more than once.
//
// Usage (from the Backend folder): node src/scripts/addCustomerFaqs.js
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

import Faq from '../models/Faq.model.js';
import { CUSTOMER_FAQS } from '../controllers/faqController.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

// Original seed texts that still used the old brand name (exact match only).
const BRAND_FIXES = [
  {
    from: 'How do I place an order on ShippNex?',
    to: 'How do I place an order on Sathi Seller?',
    field: 'question',
  },
  {
    from: 'ShippNex supports credit/debit cards, UPI, net banking, wallet balances, and Cash on Delivery.',
    to: 'Sathi Seller supports credit/debit cards, UPI, net banking, wallet balances, and Cash on Delivery.',
    field: 'answer',
  },
];

const run = async () => {
  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI is not set in environment.');
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGODB_URI);

  let renamed = 0;
  for (const fix of BRAND_FIXES) {
    const res = await Faq.updateMany({ [fix.field]: fix.from }, { $set: { [fix.field]: fix.to } });
    renamed += res.modifiedCount;
  }

  let added = 0;
  for (const faq of CUSTOMER_FAQS) {
    const exists = await Faq.exists({ question: faq.question });
    if (!exists) {
      await Faq.create(faq);
      added += 1;
    }
  }

  console.log(`Customer FAQs added: ${added}, already present: ${CUSTOMER_FAQS.length - added}, brand names fixed: ${renamed}`);
  await mongoose.disconnect();
};

run().catch(async (err) => {
  console.error('Failed to add customer FAQs:', err.message);
  await mongoose.disconnect();
  process.exit(1);
});
