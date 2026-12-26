import {
  ActionStatus,
  ActionType,
  CaseSeverity,
  CaseStatus,
  ContactMethod,
  IndicatorType,
  RiskLevel,
} from '../../common/enums';

/*
 * SYNTHETIC DATA ONLY. Phone numbers use the 555 block, IBANs contain "SYNT",
 * and every domain ends in .example - none of it belongs to a real person.
 */

/** The first one is the default department (the migration creates it on an existing database). */
export const DEPARTMENTS = [
  {
    name: 'General Fraud Desk',
    isDefault: true,
    description:
      'Default department. Receives every report whose scam type has no department of its own.',
  },
  {
    name: 'Phishing and Website Fraud',
    isDefault: false,
    description: 'Fake online stores, phishing links and stolen one-time codes.',
  },
  {
    name: 'Other / Not sure',
    isDefault: false,
    isOther: true,
    description:
      'For reports that fit no department. A department head reads each one and sends it to the right team.',
  },
  {
    name: 'Banking Fraud',
    isDefault: false,
    description: 'Stolen card details, fake bank pages and transfers the victim did not make.',
  },
  {
    name: 'Digital Wallet Fraud',
    isDefault: false,
    description: 'Mobile wallets that were emptied or used to collect money from victims.',
  },
  {
    name: 'Social Media Scams',
    isDefault: false,
    description: 'Fake or hacked accounts, romance scams and other fraud through social networks.',
  },
  {
    name: 'Identity Theft',
    isDefault: false,
    description: 'Loans, SIM cards or accounts opened with the documents of somebody else.',
  },
  {
    name: 'Employment Scams',
    isDefault: false,
    description: 'Job offers that ask for a registration, visa or training fee.',
  },
  {
    name: 'Investment Fraud',
    isDefault: false,
    description: 'Crypto, trading and savings schemes that promise guaranteed profits.',
  },
];
const GENERAL = 0;
const PHISHING = 1;
const OTHER = 2;
const BANKING = 3;
const WALLET = 4;
const SOCIAL = 5;
const IDENTITY = 6;
const EMPLOYMENT = 7;
const INVESTMENT = 8;

/** `department` is an index into DEPARTMENTS. */
export const SCAM_TYPES: {
  name: string;
  riskLevel: RiskLevel;
  description: string;
  department?: number;
}[] = [
  {
    name: 'Fake payment request',
    riskLevel: RiskLevel.HIGH,
    description:
      'Prize, lucky-draw or refund messages that ask the victim to send money or an OTP.',
  },
  {
    name: 'Voice-clone call',
    riskLevel: RiskLevel.HIGH,
    description: 'AI-cloned voice of a relative or boss asking for urgent money.',
  },
  {
    name: 'Fake job offer',
    department: EMPLOYMENT,
    riskLevel: RiskLevel.MEDIUM,
    description: 'Jobs that require a registration, visa or training fee up front.',
  },
  {
    name: 'Investment/crypto',
    department: INVESTMENT,
    riskLevel: RiskLevel.HIGH,
    description: 'Guaranteed-return trading, crypto signals or doubling schemes.',
  },
  {
    name: 'Impersonation',
    riskLevel: RiskLevel.MEDIUM,
    description: 'Caller pretends to be a bank, telecom or government officer.',
  },
  {
    name: 'Online shopping fraud',
    department: PHISHING,
    riskLevel: RiskLevel.MEDIUM,
    description: 'Fake stores or sellers that take payment and never deliver.',
  },
  {
    name: 'Romance scam',
    department: SOCIAL,
    riskLevel: RiskLevel.MEDIUM,
    description: 'Online relationship used to extract gifts or money.',
  },
  {
    name: 'Phishing / OTP theft',
    department: PHISHING,
    riskLevel: RiskLevel.HIGH,
    description: 'Links or calls that steal login details, card numbers or one-time codes.',
  },
  {
    name: 'Bank account or card fraud',
    department: BANKING,
    riskLevel: RiskLevel.HIGH,
    description: 'Payments or withdrawals from a bank account or card without permission.',
  },
  {
    name: 'Mobile wallet fraud',
    department: WALLET,
    riskLevel: RiskLevel.HIGH,
    description: 'Tricks that make the victim give away the PIN or balance of a mobile wallet.',
  },
  {
    name: 'Fake or hacked social media account',
    department: SOCIAL,
    riskLevel: RiskLevel.MEDIUM,
    description: 'Somebody uses a copied or stolen profile to ask friends and family for money.',
  },
  {
    name: 'Identity theft',
    department: IDENTITY,
    riskLevel: RiskLevel.HIGH,
    description: 'Copies of ID documents used to get a loan, a SIM card or an account.',
  },
];

export interface SeedStaff {
  fullName: string;
  email: string;
  /** Indexes into DEPARTMENTS. */
  departments: number[];
}

/** Demo Super Admin, see seedDemoAdmin() for when it is created. A real one: "npm run seed:admin". */
export const ADMIN = { fullName: 'Ayesha Noor', email: 'admin@srtd.test' };

export const HEADS: SeedStaff[] = [
  { fullName: 'Farah Siddiqui', email: 'head1@srtd.test', departments: [GENERAL, PHISHING] },
  { fullName: 'Kamran Javed', email: 'head2@srtd.test', departments: [PHISHING, INVESTMENT] },
  {
    fullName: 'Saima Akhtar',
    email: 'head3@srtd.test',
    departments: [BANKING, WALLET, IDENTITY],
  },
  { fullName: 'Tariq Mehmood', email: 'head4@srtd.test', departments: [SOCIAL, EMPLOYMENT] },
];

export const OFFICERS: SeedStaff[] = [
  {
    fullName: 'Imran Qureshi',
    email: 'officer1@srtd.test',
    departments: [GENERAL, PHISHING, INVESTMENT],
  },
  { fullName: 'Nadia Hussain', email: 'officer2@srtd.test', departments: [GENERAL] },
  { fullName: 'Zainab Raza', email: 'officer3@srtd.test', departments: [PHISHING] },
  { fullName: 'Hamza Sheikh', email: 'officer4@srtd.test', departments: [BANKING, WALLET] },
  { fullName: 'Mehwish Iqbal', email: 'officer5@srtd.test', departments: [SOCIAL, EMPLOYMENT] },
  { fullName: 'Adeel Rafiq', email: 'officer6@srtd.test', departments: [BANKING, IDENTITY] },
  { fullName: 'Rabia Anwar', email: 'officer7@srtd.test', departments: [EMPLOYMENT, INVESTMENT] },
];

export const REPORTERS = [
  { fullName: 'Ayesha Khan', email: 'reporter1@srtd.test' },
  { fullName: 'Bilal Ahmed', email: 'reporter2@srtd.test' },
  { fullName: 'Sana Malik', email: 'reporter3@srtd.test' },
  { fullName: 'Usman Tariq', email: 'reporter4@srtd.test' },
  { fullName: 'Hira Shah', email: 'reporter5@srtd.test' },
];

type Ind = [IndicatorType, string];
const P = IndicatorType.PHONE;
const B = IndicatorType.BANK_ACCOUNT;
const W = IndicatorType.WALLET;
const U = IndicatorType.URL;
const E = IndicatorType.EMAIL;
const S = IndicatorType.SOCIAL_HANDLE;

export interface SeedReport {
  key: string;
  reporter: number;
  scamType: number;
  /** Chosen by the reporter instead of the department of the scam type (index into DEPARTMENTS). */
  department?: number;
  title: string;
  description: string;
  contactMethod: ContactMethod;
  amountLost: number;
  daysAgo: number;
  indicators: Ind[];
  /** Officer triage applied after submission (linked reports are handled by their case). */
  triage?: {
    status: 'UNDER_REVIEW' | 'REJECTED' | 'CLOSED';
    reason?: string;
    notes?: string;
    /** When the report was closed or rejected, in days after its submission (default: about one). */
    afterDays?: number;
  };
}

export const REPORTS: SeedReport[] = [
  // ---- Cluster A: lucky-draw prize calls (phone 0311-5550101 + JazzCash-style wallet 0345-5550202)
  {
    key: 'A1',
    reporter: 0,
    scamType: 0,
    daysAgo: 70,
    contactMethod: ContactMethod.CALL,
    amountLost: 15000,
    title: 'Caller said I won a lucky draw and asked for a fee',
    description:
      'A man called claiming I had won a mobile network lucky draw of Rs 500,000. He asked me to send a processing fee to a mobile wallet before the prize could be released.',
    indicators: [
      [P, '0311-5550101'],
      [W, '0345-5550202'],
    ],
  },
  {
    key: 'A2',
    reporter: 1,
    scamType: 0,
    daysAgo: 63,
    contactMethod: ContactMethod.CALL,
    amountLost: 8500,
    title: 'Prize call asking for tax payment before release',
    description:
      'Received a call saying my number was selected for a prize. The caller was very polite and asked me to pay income tax on the prize amount first. I paid and he stopped answering.',
    indicators: [[P, '+92 311 5550101']],
  },
  {
    key: 'A3',
    reporter: 2,
    scamType: 0,
    daysAgo: 55,
    contactMethod: ContactMethod.SMS,
    amountLost: 22000,
    title: 'SMS about prize followed by a call demanding money',
    description:
      'Got an SMS saying congratulations you won a prize, call this number. When I called they told me to transfer money to a wallet for courier and documentation charges.',
    indicators: [
      [P, '0311 555 0101'],
      [W, '03455550202'],
    ],
  },
  {
    key: 'A4',
    reporter: 3,
    scamType: 0,
    daysAgo: 47,
    contactMethod: ContactMethod.WHATSAPP,
    amountLost: 5000,
    title: 'WhatsApp lucky draw message with wallet number',
    description:
      'A WhatsApp message with a fake logo said I won a car in a lucky draw. They sent a wallet number for the registration charges and kept asking for more money.',
    indicators: [[W, '+92-345-5550202']],
  },
  {
    key: 'A5',
    reporter: 4,
    scamType: 0,
    daysAgo: 40,
    contactMethod: ContactMethod.CALL,
    amountLost: 30000,
    title: 'Lucky draw caller took money for prize clearance',
    description:
      'Caller claimed to be from the prize department and said my prize would be cancelled unless I paid clearance charges within one hour. I sent the money in two parts.',
    indicators: [[P, '0311-5550101']],
  },
  {
    key: 'A6',
    reporter: 2,
    scamType: 0,
    daysAgo: 12,
    contactMethod: ContactMethod.CALL,
    amountLost: 12000,
    title: 'Same prize caller again with a claim form link',
    description:
      'The same kind of prize call happened to my mother. This time they also sent a link to a claim form that asked for her CNIC and wallet PIN before transferring the prize.',
    indicators: [
      [P, '0311-5550101'],
      [U, 'https://luckydraw-claim.example/form?id=77'],
    ],
  },

  // ---- Cluster B: fake overseas job offers (email, phone 0322-5550303, IBAN ...0303)
  {
    key: 'B1',
    reporter: 3,
    scamType: 2,
    daysAgo: 60,
    contactMethod: ContactMethod.EMAIL,
    amountLost: 7000,
    title: 'Overseas job offer asking for visa processing fee',
    description:
      'I received an email offering a warehouse job abroad with a high salary. They asked me to deposit a visa processing fee into a bank account before the interview.',
    indicators: [
      [E, 'hr@globalcareers-hiring.example'],
      [B, 'PK00SYNT0000000000000303'],
    ],
  },
  {
    key: 'B2',
    reporter: 4,
    scamType: 2,
    daysAgo: 52,
    contactMethod: ContactMethod.WHATSAPP,
    amountLost: 9500,
    title: 'WhatsApp recruiter demanded registration fee',
    description:
      'A recruiter on WhatsApp promised a hotel job in the Gulf. After a short chat he demanded a registration fee and medical test charges into a bank account.',
    indicators: [
      [P, '0322-5550303'],
      [B, 'pk00 synt 0000 0000 0000 0303'],
    ],
  },
  {
    key: 'B3',
    reporter: 0,
    scamType: 2,
    daysAgo: 44,
    contactMethod: ContactMethod.EMAIL,
    amountLost: 0,
    title: 'Suspicious job offer email asking for documents and fee',
    description:
      'Received a job offer email for a position I never applied for. They asked for my passport copy and a training fee. I did not pay but want to report it.',
    indicators: [[E, 'HR@GlobalCareers-Hiring.example']],
  },
  {
    key: 'B4',
    reporter: 1,
    scamType: 2,
    daysAgo: 30,
    contactMethod: ContactMethod.SOCIAL,
    amountLost: 12000,
    title: 'Instagram job page took training fee',
    description:
      'An Instagram page advertised online data entry jobs. After I contacted them, they asked for a training fee and then a security deposit. They blocked me after payment.',
    indicators: [
      [P, '+92 322 5550303'],
      [S, '@globalcareers_hr_desk'],
    ],
  },
  {
    key: 'B5',
    reporter: 2,
    scamType: 2,
    daysAgo: 9,
    contactMethod: ContactMethod.EMAIL,
    amountLost: 6000,
    title: 'Job offer email followed by call asking for fee',
    description:
      'Got a job offer email and then a call from the same company asking for an urgent visa fee. The call came from a number that other people online also complained about.',
    indicators: [
      [E, 'hr@globalcareers-hiring.example'],
      [P, '0322-5550303'],
    ],
  },

  // ---- Cluster C: crypto investment scheme (URL, social handle, wallet)
  {
    key: 'C1',
    reporter: 1,
    scamType: 3,
    daysAgo: 58,
    contactMethod: ContactMethod.SOCIAL,
    amountLost: 150000,
    title: 'Crypto signals group promised double returns',
    description:
      'Joined a crypto signals group that promised to double my investment in two weeks. The website showed fake profits and never allowed withdrawal of funds.',
    indicators: [
      [U, 'https://www.quickprofit-crypto.example/invest?ref=123'],
      [S, '@quickprofit_signals'],
    ],
  },
  {
    key: 'C2',
    reporter: 3,
    scamType: 3,
    daysAgo: 35,
    contactMethod: ContactMethod.WEBSITE,
    amountLost: 85000,
    title: 'Investment website blocked withdrawal',
    description:
      'I invested through a trading website that showed my balance growing every day. When I tried to withdraw, they asked for a withdrawal tax and then blocked my account.',
    indicators: [
      [U, 'quickprofit-crypto.example/invest/'],
      [W, 'USDT-TRC20-QPDEMO0001'],
    ],
  },
  {
    key: 'C3',
    reporter: 4,
    scamType: 3,
    daysAgo: 21,
    contactMethod: ContactMethod.SOCIAL,
    amountLost: 40000,
    title: 'Instagram trader asked me to send USDT',
    description:
      'An Instagram account posting luxury lifestyle photos offered account management. I sent USDT to their wallet and they stopped replying after showing fake profits.',
    indicators: [
      [S, 'instagram.com/quickprofit_signals'],
      [W, 'usdt trc20 qpdemo0001'],
    ],
  },
  {
    key: 'C4',
    reporter: 0,
    scamType: 3,
    daysAgo: 6,
    contactMethod: ContactMethod.WEBSITE,
    amountLost: 220000,
    title: 'Lost savings on a crypto investment site',
    description:
      'My brother invested our savings on a crypto investment website recommended by a friend. Withdrawal has been pending for weeks and support no longer replies.',
    indicators: [[U, 'http://quickprofit-crypto.example/invest']],
  },
  {
    key: 'C5',
    reporter: 2,
    scamType: 3,
    daysAgo: 3,
    contactMethod: ContactMethod.SOCIAL,
    amountLost: 0,
    title: 'Crypto signals account messaging students',
    description:
      'A social media account is messaging students offering guaranteed crypto profits. I did not invest but the pattern looks like the scheme people are warning about.',
    indicators: [[S, '@QuickProfit_Signals']],
  },

  // ---- Cluster D: voice-clone calls (phone 0333-5550404, IBAN ...0404) - awaiting a case
  {
    key: 'D1',
    reporter: 2,
    scamType: 1,
    daysAgo: 20,
    contactMethod: ContactMethod.CALL,
    amountLost: 50000,
    title: 'Voice sounded exactly like my son asking for money',
    description:
      'I got a call where the voice sounded exactly like my son saying he was arrested and needed money urgently for bail. I transferred money to the account the caller gave.',
    indicators: [
      [P, '0333-5550404'],
      [B, 'PK00SYNT0000000000000404'],
    ],
    triage: {
      status: 'UNDER_REVIEW',
      notes: 'Likely voice-clone; check for similar reports this month.',
    },
  },
  {
    key: 'D2',
    reporter: 3,
    scamType: 1,
    daysAgo: 14,
    contactMethod: ContactMethod.WHATSAPP,
    amountLost: 35000,
    title: 'WhatsApp voice note from fake boss asking transfer',
    description:
      'A WhatsApp voice note that sounded like my manager asked me to urgently transfer money for a client payment. My manager later confirmed he never sent it.',
    indicators: [[P, '+923335550404']],
  },
  {
    key: 'D3',
    reporter: 4,
    scamType: 1,
    daysAgo: 8,
    contactMethod: ContactMethod.CALL,
    amountLost: 60000,
    title: 'Cloned voice of uncle asking for hospital payment',
    description:
      'Caller used what sounded like my uncle voice saying he had an accident and needed money for the hospital. The bank account they gave was in a stranger name.',
    indicators: [[B, 'PK00 SYNT 0000 0000 0000 0404']],
  },
  {
    key: 'D4',
    reporter: 1,
    scamType: 1,
    daysAgo: 2,
    contactMethod: ContactMethod.CALL,
    amountLost: 25000,
    title: 'AI voice call pretending to be my daughter',
    description:
      'Received a crying call that sounded like my daughter asking for money urgently. She was safe at home. The caller insisted on a transfer to a bank account immediately.',
    indicators: [
      [P, '0333 5550404'],
      [B, 'PK00SYNT0000000000000404'],
    ],
  },

  // ---- Cluster E: fake bank officer (phone 0300-5550505) - resolved case
  {
    key: 'E1',
    reporter: 0,
    scamType: 4,
    daysAgo: 68,
    contactMethod: ContactMethod.CALL,
    amountLost: 18000,
    title: 'Fake bank officer asked for card PIN',
    description:
      'Caller claimed to be from my bank fraud department and said my card was blocked. He asked for the card PIN and the code sent by SMS, then money was withdrawn.',
    indicators: [[P, '0300-5550505']],
  },
  {
    key: 'E2',
    reporter: 3,
    scamType: 4,
    daysAgo: 61,
    contactMethod: ContactMethod.CALL,
    amountLost: 0,
    title: 'Call from fake bank helpline about ATM card',
    description:
      'Someone called saying they were from the bank helpline and needed to verify my ATM card. I became suspicious and disconnected but they called several times.',
    indicators: [[P, '+92 300 5550505']],
  },

  // ---- Cluster F: fake online store (URL) - closed case
  {
    key: 'F1',
    reporter: 1,
    scamType: 5,
    daysAgo: 75,
    contactMethod: ContactMethod.WEBSITE,
    amountLost: 45000,
    title: 'Paid for a phone that never arrived',
    description:
      'Ordered a phone from a website offering very low prices. They only accepted advance bank transfer and the parcel never arrived. The website stopped responding.',
    indicators: [[U, 'http://cheap-iphones-pk.example/']],
  },
  {
    key: 'F2',
    reporter: 4,
    scamType: 5,
    daysAgo: 72,
    contactMethod: ContactMethod.WEBSITE,
    amountLost: 38000,
    title: 'Online store took advance payment and vanished',
    description:
      'A website selling phones at half price took my advance payment and sent a fake tracking number. Customer support email bounced after a few days.',
    indicators: [
      [U, 'cheap-iphones-pk.example'],
      [E, 'orders@cheap-iphones-pk.example'],
    ],
  },

  // ---- Standalone reports (unique indicators, various statuses)
  {
    key: 'S1',
    reporter: 0,
    scamType: 6,
    daysAgo: 50,
    contactMethod: ContactMethod.SOCIAL,
    amountLost: 70000,
    title: 'Online friend asked for money for customs clearance',
    description:
      'A person I met online said they had sent me a gift parcel that was stuck in customs. They asked me to pay customs clearance charges several times.',
    indicators: [[S, '@sweet_heart_demo_01']],
    triage: { status: 'UNDER_REVIEW' },
  },
  {
    key: 'S2',
    reporter: 1,
    scamType: 7,
    daysAgo: 45,
    contactMethod: ContactMethod.SMS,
    amountLost: 0,
    title: 'SMS link asking to verify bank account',
    description:
      'Received an SMS saying my bank account will be blocked unless I verify it through a link. I did not open it but I am reporting the message here.',
    indicators: [[U, 'secure-bank-verify.example/login']],
    triage: {
      status: 'REJECTED',
      reason:
        'No loss occurred and the link is already on the public phishing advisory list. Thank you for reporting.',
    },
  },
  {
    key: 'S3',
    reporter: 2,
    scamType: 7,
    daysAgo: 38,
    contactMethod: ContactMethod.SMS,
    amountLost: 3000,
    title: 'OTP shared with caller pretending to be telecom',
    description:
      'A caller said my SIM would be blocked unless I shared a verification code. After I shared it, a small amount was deducted from my mobile account.',
    indicators: [[P, '0301-5550606']],
    triage: {
      status: 'CLOSED',
      reason:
        'Your mobile operator confirmed the deducted amount was reversed. The report is now closed.',
    },
  },
  {
    key: 'S4',
    reporter: 3,
    scamType: 5,
    daysAgo: 27,
    contactMethod: ContactMethod.SOCIAL,
    amountLost: 4500,
    title: 'Facebook page sold fake branded shoes',
    description:
      'A Facebook page selling branded shoes took advance payment and delivered low quality fake shoes. They refused a refund and blocked me on messenger.',
    indicators: [[S, 'https://facebook.com/demo.shop.deals']],
  },
  {
    key: 'S5',
    reporter: 4,
    scamType: 6,
    daysAgo: 18,
    contactMethod: ContactMethod.WHATSAPP,
    amountLost: 25000,
    title: 'Romance contact asked for emergency loan',
    description:
      'Someone I was chatting with for months suddenly needed an emergency loan for a family member in hospital. After sending money the number stopped responding.',
    indicators: [[P, '0312-5550707']],
    triage: { status: 'UNDER_REVIEW' },
  },
  {
    key: 'S6',
    reporter: 0,
    scamType: 7,
    daysAgo: 11,
    contactMethod: ContactMethod.EMAIL,
    amountLost: 0,
    title: 'Email pretending to be a payment service',
    description:
      'Received an email saying my payment account was limited and asking me to log in through a link. The sender address had a number 1 instead of the letter l.',
    indicators: [[E, 'support@paypa1-security.example']],
  },
  {
    key: 'S7',
    reporter: 1,
    scamType: 0,
    daysAgo: 5,
    contactMethod: ContactMethod.SMS,
    amountLost: 2000,
    title: 'Refund SMS asked to send money first',
    description:
      'An SMS said I would receive a refund from a government scheme but I had to send a small verification amount to a wallet number first.',
    indicators: [[W, '0346-5550808']],
  },
  {
    key: 'S8',
    reporter: 3,
    scamType: 4,
    department: OTHER, // waits in the manual assignment queue
    daysAgo: 1,
    contactMethod: ContactMethod.CALL,
    amountLost: 0,
    title: 'Caller claimed to be from a government office',
    description:
      'A caller said he was from a government office and that my national ID needed re-verification. He asked for personal details. The number was hidden.',
    indicators: [],
  },

  // ---- Banking: a fake card page (URL + phone 0304-5550909) - closed case, and one new report about it
  {
    key: 'G1',
    reporter: 0,
    scamType: 8,
    daysAgo: 150,
    contactMethod: ContactMethod.SMS,
    amountLost: 42000,
    title: 'Card charged after I entered it on a fake bank page',
    description:
      'An SMS said my debit card would expire today and sent me to a page that looked like my bank. Two online payments were made with my card the same evening.',
    indicators: [
      [U, 'https://mybank-card-update.example/renew'],
      [P, '0304-5550909'],
    ],
  },
  {
    key: 'G2',
    reporter: 3,
    scamType: 8,
    daysAgo: 146,
    contactMethod: ContactMethod.CALL,
    amountLost: 65000,
    title: 'Caller helped me to renew my card and took the money',
    description:
      'A caller said he works for the card department. He stayed on the phone while I filled in the renewal page and asked me to read the code from the SMS.',
    indicators: [
      [P, '+92 304 5550909'],
      [U, 'mybank-card-update.example/renew'],
    ],
  },
  {
    key: 'G3',
    reporter: 4,
    scamType: 8,
    daysAgo: 139,
    contactMethod: ContactMethod.SMS,
    amountLost: 28500,
    title: 'Card renewal message was not from my bank',
    description:
      'I got a message about my card with a link and typed in the card number and PIN. The bank told me later that they never send such messages.',
    indicators: [[U, 'http://www.mybank-card-update.example/renew/']],
  },
  {
    key: 'G4',
    reporter: 1,
    scamType: 8,
    daysAgo: 4,
    contactMethod: ContactMethod.SMS,
    amountLost: 9000,
    title: 'New SMS with a card renewal link',
    description:
      'The SMS said that my card stops working tonight. The page asked for the card number, the expiry date and the PIN. One payment went through before I blocked the card.',
    indicators: [[U, 'https://mybank-card-update.example/renew']],
  },

  // ---- Mobile wallets
  {
    key: 'H1',
    reporter: 2,
    scamType: 9,
    daysAgo: 120,
    contactMethod: ContactMethod.CALL,
    amountLost: 14500,
    title: 'Caller got the PIN of my mobile wallet',
    description:
      'He said somebody had sent money to my wallet by mistake and that I must confirm the return with my PIN. After the call my wallet was empty.',
    indicators: [[P, '0308-5551010']],
    triage: {
      status: 'CLOSED',
      afterDays: 5,
      reason:
        'The wallet provider returned the money. Please set a new PIN and never tell it to anybody.',
    },
  },
  {
    key: 'H2',
    reporter: 0,
    scamType: 9,
    daysAgo: 88,
    contactMethod: ContactMethod.SMS,
    amountLost: 0,
    title: 'Message about a wallet I do not have',
    description:
      'I received a message that my mobile wallet is blocked, but I never had a wallet with this company. There was no number and no link in the message.',
    indicators: [],
    triage: {
      status: 'REJECTED',
      afterDays: 2,
      reason: 'The message contains nothing that can be traced and no money was lost.',
    },
  },
  {
    key: 'H3',
    reporter: 4,
    scamType: 9,
    daysAgo: 33,
    contactMethod: ContactMethod.WHATSAPP,
    amountLost: 21000,
    title: 'Wallet emptied after a cashback offer',
    description:
      'A WhatsApp message promised 20% cashback. I had to approve a request in my wallet app, which was in fact a payment to somebody I do not know.',
    indicators: [
      [P, '0309-5551111'],
      [W, '0309-5551112'],
    ],
    triage: { status: 'UNDER_REVIEW', notes: 'Asked the wallet provider who owns the account.' },
  },
  {
    key: 'H4',
    reporter: 3,
    scamType: 9,
    daysAgo: 7,
    contactMethod: ContactMethod.WHATSAPP,
    amountLost: 6500,
    title: 'Cashback request was a payment',
    description:
      'I accepted a cashback request in my wallet app because the message looked official. The money left my account immediately and the sender blocked me.',
    indicators: [[W, '+92 309 5551112']],
  },

  // ---- Social media: hacked accounts that ask friends for money (one case, still open)
  {
    key: 'I1',
    reporter: 1,
    scamType: 10,
    daysAgo: 132,
    contactMethod: ContactMethod.SOCIAL,
    amountLost: 10000,
    title: 'Friend asked for money from a copied profile',
    description:
      'A profile with the name and photos of my friend wrote to me and asked for an urgent loan. My friend told me the next day that the profile is not his.',
    indicators: [[S, '@bilal_demo_copy']],
    triage: {
      status: 'CLOSED',
      afterDays: 8,
      reason:
        'The platform removed the copied profile. Please warn your friends about such messages.',
    },
  },
  {
    key: 'I2',
    reporter: 4,
    scamType: 10,
    daysAgo: 101,
    contactMethod: ContactMethod.SOCIAL,
    amountLost: 32000,
    title: 'My account was hacked and used to collect money',
    description:
      'I shared a login code with somebody who pretended to be from support. Then my account asked all my contacts for money, and two of them paid.',
    indicators: [
      [S, '@support_help_demo'],
      [B, 'PK00SYNT0000000000001212'],
    ],
    triage: {
      status: 'CLOSED',
      afterDays: 15,
      reason: 'You have your account back and the receiving bank account was reported to the bank.',
    },
  },
  {
    key: 'I3',
    reporter: 2,
    scamType: 10,
    daysAgo: 16,
    contactMethod: ContactMethod.WHATSAPP,
    amountLost: 18000,
    title: 'WhatsApp of my cousin was used to ask for a loan',
    description:
      'My cousin seemed to ask for a loan until the evening. I paid into the account in the message. Later he told me that he had lost access to his WhatsApp.',
    indicators: [[B, 'PK00SYNT0000000000001313']],
  },
  {
    key: 'I4',
    reporter: 0,
    scamType: 10,
    daysAgo: 82,
    contactMethod: ContactMethod.SOCIAL,
    amountLost: 0,
    title: 'Somebody follows me with an empty profile',
    description:
      'An account without photos and posts follows me and likes my pictures. It never wrote to me, but I think that it could be a fake account.',
    indicators: [],
    triage: {
      status: 'REJECTED',
      afterDays: 3,
      reason:
        'Following somebody is not a scam. You can block the account in the settings of the app.',
    },
  },
  {
    key: 'I5',
    reporter: 3,
    scamType: 10,
    daysAgo: 13,
    contactMethod: ContactMethod.WHATSAPP,
    amountLost: 12500,
    title: 'Loan request from the hacked WhatsApp of a colleague',
    description:
      'The WhatsApp account of a colleague asked several people in our office for money until Monday. Three of us compared the messages: they were all the same.',
    indicators: [[B, 'pk00 synt 0000 0000 0000 1313']],
  },

  // ---- Identity theft: loans with stolen ID copies (one resolved case)
  {
    key: 'J1',
    reporter: 3,
    scamType: 11,
    daysAgo: 165,
    contactMethod: ContactMethod.OTHER,
    amountLost: 0,
    title: 'SIM card registered with my ID',
    description:
      'My mobile operator says that three SIM cards are registered with my ID number, but I have only one. I gave a copy of my ID to a phone shop last year.',
    indicators: [],
    triage: {
      status: 'CLOSED',
      afterDays: 20,
      reason: 'The operator blocked the two SIM cards that are not yours.',
    },
  },
  {
    key: 'J2',
    reporter: 2,
    scamType: 11,
    daysAgo: 110,
    contactMethod: ContactMethod.CALL,
    amountLost: 0,
    title: 'Collection agency calls about a loan I never took',
    description:
      'A collection agency calls me every day because of a loan from an online lender. I never took this loan. The contract has my ID number but another address.',
    indicators: [[P, '0306-5551414']],
    triage: {
      status: 'CLOSED',
      afterDays: 9,
      reason:
        'The lender confirmed that the contract was signed with a stolen ID copy and cancelled it.',
    },
  },
  {
    key: 'J3',
    reporter: 1,
    scamType: 11,
    daysAgo: 95,
    contactMethod: ContactMethod.WEBSITE,
    amountLost: 55000,
    title: 'Loan taken out with a copy of my ID card',
    description:
      'A flat rental website asked for a copy of my ID and my salary slip before a visit. Four weeks later an online lender asked me to pay back a loan.',
    indicators: [[E, 'visits@dream-flats.example']],
  },
  {
    key: 'J4',
    reporter: 4,
    scamType: 11,
    daysAgo: 90,
    contactMethod: ContactMethod.EMAIL,
    amountLost: 38000,
    title: 'Rental offer collected my documents',
    description:
      'I sent my ID and a salary slip to a landlord who never showed me the flat. Now somebody has bought a phone on instalments in my name.',
    indicators: [[E, 'Visits@Dream-Flats.example']],
  },
  {
    key: 'J5',
    reporter: 0,
    scamType: 11,
    daysAgo: 24,
    contactMethod: ContactMethod.EMAIL,
    amountLost: 0,
    title: 'Account opened with my name and birthday',
    description:
      'A bank thanked me by email for opening an account, but I am not a customer there. My name and birthday were right, the phone number was not mine.',
    indicators: [],
    triage: { status: 'UNDER_REVIEW' },
  },

  // ---- Older finished reports of the other departments
  {
    key: 'K1',
    reporter: 1,
    scamType: 3,
    daysAgo: 158,
    contactMethod: ContactMethod.SOCIAL,
    amountLost: 95000,
    title: 'Savings committee stopped paying',
    description:
      'An online savings committee promised a profit of 10% every month. The first payment arrived, then the group was deleted with all our savings.',
    indicators: [[S, '@monthly_committee_demo']],
    triage: {
      status: 'CLOSED',
      afterDays: 25,
      reason:
        'The organiser was identified and the report was handed over to the police (simulation).',
    },
  },
  {
    key: 'K2',
    reporter: 2,
    scamType: 3,
    daysAgo: 125,
    contactMethod: ContactMethod.WEBSITE,
    amountLost: 5000,
    title: 'Lost money with shares',
    description:
      'I bought shares through the app of my bank and they lost half of their value in one month. I would like to have my money back.',
    indicators: [],
    triage: {
      status: 'REJECTED',
      afterDays: 6,
      reason: 'A normal loss on the stock market is not a scam.',
    },
  },
  {
    key: 'K3',
    reporter: 3,
    scamType: 3,
    daysAgo: 97,
    contactMethod: ContactMethod.WHATSAPP,
    amountLost: 72000,
    title: 'Trading app showed profits that did not exist',
    description:
      'A trading app from a WhatsApp group showed high profits. To withdraw them I had to pay a tax first, and then the app stopped working.',
    indicators: [[U, 'https://fast-trade-pro.example/app']],
    triage: {
      status: 'CLOSED',
      afterDays: 18,
      reason: 'The website of the app was taken down. The money could not be traced any further.',
    },
  },
  {
    key: 'L1',
    reporter: 4,
    scamType: 2,
    daysAgo: 142,
    contactMethod: ContactMethod.WHATSAPP,
    amountLost: 16000,
    title: 'Paid for tasks in a rating app',
    description:
      'I was paid small amounts for rating hotels. Then I had to buy expensive tasks before I could withdraw my earnings, and nobody answered any more.',
    indicators: [[U, 'https://rate-and-earn.example']],
    triage: {
      status: 'CLOSED',
      afterDays: 7,
      reason: 'The website is offline now. The payment details were given to the bank.',
    },
  },
  {
    key: 'L2',
    reporter: 0,
    scamType: 2,
    daysAgo: 104,
    contactMethod: ContactMethod.EMAIL,
    amountLost: 3500,
    title: 'Fee for a uniform before the first day',
    description:
      'A security company offered me a job and asked for the price of the uniform in advance. On my first day the address turned out to be a car park.',
    indicators: [[E, 'jobs@safe-guard-demo.example']],
    triage: {
      status: 'CLOSED',
      afterDays: 11,
      reason: 'The job portal removed the company and warned everybody who had applied.',
    },
  },
  {
    key: 'M1',
    reporter: 0,
    scamType: 4,
    daysAgo: 170,
    contactMethod: ContactMethod.CALL,
    amountLost: 7500,
    title: 'Fake electricity company threatened to cut the power',
    description:
      'The caller said that my last bill was not paid and that the power would be cut in one hour. I paid by transfer. The real company knew nothing about it.',
    indicators: [[P, '0315-5551515']],
    triage: {
      status: 'CLOSED',
      afterDays: 6,
      reason: 'The electricity company published a warning and the number was reported.',
    },
  },
  {
    key: 'M2',
    reporter: 2,
    scamType: 0,
    daysAgo: 136,
    contactMethod: ContactMethod.SMS,
    amountLost: 4000,
    title: 'Parcel fee for a parcel I did not order',
    description:
      'A message asked for a small customs fee for a parcel. I paid, and the next day they wanted a larger amount for the same parcel.',
    indicators: [[P, '0316-5551616']],
    triage: {
      status: 'CLOSED',
      afterDays: 14,
      reason:
        'The payment provider returned the first fee. The number was reported to the operator.',
    },
  },
  {
    key: 'M3',
    reporter: 3,
    scamType: 0,
    daysAgo: 115,
    contactMethod: ContactMethod.CALL,
    amountLost: 0,
    title: 'Unknown number called once',
    description:
      'An unknown number called me yesterday evening and hung up when I answered. It has not called again since then, and I did not call back.',
    indicators: [],
    triage: {
      status: 'REJECTED',
      afterDays: 3,
      reason:
        'A single missed call does not show a scam. Please report it again if they ask for money.',
    },
  },
  {
    key: 'M4',
    reporter: 4,
    scamType: 1,
    daysAgo: 92,
    contactMethod: ContactMethod.CALL,
    amountLost: 27000,
    title: 'Voice of my brother asked for a new phone',
    description:
      'The voice of my brother said that his phone was stolen and that he needed money for a new one. He was at work the whole time and had called nobody.',
    indicators: [[P, '0317-5551717']],
    triage: {
      status: 'CLOSED',
      afterDays: 10,
      reason: 'The bank stopped the transfer in time and returned the money.',
    },
  },
  {
    key: 'N1',
    reporter: 4,
    scamType: 7,
    daysAgo: 161,
    contactMethod: ContactMethod.EMAIL,
    amountLost: 0,
    title: 'Email with a fake invoice and a login link',
    description:
      'The email said that an invoice was attached and asked me to log in to read it. The page looked like my email provider but had a different address.',
    indicators: [[U, 'https://mail-login-check.example']],
    triage: {
      status: 'CLOSED',
      afterDays: 4,
      reason:
        'The page was taken down on the same day. Please change your password if you typed it in.',
    },
  },
  {
    key: 'N2',
    reporter: 1,
    scamType: 5,
    daysAgo: 128,
    contactMethod: ContactMethod.WEBSITE,
    amountLost: 19000,
    title: 'Online shop delivered an empty box',
    description:
      'I ordered headphones and paid in advance. An empty box arrived after two weeks, and the shop does not answer my emails or calls.',
    indicators: [[U, 'https://sound-outlet-demo.example']],
    triage: {
      status: 'CLOSED',
      afterDays: 9,
      reason: 'The card company returned your money because the shop could not prove a delivery.',
    },
  },
  {
    key: 'N3',
    reporter: 2,
    scamType: 5,
    daysAgo: 107,
    contactMethod: ContactMethod.WEBSITE,
    amountLost: 1500,
    title: 'Shirt has the wrong colour',
    description:
      'I ordered a blue shirt from an online shop and received a green one. The shop wants me to pay for sending it back, which I think is unfair.',
    indicators: [],
    triage: {
      status: 'REJECTED',
      afterDays: 2,
      reason: 'This is a dispute with a real shop, not a scam. Please contact consumer protection.',
    },
  },
  {
    key: 'N4',
    reporter: 3,
    scamType: 7,
    daysAgo: 85,
    contactMethod: ContactMethod.SMS,
    amountLost: 11000,
    title: 'Code from an SMS was used to change my password',
    description:
      'Somebody asked me for a code that was sent to my phone by mistake. With this code they changed the password of my online shop account and ordered goods.',
    indicators: [[P, '0318-5551818']],
    triage: {
      status: 'CLOSED',
      afterDays: 21,
      reason: 'The shop cancelled the orders and gave you your account back.',
    },
  },
];

/** Everything else gets its risk level from the number of reports. */
export const RISK_LEVELS: {
  type: IndicatorType;
  value: string;
  riskLevel: RiskLevel;
  officer: number;
}[] = [
  { type: U, value: 'quickprofit-crypto.example/invest', riskLevel: RiskLevel.HIGH, officer: 0 },
];

export interface SeedCase {
  key: string;
  title: string;
  summary: string;
  severity: CaseSeverity;
  officer: number;
  reports: string[];
  statusPath: CaseStatus[];
  /** Days between two steps of statusPath (default: some hours). */
  daysPerStep?: number;
  /** Internal notes, never shown to reporters. */
  notes?: string[];
  actions: { type: ActionType; status: ActionStatus; note: string; visibleToReporter: boolean }[];
}

export const CASES: SeedCase[] = [
  {
    key: 'A',
    title: 'Lucky-draw prize call ring (0311-5550101)',
    severity: CaseSeverity.CRITICAL,
    officer: 0,
    summary:
      'Repeated prize/lucky-draw calls from one number; money collected through one mobile wallet.',
    reports: ['A1', 'A2', 'A3', 'A4', 'A5'],
    notes: [
      'All five callers used the same script. Compare the call times before asking the wallet provider for records.',
    ],
    statusPath: [CaseStatus.INVESTIGATING, CaseStatus.ESCALATED],
    actions: [
      {
        type: ActionType.ACCOUNT_FREEZE_REQUESTED,
        status: ActionStatus.DONE,
        visibleToReporter: true,
        note: 'Freeze request recorded for the receiving mobile wallet (simulation - no real system contacted).',
      },
      {
        type: ActionType.VICTIM_CONTACTED,
        status: ActionStatus.DONE,
        visibleToReporter: false,
        note: 'Called two victims to confirm transaction times and amounts.',
      },
      {
        type: ActionType.ESCALATED_TO_POLICE,
        status: ActionStatus.PENDING,
        visibleToReporter: true,
        note: 'Case file prepared for the cybercrime unit (simulation).',
      },
    ],
  },
  {
    key: 'B',
    title: 'Fake overseas job offers - registration fee',
    severity: CaseSeverity.HIGH,
    officer: 4,
    summary:
      'Recruiter email, WhatsApp number and one bank account used to collect visa and training fees.',
    reports: ['B1', 'B2', 'B3', 'B4'],
    statusPath: [CaseStatus.INVESTIGATING],
    actions: [
      {
        type: ActionType.ADVISORY_ISSUED,
        status: ActionStatus.DONE,
        visibleToReporter: true,
        note: 'Public advisory issued: genuine employers never ask for fees before an interview.',
      },
      {
        type: ActionType.PLATFORM_TAKEDOWN_REQUESTED,
        status: ActionStatus.PENDING,
        visibleToReporter: false,
        note: 'Takedown request drafted for the social media recruiting page.',
      },
    ],
  },
  {
    key: 'C',
    title: 'QuickProfit crypto investment scheme',
    severity: CaseSeverity.CRITICAL,
    officer: 0,
    summary: 'Website, signals account and one USDT wallet promising guaranteed returns.',
    reports: ['C1', 'C2', 'C3'],
    statusPath: [],
    actions: [],
  },
  {
    key: 'D',
    title: 'Fake bank officer calls asking for card PIN',
    severity: CaseSeverity.MEDIUM,
    officer: 1,
    summary: 'Caller impersonates a bank fraud department and asks for PIN and SMS codes.',
    notes: ['Both victims blocked their cards in time. Reopen if the number appears again.'],
    reports: ['E1', 'E2'],
    statusPath: [CaseStatus.INVESTIGATING, CaseStatus.RESOLVED],
    daysPerStep: 6,
    actions: [
      {
        type: ActionType.VICTIM_CONTACTED,
        status: ActionStatus.DONE,
        visibleToReporter: true,
        note: 'Victims contacted and advised to block their cards and change PINs.',
      },
      {
        type: ActionType.ESCALATED_TO_BANK,
        status: ActionStatus.DONE,
        visibleToReporter: true,
        note: 'Bank notified about the impersonated helpline number (simulation).',
      },
    ],
  },
  {
    key: 'E',
    title: 'Fake online phone store',
    severity: CaseSeverity.HIGH,
    officer: 0,
    summary: 'Store website took advance bank transfers and never delivered.',
    reports: ['F1', 'F2'],
    daysPerStep: 4,
    statusPath: [
      CaseStatus.INVESTIGATING,
      CaseStatus.ESCALATED,
      CaseStatus.RESOLVED,
      CaseStatus.CLOSED,
    ],
    actions: [
      {
        type: ActionType.PLATFORM_TAKEDOWN_REQUESTED,
        status: ActionStatus.DONE,
        visibleToReporter: true,
        note: 'Hosting provider takedown requested for the store domain (simulation).',
      },
    ],
  },
  {
    key: 'F',
    title: 'Fake card renewal page',
    severity: CaseSeverity.HIGH,
    officer: 3,
    summary:
      'SMS and calls send victims to a copy of a bank page that asks for card number and PIN.',
    reports: ['G1', 'G2', 'G3'],
    statusPath: [CaseStatus.INVESTIGATING, CaseStatus.RESOLVED, CaseStatus.CLOSED],
    daysPerStep: 7,
    actions: [
      {
        type: ActionType.ESCALATED_TO_BANK,
        status: ActionStatus.DONE,
        visibleToReporter: true,
        note: 'Bank informed about the copied page (simulation - no real system contacted).',
      },
    ],
  },
  {
    key: 'G',
    title: 'Rental offers that collect ID documents',
    severity: CaseSeverity.MEDIUM,
    officer: 5,
    summary: 'One email address offers flats and uses the documents of applicants for loans.',
    reports: ['J3', 'J4'],
    statusPath: [CaseStatus.INVESTIGATING, CaseStatus.RESOLVED],
    daysPerStep: 9,
    actions: [
      {
        type: ActionType.VICTIM_CONTACTED,
        status: ActionStatus.DONE,
        visibleToReporter: true,
        note: 'Both victims know how to dispute the contracts that were signed in their name.',
      },
    ],
  },
  {
    key: 'H',
    title: 'Hacked WhatsApp accounts that ask for loans',
    severity: CaseSeverity.LOW,
    officer: 4,
    summary: 'The same message from different hacked accounts, always with one bank account.',
    reports: ['I3', 'I5'],
    statusPath: [CaseStatus.INVESTIGATING],
    actions: [
      {
        type: ActionType.ACCOUNT_FREEZE_REQUESTED,
        status: ActionStatus.PENDING,
        visibleToReporter: true,
        note: 'Freeze request prepared for the receiving bank account (simulation).',
      },
    ],
  },
];
