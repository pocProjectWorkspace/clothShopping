import type { MarketCode } from '../types.js';
import { markets } from '../markets.js';

/**
 * Legal documents per market (T6.9b). One English set per market; the privacy policy's version
 * is what consent records are stamped with, so bump it whenever the policy's meaning changes.
 * The wording is a starting point: docs/01 1.5 has each market's advisors review it before launch.
 */
export const LEGAL_DOCUMENTS = ['privacy', 'terms', 'returns'] as const;
export type LegalDocumentKind = (typeof LEGAL_DOCUMENTS)[number];

export interface LegalSection {
  heading: string;
  paragraphs: string[];
}

export interface LegalDocument {
  kind: LegalDocumentKind;
  title: string;
  /** ISO date of the version in force. */
  version: string;
  sections: LegalSection[];
}

export const CONSENT_PURPOSES = ['marketing', 'analytics'] as const;
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];

const BRAND = 'kapda';

interface MarketLegalFacts {
  law: string;
  lawShort: string;
  regulator: string;
  tax: string;
  taxNote: string;
  entity: string;
  jurisdiction: string;
  dataRegion: string;
  supportEmail: string;
  codNote: string;
}

const FACTS: Record<MarketCode, MarketLegalFacts> = {
  IN: {
    law: 'the Digital Personal Data Protection Act, 2023',
    lawShort: 'the DPDP Act',
    regulator: 'the Data Protection Board of India',
    tax: 'GST',
    taxNote:
      'Prices on the India site include GST at the rate that applies to apparel (5% up to Rs 1,000 per piece and 12% above), and your invoice shows the tax charged.',
    entity: `${BRAND} (India)`,
    jurisdiction: 'the courts of Bengaluru, Karnataka, India',
    dataRegion: 'India (AWS Mumbai region)',
    supportEmail: 'care@kapda.in',
    codNote:
      'Cash on delivery is available for orders up to Rs 10,000 at serviceable PIN codes; the courier collects the exact amount at the door.',
  },
  AE: {
    law: 'the UAE Federal Decree-Law No. 45 of 2021 on the Protection of Personal Data (the Personal Data Protection Law)',
    lawShort: 'the PDPL',
    regulator: 'the UAE Data Office',
    tax: 'VAT',
    taxNote:
      'Prices on the UAE site include VAT at 5%, and your tax invoice shows the amount charged.',
    entity: `${BRAND} (UAE)`,
    jurisdiction: 'the courts of Dubai, United Arab Emirates',
    dataRegion: 'the United Arab Emirates (AWS UAE region)',
    supportEmail: 'care@kapda.ae',
    codNote:
      'Cash on delivery is available for orders up to AED 1,000; the courier collects the exact amount at the door.',
  },
};

const VERSION = '2026-12-27';

function privacy(market: MarketCode): LegalDocument {
  const f = FACTS[market];
  return {
    kind: 'privacy',
    title: 'Privacy policy',
    version: VERSION,
    sections: [
      {
        heading: 'Who we are',
        paragraphs: [
          `${f.entity} runs this store and is the data fiduciary (controller) for the personal data you give us. This policy explains what we collect, why, and the rights you have under ${f.law}.`,
        ],
      },
      {
        heading: 'What we collect',
        paragraphs: [
          'Your mobile number (used to sign you in with a one-time code), the name and delivery addresses you save, your orders, returns and refunds, the items in your bag and wishlist, and the messages we send you about your orders.',
          'We never see or store your card or UPI details. Payments are taken by our payment gateway on its own pages.',
        ],
      },
      {
        heading: 'Why we use it',
        paragraphs: [
          'To take, deliver and support your orders, to issue invoices and process returns and refunds, to keep the store secure and to meet our legal duties, including tax law. These uses are needed to serve you and do not need separate consent.',
          'With your consent only: to send you offers by SMS, WhatsApp, email or push notification (marketing), and to measure how the site is used (analytics). You can give or withdraw either consent at any time from your account page or the cookie banner, and withdrawing is as easy as giving.',
        ],
      },
      {
        heading: 'Where your data lives',
        paragraphs: [
          `Your personal data is stored and processed in ${f.dataRegion}. The other market's store runs separately and does not receive your personal data.`,
          'Our couriers, payment gateway and messaging providers receive only what they need to deliver, charge or message you, under contracts that bind them to this policy.',
        ],
      },
      {
        heading: 'How long we keep it',
        paragraphs: [
          'Order and invoice records are kept for as long as tax law requires. Everything else is deleted or anonymised when you delete your account, and sign-in sessions expire after 30 days of inactivity.',
        ],
      },
      {
        heading: 'Your rights',
        paragraphs: [
          `Under ${f.lawShort} you can ask for a copy of your personal data, have it corrected, have it erased, and withdraw any consent. "Download my data" and "Delete my account" on your account page do the first and third immediately; for the rest write to ${f.supportEmail}. If you are not satisfied with our answer you may approach ${f.regulator}.`,
          'You may nominate someone to exercise these rights for you if you are unable to.',
        ],
      },
      {
        heading: 'Cookies',
        paragraphs: [
          'We use only the cookies the site needs to work: one that keeps you signed in and one that remembers your cookie choice. Analytics cookies are set only if you allow them in the banner.',
        ],
      },
      {
        heading: 'Changes',
        paragraphs: [
          `This is version ${VERSION} of the policy. When it changes in a way that matters we will tell you on the site and ask again for any consent that the change affects.`,
        ],
      },
    ],
  };
}

function terms(market: MarketCode): LegalDocument {
  const f = FACTS[market];
  const m = markets[market];
  return {
    kind: 'terms',
    title: 'Terms of sale',
    version: VERSION,
    sections: [
      {
        heading: 'Who you buy from',
        paragraphs: [
          `Every product on this site is sold by ${f.entity}. These terms govern each order you place; by placing an order you accept them along with the returns policy and the privacy policy.`,
        ],
      },
      {
        heading: 'Prices and tax',
        paragraphs: [
          `${f.taxNote} The price shown when you place the order is the price you pay; delivery is free above the threshold shown in your bag and otherwise charged at the rate shown at checkout.`,
        ],
      },
      {
        heading: 'Orders and payment',
        paragraphs: [
          'An order is accepted when we confirm it on screen and by message. You may pay online through our payment gateway or, where offered, by cash on delivery.',
          f.codNote,
          'An online payment not completed within 30 minutes releases the items back to stock and the order is cancelled.',
        ],
      },
      {
        heading: 'Delivery',
        paragraphs: [
          `We deliver within ${m.deliveryDays.min} to ${m.deliveryDays.max} working days to the addresses we serve. You will receive a tracking link; if a parcel cannot be delivered after repeated attempts it returns to us and we refund any amount paid.`,
        ],
      },
      {
        heading: 'Cancellation',
        paragraphs: [
          'You may cancel an order from your account at any time before it is dispatched, and any amount paid is refunded to the original method.',
        ],
      },
      {
        heading: 'Returns and refunds',
        paragraphs: [
          `Returns are governed by our returns policy: ${m.returnWindowDays} days from delivery, unworn and with tags. Refunds go back to the method you paid with, or to a credit note where you choose one.`,
        ],
      },
      {
        heading: 'Liability and law',
        paragraphs: [
          'Nothing in these terms limits rights you have under consumer protection law. Our liability for an order is limited to the amount you paid for it.',
          `These terms are governed by the laws that apply in this market and disputes go to ${f.jurisdiction}. Questions go to ${f.supportEmail}.`,
        ],
      },
    ],
  };
}

function returns(market: MarketCode): LegalDocument {
  const f = FACTS[market];
  const m = markets[market];
  return {
    kind: 'returns',
    title: 'Returns policy',
    version: VERSION,
    sections: [
      {
        heading: 'The window',
        paragraphs: [
          `You can ask to return any item within ${m.returnWindowDays} days of delivery from the order page in your account. Items must be unworn, unwashed and carry their original tags.`,
        ],
      },
      {
        heading: 'How a return works',
        paragraphs: [
          'Tell us the reason and add a photo if something arrived damaged or wrong. Once approved, our courier picks the parcel up from your address; you need not post anything.',
          'When the parcel reaches our warehouse we check it and settle within 2 working days.',
        ],
      },
      {
        heading: 'Refunds',
        paragraphs: [
          `Refunds go back to the method you paid with, or to a credit note you can spend on this site. Cash-on-delivery orders are refunded to a bank account or credit note. ${f.tax} is refunded with the item price.`,
          'Banks and card networks usually take 5 to 7 working days to show the refund.',
        ],
      },
      {
        heading: 'Exchanges',
        paragraphs: [
          'Where you asked for another size or colour and it is in stock, we send the replacement once the return is approved, at no delivery charge.',
        ],
      },
      {
        heading: 'What we cannot take back',
        paragraphs: [
          'Items marked final sale, items without tags or showing wear, and anything returned after the window. Hygiene-sealed items can only be returned sealed.',
        ],
      },
    ],
  };
}

export function legalDocument(market: MarketCode, kind: LegalDocumentKind): LegalDocument {
  if (kind === 'privacy') return privacy(market);
  if (kind === 'terms') return terms(market);
  return returns(market);
}

/** The privacy policy version consent records carry. */
export function privacyPolicyVersion(market: MarketCode): string {
  return privacy(market).version;
}
