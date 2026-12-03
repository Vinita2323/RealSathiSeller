import mongoose from 'mongoose';
import Faq from '../models/Faq.model.js';

// In-memory cache for fast public FAQ delivery (5s short TTL for real-time responsiveness)
let cachedFaqs = null;
let lastFaqCacheTime = 0;
const FAQ_CACHE_TTL = 5 * 1000;

// Customer FAQs shown on the user app's FAQ page. Also used by scripts/addCustomerFaqs.js
// to add any missing ones to an existing database.
export const CUSTOMER_FAQS = [
  // Account
  { category: 'Customer', order: 1, question: 'How do I create an account or log in?', answer: 'Enter your mobile number on the login screen and tap continue. We will send a one-time password (OTP) by SMS. Enter it to log in. If you are new, your account is created automatically.' },
  { category: 'Customer', order: 2, question: 'I did not receive the OTP. What should I do?', answer: 'Check that your mobile number is correct and that you have network coverage, then wait a minute and tap Resend OTP. If it still does not arrive, try again after a few minutes or contact us through Help & Support.' },
  { category: 'Customer', order: 3, question: 'How do I update my name, email or saved addresses?', answer: 'Open Profile. Use Account Information to update your name and email, and Saved Addresses to add, edit or delete delivery addresses or choose a default address.' },
  // Ordering
  { category: 'Customer', order: 4, question: 'Why can I not see some products or shops?', answer: 'Products and shops depend on your delivery location. Make sure the address shown at the top of the home screen is correct. If you change your location, the shops that deliver to that area will be shown.' },
  { category: 'Customer', order: 5, question: 'How are delivery charges calculated?', answer: 'Delivery charges depend on the distance between the shop and your delivery address, and may be higher at busy times. The exact delivery charge is always shown at checkout before you pay.' },
  { category: 'Customer', order: 6, question: 'Can I order from more than one shop at the same time?', answer: 'Yes. You can add products from different shops to your cart and place them in one checkout. Each shop prepares its own items for delivery.' },
  // Payments and wallet
  { category: 'Customer', order: 7, question: 'Is it safe to pay online?', answer: 'Yes. Online payments are handled by our secure payment partner Razorpay. Sathi Seller never sees or stores your full card number, CVV or UPI PIN.' },
  { category: 'Customer', order: 8, question: 'My money was deducted but the order was not placed. What should I do?', answer: 'Do not pay again straight away. Sometimes a payment takes a few minutes to confirm. If the order does not appear in My Orders, the amount is usually returned automatically by your bank or payment app. If it is not returned within 5 to 7 working days, contact us through Help & Support with the payment details.' },
  { category: 'Customer', order: 9, question: 'What is the Sathi Seller wallet?', answer: 'The wallet holds money refunded to you by Sathi Seller. You can use your wallet balance to pay for future orders. Open Wallet from your Profile to see your balance and transactions.' },
  // Delivery
  { category: 'Customer', order: 10, question: 'Why do I need to share a delivery OTP?', answer: 'When the delivery captain arrives, you will see a delivery OTP for your order. Share it with the captain only after you have received your order. This confirms that the order reached the right person.' },
  { category: 'Customer', order: 11, question: 'What is Open Box delivery?', answer: 'For eligible orders, you can check your products at the door before accepting them. If a product is damaged or wrong, select it, choose a reason and hand it back to the captain. The refund for the returned products is processed after the return is confirmed.' },
  // Returns and refunds
  { category: 'Customer', order: 12, question: 'How do I return a product?', answer: 'Open the order in My Orders and choose the product you want to return. Select a reason and add photos if asked, then submit the request. Most products can be returned within 7 days of delivery, but some products have a different return window or cannot be returned. The return window is shown on the product.' },
  { category: 'Customer', order: 13, question: 'When will I get my refund?', answer: 'After your return is approved and the product is checked, the refund is sent to your Sathi Seller wallet or to your original payment method, as shown in your refund details. Refunds to the original payment method can take 5 to 7 working days to reach your account, depending on your bank.' },
  // Other services
  { category: 'Customer', order: 14, question: 'How do I book goods transport?', answer: 'Open the Transport section, enter your pickup and drop locations, choose a vehicle and describe the goods. You will see the fare before you confirm the booking, and you can track the booking after it is confirmed.' },
  { category: 'Customer', order: 15, question: 'How do I book a repair service?', answer: 'Open the Repair section, choose the type of item and the problem, then select a time and enter your address. You can follow the progress of the repair, including diagnosis and pickup or drop-off, from the repair tracking page.' },
  // Support
  { category: 'Customer', order: 16, question: 'How do I contact customer support?', answer: 'Open Profile and tap Help & Support to reach our support team. Please keep your order number ready so we can help you faster.' },
];

const DEFAULT_FAQS = [
  { category: 'General', question: 'How do I place an order on Sathi Seller?', answer: 'To place an order, browse products, add them to your cart, select your delivery address, and complete payment.' },
  { category: 'Customer', question: 'How can I track my shipment live?', answer: 'Go to your Orders section or enter your tracking ID on the Track Order page for real-time GPS tracking updates.' },
  { category: 'Seller', question: 'What is the settlement payout cycle for sellers?', answer: 'Payouts are automatically generated every Monday directly into your registered bank account.' },
  { category: 'Delivery Captain', question: 'How do I accept delivery requests?', answer: 'Toggle your status to Available in the Captain app to receive nearby instant delivery alerts.' },
  { category: 'General', question: 'What payment options are supported?', answer: 'Sathi Seller supports credit/debit cards, UPI, net banking, wallet balances, and Cash on Delivery.' },
  ...CUSTOMER_FAQS,
];

const seedDefaultFaqsIfEmpty = async () => {
  const count = await Faq.countDocuments();
  if (count === 0) {
    await Faq.insertMany(DEFAULT_FAQS);
  }
};

/**
 * @desc Get all active public FAQs
 * @route GET /api/faqs
 * @access Public
 */
export const getPublicFaqs = async (req, res) => {
  try {
    const now = Date.now();
    if (cachedFaqs && (now - lastFaqCacheTime < FAQ_CACHE_TTL)) {
      return res.status(200).json({ success: true, count: cachedFaqs.length, faqs: cachedFaqs });
    }

    await seedDefaultFaqsIfEmpty();
    const faqs = await Faq.find({ isActive: true }).sort({ order: 1, createdAt: 1 }).lean();
    
    cachedFaqs = faqs;
    lastFaqCacheTime = now;

    res.status(200).json({ success: true, count: faqs.length, faqs });
  } catch (error) {
    console.error('Error fetching public FAQs:', error);
    res.status(500).json({ success: false, message: 'Server error fetching FAQs' });
  }
};

/**
 * @desc Get all FAQs for Admin
 * @route GET /api/faqs/admin
 * @access Admin
 */
export const getAdminFaqs = async (req, res) => {
  try {
    await seedDefaultFaqsIfEmpty();
    const faqs = await Faq.find().sort({ order: 1, createdAt: -1 }).lean();
    res.status(200).json({ success: true, count: faqs.length, faqs });
  } catch (error) {
    console.error('Error fetching admin FAQs:', error);
    res.status(500).json({ success: false, message: 'Server error fetching FAQs' });
  }
};

/**
 * @desc Create new FAQ
 * @route POST /api/faqs
 * @access Admin
 */
export const createFaq = async (req, res) => {
  try {
    const { question, answer, category, order, isActive } = req.body;
    if (!question || !answer) {
      return res.status(400).json({ success: false, message: 'Question and answer are required' });
    }

    const faq = await Faq.create({
      question: question.trim(),
      answer: answer.trim(),
      category: category ? category.trim() : 'General',
      order: order !== undefined ? Number(order) : 0,
      isActive: isActive !== undefined ? Boolean(isActive) : true,
    });

    cachedFaqs = null; // Invalidate cache immediately
    lastFaqCacheTime = 0;

    res.status(201).json({ success: true, message: 'FAQ created successfully', faq });
  } catch (error) {
    console.error('Error creating FAQ:', error);
    res.status(500).json({ success: false, message: 'Server error creating FAQ' });
  }
};

/**
 * @desc Update FAQ
 * @route PUT /api/faqs/:id
 * @access Admin
 */
export const updateFaq = async (req, res) => {
  try {
    const { id } = req.params;
    const { question, answer, category, order, isActive } = req.body;

    let faq = null;
    if (mongoose.Types.ObjectId.isValid(id)) {
      faq = await Faq.findById(id);
    }
    if (!faq) {
      faq = await Faq.findOne({ $or: [{ _id: id }, { question: id }] });
    }

    if (!faq) {
      return res.status(404).json({ success: false, message: 'FAQ not found' });
    }

    if (question) faq.question = question.trim();
    if (answer) faq.answer = answer.trim();
    if (category) faq.category = category.trim();
    if (order !== undefined) faq.order = Number(order);
    if (isActive !== undefined) faq.isActive = Boolean(isActive);

    await faq.save();
    cachedFaqs = null; // Invalidate cache immediately
    lastFaqCacheTime = 0;

    res.status(200).json({ success: true, message: 'FAQ updated successfully', faq });
  } catch (error) {
    console.error('Error updating FAQ:', error);
    res.status(500).json({ success: false, message: 'Server error updating FAQ' });
  }
};

/**
 * @desc Delete FAQ
 * @route DELETE /api/faqs/:id
 * @access Admin
 */
export const deleteFaq = async (req, res) => {
  try {
    const { id } = req.params;
    let faq = null;
    
    if (mongoose.Types.ObjectId.isValid(id)) {
      faq = await Faq.findByIdAndDelete(id);
    }
    if (!faq) {
      faq = await Faq.findOneAndDelete({ $or: [{ _id: id }, { question: id }] });
    }

    if (!faq) {
      return res.status(404).json({ success: false, message: 'FAQ not found' });
    }

    cachedFaqs = null; // Invalidate cache immediately
    lastFaqCacheTime = 0;

    res.status(200).json({ success: true, message: 'FAQ deleted successfully' });
  } catch (error) {
    console.error('Error deleting FAQ:', error);
    res.status(500).json({ success: false, message: 'Server error deleting FAQ' });
  }
};
