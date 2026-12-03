import Policy from '../models/Policy.model.js';

// Default policies seed data
const DEFAULT_POLICIES = [
  // 1. User Terms of Service
  {
    target: 'user',
    type: 'terms',
    title: 'Customer Terms of Service',
    version: 'v1.0',
    effectiveDate: 'September 1, 2026',
    sections: [
      {
        heading: '1. Account & Registration',
        body: 'By browsing or placing orders on Sathi Seller, you agree to these Terms and are responsible for keeping your login credentials secure.'
      },
      {
        heading: '2. Pricing & Payments',
        body: 'Prices include applicable taxes. We accept UPI, Cards, Netbanking via Razorpay, and Cash on Delivery (COD).'
      },
      {
        heading: '3. Delivery & Tracking',
        body: 'Orders are delivered by verified captains. Real-time live route tracking is available directly from your order dashboard.'
      },
      {
        heading: '4. Cancellations & Returns',
        body: 'Orders can be cancelled before dispatch. For damaged or incorrect items, initiate return requests within 24 hours of delivery.'
      },
      {
        heading: '5. Platform Support & Safety',
        body: 'Sathi Seller facilitates verified merchant transactions and express delivery with dedicated customer care support.'
      }
    ]
  },
  // 2. User Privacy Policy
  {
    target: 'user',
    type: 'privacy',
    title: 'Customer Privacy Policy',
    version: 'v2.0',
    effectiveDate: 'December 3, 2026',
    sections: [
      {
        heading: '1. Introduction',
        body: 'This Privacy Policy explains how Sathi Seller collects, uses, shares and protects your personal information when you use our app and website to shop from local sellers, book transport, book repair services and track deliveries. By creating an account or using our services, you agree to the practices described here.'
      },
      {
        heading: '2. Information You Give Us',
        body: '• Account details: your name, mobile number and, if you choose to add them, your email address and date of birth.\n• Delivery addresses: house or flat number, street, landmark, city, pincode and the address label you choose (Home, Office or Other).\n• Order details: products, quantities, cart and wishlist items, delivery instructions and order history.\n• Service bookings: details you enter for transport and repair bookings, such as pickup and drop locations and a description of the problem.\n• Returns and Open Box checks: photos and reasons you submit when you return an item or report a problem at delivery.\n• Feedback and support: ratings, reviews and messages you send to our support team.'
      },
      {
        heading: '3. Information Collected Automatically',
        body: '• Location: with your permission, we use your device location to detect your delivery address, show nearby sellers and calculate delivery charges. You can turn location access off in your device settings and enter your address manually.\n• Device and app information: a notification token so we can send order updates, plus basic technical details such as device type and app version.\n• Usage information: pages you open and actions you take in the app, used to fix problems and improve the service.\n• Local storage: we save small pieces of data on your device, such as your login session and selected address, so you stay signed in.'
      },
      {
        heading: '4. Payment Information',
        body: 'Online payments by UPI, card and net banking are processed by our payment partner Razorpay. We do not store your full card number, CVV, UPI PIN or net banking password. We only keep payment references, amounts and status so we can confirm orders, issue refunds and keep financial records. Your Sathi Seller wallet balance and its transactions are stored in your account.'
      },
      {
        heading: '5. How We Use Your Information',
        body: '• To create and secure your account, including OTP verification of your mobile number.\n• To accept, process and deliver your orders, transport bookings and repair bookings.\n• To assign a seller and a delivery captain and show you live order tracking.\n• To process payments, refunds, wallet credits and returns.\n• To send order updates by app notification and SMS.\n• To answer your questions and resolve complaints.\n• To detect and prevent fraud, misuse and security incidents.\n• To improve our app, services and delivery coverage.\n• To meet our legal, tax and regulatory obligations.'
      },
      {
        heading: '6. Who We Share Your Information With',
        body: 'We share only what each party needs to do its job:\n• Sellers receive your name, order items and delivery details so they can pack your order.\n• Delivery captains receive your name, phone number and delivery address so they can deliver your order.\n• Repair technicians and drivers receive the booking details needed to complete your service.\n• Service providers that help us run the platform, such as Razorpay (payments), Google Maps (maps and location), Firebase (notifications), our SMS provider (OTP and alerts) and our cloud hosting and image storage providers. They may use your data only to provide their service to us.\n• Government or law enforcement authorities, when required by law or to protect the rights and safety of our users.\nWe do not sell your personal information or share it with advertisers.'
      },
      {
        heading: '7. Data Security',
        body: 'We use reasonable technical and organisational measures to protect your information, including secure (HTTPS) connections, restricted access for our staff and secure handling of login sessions. No system is completely secure, so please keep your phone and OTP private and never share your OTP with anyone, including people who claim to be from Sathi Seller.'
      },
      {
        heading: '8. How Long We Keep Your Data',
        body: 'We keep your account information for as long as your account is active. Order, payment and invoice records may be kept for longer where the law requires it, for example for tax and accounting purposes, or to resolve disputes and prevent fraud. When information is no longer needed, we delete or anonymise it.'
      },
      {
        heading: '9. Your Rights and Choices',
        body: '• Access and correct: view and update your name, email and saved addresses from your profile.\n• Location: turn location access on or off at any time in your device settings.\n• Notifications: turn app notifications off in your device settings. We may still send messages that are essential to your orders.\n• Delete your account: contact our support team to request deletion of your account. We will delete your personal information except records we must keep by law.\n• Withdraw consent and raise grievances: you can withdraw consent or raise a privacy complaint through Help & Support. Withdrawing consent may mean we can no longer provide some services.'
      },
      {
        heading: '10. Children',
        body: 'Our services are intended for people aged 18 and over. We do not knowingly collect personal information from children. If you believe a child has given us personal information, please contact us and we will delete it.'
      },
      {
        heading: '11. Changes to This Policy',
        body: 'We may update this Privacy Policy from time to time. When we do, we will update the version and effective date shown on this page, and for important changes we will notify you in the app. Continuing to use Sathi Seller after an update means you accept the updated policy.'
      },
      {
        heading: '12. Contact Us',
        body: 'If you have questions about this Privacy Policy or how your information is handled, please contact us through Help & Support in the app. We will respond to your request as soon as possible.'
      }
    ]
  },
  // 3. Seller Terms of Service
  {
    target: 'seller',
    type: 'terms',
    title: 'Seller & Merchant Terms of Service',
    version: 'v1.0',
    effectiveDate: 'September 1, 2026',
    sections: [
      {
        heading: '1. Merchant Onboarding & Verification',
        body: 'All sellers registering on Sathi Seller must provide valid business details, GSTIN (where applicable), bank account details, and proof of identity. Approval is granted upon verification by the Sathi Seller administration.'
      },
      {
        heading: '2. Product Listings & Quality Standards',
        body: 'Sellers are solely responsible for ensuring accurate product titles, descriptions, pricing, MRP, expiry dates, and genuine stock levels. Sale of prohibited, counterfeit, or expired goods will result in immediate suspension.'
      },
      {
        heading: '3. Order Fulfillment & Packaging SLA',
        body: 'Merchants must accept and package incoming orders within the specified Service Level Agreement (SLA) time window. Orders must be securely packed and handed over to the assigned Sathi Seller delivery captain upon OTP/handover verification.'
      },
      {
        heading: '4. Commissions, Payouts & Settlement',
        body: 'Sathi Seller deducts the agreed platform commission percentage on completed orders. Net seller payouts are settled directly to the registered bank account according to the scheduled payout cycle after deducting returns and cancellations.'
      },
      {
        heading: '5. Account Suspension & Termination',
        body: 'Sathi Seller reserves the right to suspend or permanently terminate seller accounts that repeatedly violate quality guidelines, indulge in fraudulent orders, or fail to honor customer return requests.'
      }
    ]
  },
  // 4. Seller Privacy Policy
  {
    target: 'seller',
    type: 'privacy',
    title: 'Seller Privacy & Data Policy',
    version: 'v1.0',
    effectiveDate: 'September 1, 2026',
    sections: [
      {
        heading: '1. Merchant Information Collection',
        body: 'We collect your business name, proprietor identity, contact phone, store address, GST registration certificate, cancelled cheque / bank passbook photo, and banking information for vendor onboarding and payouts.'
      },
      {
        heading: '2. Use of Business & Store Data',
        body: 'Store information is displayed to buyers in our multi-vendor marketplace. Financial and KYC documents are strictly stored in encrypted storage and accessible only to authorized compliance administrators.'
      },
      {
        heading: '3. Confidentiality of Customer Information',
        body: 'Sellers receive customer names and delivery instructions solely for the purpose of packing and dispatching orders. Sellers agree not to harvest, export, or misuse customer information for external marketing.'
      }
    ]
  },
  // 5. Captain Terms of Service
  {
    target: 'captain',
    type: 'terms',
    title: 'Captain Terms of Service',
    version: 'v1.0',
    effectiveDate: 'September 1, 2026',
    sections: [
      {
        heading: '1. Onboarding & Verification',
        body: 'Captains must possess a valid Driving License, vehicle RC, insurance, Aadhaar card, and pass live selfie verification.'
      },
      {
        heading: '2. Delivery & OTP Verification',
        body: 'Handle packages with care. Always verify the 4-digit Delivery OTP from the customer before completing an order.'
      },
      {
        heading: '3. Cash Collection (COD)',
        body: 'Collect the exact cash amount for COD orders and deposit cash collections to Sathi Seller as per daily settlement rules.'
      },
      {
        heading: '4. Earnings & Payouts',
        body: 'Per-order payouts, distance surcharges, and incentives are credited instantly to your Captain Wallet and withdrawable to your bank.'
      },
      {
        heading: '5. Zero Tolerance Policy',
        body: 'Strict adherence to traffic safety. Misbehavior, theft, or fake GPS spoofing results in permanent blacklisting.'
      }
    ]
  },
  // 6. Captain Privacy Policy
  {
    target: 'captain',
    type: 'privacy',
    title: 'Captain Privacy Policy',
    version: 'v2.0',
    effectiveDate: 'December 3, 2026',
    sections: [
      {
        heading: '1. Introduction',
        body: 'This Privacy Policy explains how Sathi Seller collects, uses, shares and protects the personal information of delivery and transport partners ("Captains") who register on and use the Sathi Seller Captain app. By registering as a Captain, you agree to the practices described here.'
      },
      {
        heading: '2. Personal and Contact Details',
        body: '• Your name, mobile number, alternate number, email address, date of birth and father\'s name.\n• Your current and permanent address, city, state and pincode.\n• An emergency contact number.\n• A profile photo, used to verify your identity and shown to customers at delivery.'
      },
      {
        heading: '3. Identity and Vehicle Documents',
        body: '• Identity documents: Aadhaar card (front and back) and PAN card, with their numbers.\n• Vehicle documents: driving licence, registration certificate (RC), insurance, PUC certificate and, where they apply to your vehicle, permit, fitness certificate, road tax and Form 21, with their numbers and validity dates.\nWe use these documents to verify your identity and eligibility, check that your vehicle may legally be used for deliveries, prevent fraud and meet legal requirements.'
      },
      {
        heading: '4. Bank and Payment Information',
        body: 'We collect your bank name, account holder name, account number, IFSC code, UPI ID and a bank passbook or cancelled cheque photo so we can pay your earnings and process withdrawals. Registration fees and membership payments made online are processed by our payment partner Razorpay. We do not store your card number, CVV or UPI PIN.'
      },
      {
        heading: '5. Location and GPS Tracking',
        body: 'While you are Online and during an active delivery or ride, we collect your real-time GPS location. We use it to offer you nearby jobs, calculate distance and earnings, show customers and sellers where their order is, and help with safety and dispute resolution. When you go Offline, we stop collecting your location for job assignment. You can control location permission in your device settings, but you cannot receive or complete jobs without it.'
      },
      {
        heading: '6. Work and Activity Information',
        body: '• Jobs offered, accepted and completed, including pickup and delivery times and routes.\n• Delivery OTP checks, Open Box inspections and photos taken at pickup or delivery.\n• Cash collected for Cash on Delivery orders and your cash settlements.\n• Earnings, incentives, wallet transactions, withdrawals and membership details.\n• Ratings and feedback from customers, and messages with our support team.\n• A notification token and basic device details, used to send you job alerts.'
      },
      {
        heading: '7. How We Use Your Information',
        body: '• To verify your registration and activate your account.\n• To offer you jobs and let you complete deliveries and rides.\n• To calculate and pay your earnings and manage COD cash settlement.\n• To send job alerts and account updates by notification and SMS.\n• To keep customers, sellers and Captains safe, and to investigate complaints, accidents and fraud.\n• To improve job assignment, routes and our services.\n• To meet our legal, tax and regulatory obligations.'
      },
      {
        heading: '8. Who We Share Your Information With',
        body: '• Customers see your name, profile photo, vehicle details and contact number, and your live location during their delivery or ride.\n• Sellers see your name and vehicle details so they can hand over the right order.\n• Service providers that help us run the platform, such as Razorpay (payments), Google Maps (maps and location), Firebase (notifications), our SMS provider and our cloud hosting and document storage providers.\n• Government, police or other authorities when the law requires it, or to protect the safety of users.\nYour Aadhaar, PAN and bank details are never shown to customers or sellers. We do not sell your personal information.'
      },
      {
        heading: '9. Data Security',
        body: 'We use reasonable technical and organisational measures to protect your information, including secure (HTTPS) connections and limiting access to your documents and bank details to authorised staff who need them for verification and payouts. No system is completely secure, so please keep your login details and OTPs private.'
      },
      {
        heading: '10. How Long We Keep Your Data',
        body: 'We keep your information while your account is active. Records of deliveries, payments and cash settlements may be kept for longer where the law requires it, for example for tax and accounting purposes, or to resolve disputes, complaints and safety incidents.'
      },
      {
        heading: '11. Your Rights and Choices',
        body: '• View and request changes to your profile, vehicle and bank details from your Captain profile. Some changes need to be approved again before they apply.\n• Go Offline at any time to stop receiving jobs and stop location collection for job assignment.\n• Delete your account from your Captain profile. This is possible once you have no delivery or ride in progress. Records that we must keep by law are retained.\n• Raise a privacy question or complaint through Help & Support in the app.'
      },
      {
        heading: '12. Changes to This Policy',
        body: 'We may update this Privacy Policy from time to time. When we do, we will update the version and effective date shown on this page, and for important changes we will notify you in the app. Continuing to use the Captain app after an update means you accept the updated policy.'
      },
      {
        heading: '13. Contact Us',
        body: 'If you have questions about this Privacy Policy or how your information is handled, please contact us through Help & Support in the Captain app.'
      }
    ]
  }
];

// Older default texts that were saved to the database. A saved policy that still has exactly
// these headings was never edited by an admin, so it is safe to replace with the newer default.
const SUPERSEDED_DEFAULT_HEADINGS = {
  'user:privacy': [
    '1. Information We Collect',
    '2. How We Use Information',
    '3. Data Sharing & Disclosure',
    '4. Data Security',
  ],
  'captain:privacy': [
    '1. Location & GPS Tracking',
    '2. Verification Documents',
    '3. Data Security & Privacy',
  ],
};

// Replaces an untouched old default with the current default; admin-edited policies are left alone.
const upgradeSupersededDefault = async (policy) => {
  const oldHeadings = SUPERSEDED_DEFAULT_HEADINGS[`${policy.target}:${policy.type}`];
  if (!oldHeadings) return policy;
  const headings = (policy.sections || []).map((s) => s.heading);
  const untouched = policy.version === 'v1.0'
    && headings.length === oldHeadings.length
    && headings.every((h, i) => h === oldHeadings[i]);
  if (!untouched) return policy;

  const def = DEFAULT_POLICIES.find((p) => p.target === policy.target && p.type === policy.type);
  policy.title = def.title;
  policy.version = def.version;
  policy.effectiveDate = def.effectiveDate;
  policy.sections = def.sections;
  await policy.save();
  console.log(`[PolicySeeder] Updated default policy: ${policy.target} - ${policy.type} to ${def.version}`);
  return policy;
};

// Helper: Ensure defaults exist in DB
export const ensureDefaultPolicies = async () => {
  try {
    for (const policyData of DEFAULT_POLICIES) {
      const existing = await Policy.findOne({ target: policyData.target, type: policyData.type });
      if (!existing) {
        await Policy.create(policyData);
        console.log(`[PolicySeeder] Seeded default policy: ${policyData.target} - ${policyData.type}`);
      } else {
        await upgradeSupersededDefault(existing);
      }
    }
  } catch (err) {
    console.warn('[PolicySeeder Error]', err.message);
  }
};

// @desc    Get all policies or filter by target/type
// @route   GET /api/policies
// @access  Public
export const getPolicies = async (req, res, next) => {
  try {
    await ensureDefaultPolicies();

    const { target, type } = req.query;
    const filter = {};
    if (target) filter.target = target.toLowerCase();
    if (type) filter.type = type.toLowerCase();

    const policies = await Policy.find(filter).sort({ target: 1, type: 1 });

    res.status(200).json({
      success: true,
      count: policies.length,
      policies,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single policy by target and type (e.g. user/terms)
// @route   GET /api/policies/:target/:type
// @access  Public
export const getPolicyByTargetAndType = async (req, res, next) => {
  try {
    const { target, type } = req.params;
    let policy = await Policy.findOne({
      target: target.toLowerCase(),
      type: type.toLowerCase(),
    });

    if (!policy) {
      // Find fallback from default policies
      const def = DEFAULT_POLICIES.find(
        (p) => p.target === target.toLowerCase() && p.type === type.toLowerCase()
      );
      if (def) {
        policy = await Policy.create(def);
      } else {
        return res.status(404).json({
          success: false,
          message: `Policy not found for ${target} - ${type}`,
        });
      }
    } else {
      policy = await upgradeSupersededDefault(policy);
    }

    res.status(200).json({
      success: true,
      policy,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create or update policy
// @route   POST /api/policies
// @access  Private/Admin
export const saveOrUpdatePolicy = async (req, res, next) => {
  try {
    const { target, type, title, version, effectiveDate, sections, published } = req.body;

    if (!target || !type || !title) {
      return res.status(400).json({
        success: false,
        message: 'Target, Type, and Title are required fields.',
      });
    }

    const cleanTarget = target.toLowerCase();
    const cleanType = type.toLowerCase();

    let policy = await Policy.findOne({ target: cleanTarget, type: cleanType });

    if (policy) {
      policy.title = title;
      if (version) policy.version = version;
      if (effectiveDate) policy.effectiveDate = effectiveDate;
      if (Array.isArray(sections)) policy.sections = sections;
      if (published !== undefined) policy.published = published;
      policy.updatedBy = req.user?.name || req.user?.email || 'Admin';

      await policy.save();

      return res.status(200).json({
        success: true,
        message: `${title} updated successfully!`,
        policy,
      });
    } else {
      policy = await Policy.create({
        target: cleanTarget,
        type: cleanType,
        title,
        version: version || 'v1.0',
        effectiveDate: effectiveDate || new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
        sections: Array.isArray(sections) ? sections : [],
        published: published !== undefined ? published : true,
        updatedBy: req.user?.name || req.user?.email || 'Admin',
      });

      return res.status(201).json({
        success: true,
        message: `${title} created successfully!`,
        policy,
      });
    }
  } catch (error) {
    next(error);
  }
};

// @desc    Delete custom policy
// @route   DELETE /api/policies/:id
// @access  Private/Admin
export const deletePolicy = async (req, res, next) => {
  try {
    const { id } = req.params;
    const policy = await Policy.findByIdAndDelete(id);

    if (!policy) {
      return res.status(404).json({ success: false, message: 'Policy not found' });
    }

    res.status(200).json({
      success: true,
      message: 'Policy deleted successfully',
    });
  } catch (error) {
    next(error);
  }
};
