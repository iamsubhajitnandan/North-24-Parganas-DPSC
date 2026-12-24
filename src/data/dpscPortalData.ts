import dpscPrimaryLearningImg from '../assets/images/dpsc_primary_learning_1798128584788.jpg';
import dpscBookDistributionImg from '../assets/images/dpsc_book_distribution_1798141282098.jpg';
import dpscClassroomLessonImg from '../assets/images/dpsc_classroom_lesson_1798141280609.jpg';

export type PortalLang = 'en' | 'bn';
export type FontScale = 'sm' | 'md' | 'lg';
export type ServiceModalType =
  | 'appointment'
  | 'circles'
  | 'teachers'
  | 'mdm'
  | 'grievance'
  | 'rti'
  | 'gallery'
  | null;

export interface ClrcCircle {
  id: string;
  name: string;
  subDivision: 'Barasat Sadar' | 'Barrackpore' | 'Basirhat' | 'Bongaon' | 'Bidhannagar';
  circleCode: string;
  siDesignation: string;
  address: string;
  schoolsCount: number;
  teachersCount: number;
  phone: string;
  email: string;
}

export interface PrescribedForm {
  id: string;
  formCode: string;
  title: string;
  titleBn: string;
  department: string;
  fileSize: string;
  updatedOn: string;
  description: string;
  fieldsSummary: string[];
}

export interface GalleryItem {
  id: string;
  src: string;
  title: string;
  titleBn: string;
  caption: string;
  date: string;
  location: string;
}

export interface GrievanceSubmission {
  id: string;
  trackingId: string;
  applicantName: string;
  designation: string;
  phone: string;
  email: string;
  subDivision: string;
  circle: string;
  category: string;
  subject: string;
  description: string;
  status: 'Registered & Forwarded' | 'Under Verification' | 'Resolved';
  submittedAt: string;
}

export interface AppointmentSubmission {
  id: string;
  refId: string;
  applicantName: string;
  designation: string;
  schoolOrOrg: string;
  circle: string;
  phone: string;
  preferredDate: string;
  purpose: string;
  details: string;
  status: 'Pending Review' | 'Scheduled' | 'Completed';
  submittedAt: string;
}

export const SUB_DIVISIONS = [
  'All',
  'Barasat Sadar',
  'Barrackpore',
  'Basirhat',
  'Bongaon',
  'Bidhannagar',
] as const;

export const CLRC_CIRCLES: ClrcCircle[] = [
  {
    id: 'clrc-01',
    name: 'Barasat East Circle',
    subDivision: 'Barasat Sadar',
    circleCode: 'N24-BRS-E',
    siDesignation: 'SI of Schools, Barasat East',
    address: 'CLRC Bhavan, Champadali More, Barasat, Kolkata - 700124',
    schoolsCount: 74,
    teachersCount: 318,
    phone: '033-2552-4108',
    email: 'si.barasateast@dpscn24pgs.gov.in',
  },
  {
    id: 'clrc-02',
    name: 'Barasat West Circle',
    subDivision: 'Barasat Sadar',
    circleCode: 'N24-BRS-W',
    siDesignation: 'SI of Schools, Barasat West',
    address: 'Jessore Road, Dakbungalow More, Barasat, Kolkata - 700124',
    schoolsCount: 68,
    teachersCount: 294,
    phone: '033-2552-6821',
    email: 'si.barasatwest@dpscn24pgs.gov.in',
  },
  {
    id: 'clrc-03',
    name: 'Habra Circle',
    subDivision: 'Barasat Sadar',
    circleCode: 'N24-HBR-01',
    siDesignation: 'SI of Schools, Habra',
    address: 'Station Road, Near Habra Municipality, Habra - 743263',
    schoolsCount: 82,
    teachersCount: 342,
    phone: '03216-237412',
    email: 'si.habra@dpscn24pgs.gov.in',
  },
  {
    id: 'clrc-04',
    name: 'Barrackpore North Circle',
    subDivision: 'Barrackpore',
    circleCode: 'N24-BKP-N',
    siDesignation: 'SI of Schools, Barrackpore North',
    address: 'S.N. Banerjee Road, Chiriamore, Barrackpore, Kolkata - 700120',
    schoolsCount: 79,
    teachersCount: 365,
    phone: '033-2592-1940',
    email: 'si.barrackporen@dpscn24pgs.gov.in',
  },
  {
    id: 'clrc-05',
    name: 'Panihati Circle',
    subDivision: 'Barrackpore',
    circleCode: 'N24-PNH-01',
    siDesignation: 'SI of Schools, Panihati',
    address: 'B.T. Road, Sodepur Traffic More, Kolkata - 700110',
    schoolsCount: 64,
    teachersCount: 286,
    phone: '033-2565-3310',
    email: 'si.panihati@dpscn24pgs.gov.in',
  },
  {
    id: 'clrc-06',
    name: 'Dum Dum Circle',
    subDivision: 'Barrackpore',
    circleCode: 'N24-DMD-01',
    siDesignation: 'SI of Schools, Dum Dum',
    address: 'Nagerbazar, Jessore Road, South Dum Dum, Kolkata - 700074',
    schoolsCount: 71,
    teachersCount: 334,
    phone: '033-2551-7724',
    email: 'si.dumdum@dpscn24pgs.gov.in',
  },
  {
    id: 'clrc-07',
    name: 'Basirhat South Circle',
    subDivision: 'Basirhat',
    circleCode: 'N24-BSR-S',
    siDesignation: 'SI of Schools, Basirhat South',
    address: 'College Para, Itinda Road, Basirhat - 743411',
    schoolsCount: 88,
    teachersCount: 356,
    phone: '03217-265219',
    email: 'si.basirhats@dpscn24pgs.gov.in',
  },
  {
    id: 'clrc-08',
    name: 'Baduria Circle',
    subDivision: 'Basirhat',
    circleCode: 'N24-BDR-01',
    siDesignation: 'SI of Schools, Baduria',
    address: 'Baduria Block Development Complex, Baduria - 743401',
    schoolsCount: 76,
    teachersCount: 310,
    phone: '03217-234105',
    email: 'si.baduria@dpscn24pgs.gov.in',
  },
  {
    id: 'clrc-09',
    name: 'Hasnabad Circle',
    subDivision: 'Basirhat',
    circleCode: 'N24-HSN-01',
    siDesignation: 'SI of Schools, Hasnabad',
    address: 'Taki Road, Near Hasnabad BDO Office, Hasnabad - 743426',
    schoolsCount: 69,
    teachersCount: 274,
    phone: '03217-236890',
    email: 'si.hasnabad@dpscn24pgs.gov.in',
  },
  {
    id: 'clrc-10',
    name: 'Bongaon North Circle',
    subDivision: 'Bongaon',
    circleCode: 'N24-BNG-N',
    siDesignation: 'SI of Schools, Bongaon North',
    address: 'Court Road, Motiganj, Bongaon - 743235',
    schoolsCount: 84,
    teachersCount: 348,
    phone: '03215-255418',
    email: 'si.bongaonn@dpscn24pgs.gov.in',
  },
  {
    id: 'clrc-11',
    name: 'Gaighata Circle',
    subDivision: 'Bongaon',
    circleCode: 'N24-GGH-01',
    siDesignation: 'SI of Schools, Gaighata',
    address: 'Chandpara Bazar, Jessore Road, Gaighata - 743245',
    schoolsCount: 72,
    teachersCount: 298,
    phone: '03215-251042',
    email: 'si.gaighata@dpscn24pgs.gov.in',
  },
  {
    id: 'clrc-12',
    name: 'Bidhannagar Circle',
    subDivision: 'Bidhannagar',
    circleCode: 'N24-BDN-01',
    siDesignation: 'SI of Schools, Bidhannagar',
    address: 'Bikash Bhavan Annex, Sector-II, Salt Lake, Kolkata - 700091',
    schoolsCount: 54,
    teachersCount: 268,
    phone: '033-2337-4910',
    email: 'si.bidhannagar@dpscn24pgs.gov.in',
  },
  {
    id: 'clrc-13',
    name: 'Rajarhat Circle',
    subDivision: 'Bidhannagar',
    circleCode: 'N24-RJH-01',
    siDesignation: 'SI of Schools, Rajarhat',
    address: 'Rajarhat Chowmatha, Near Block Office, Kolkata - 700135',
    schoolsCount: 66,
    teachersCount: 304,
    phone: '033-2573-6120',
    email: 'si.rajarhat@dpscn24pgs.gov.in',
  },
];

export const PRESCRIBED_FORMS: PrescribedForm[] = [
  {
    id: 'frm-01',
    formCode: 'DPSC-FRM-01',
    title: 'Primary Teacher Leave Application (Medical / Commuted / Maternity / Child Care)',
    titleBn: 'প্রাথমিক শিক্ষক ছুটির আবেদনপত্র (মেডিকেল / কমিউটেড / মাতৃত্বকালীন / সিসিএল)',
    department: 'Establishment Cell',
    fileSize: '184 KB',
    updatedOn: '14-03-2026',
    description:
      'Prescribed proforma under West Bengal Primary Education (Leave of Teachers) Rules for submission through Head Teacher and SI of Schools.',
    fieldsSummary: [
      'Teacher Name & i-OSMS Employee ID',
      'School Name, UDISE Code & CLRC Circle',
      'Nature of Leave & Exact Dates',
      'Medical Certificate / Fitness Certificate Attachment Checklist',
      'Counter-signature of Head Teacher & SI of Schools',
    ],
  },
  {
    id: 'frm-02',
    formCode: 'DPSC-FRM-02',
    title: 'GPF Refundable Advance & Final Withdrawal Application Form',
    titleBn: 'জিপিএফ অগ্রিম ও চূড়ান্ত উত্তোলনের আবেদনপত্র',
    department: 'Accounts & Provident Fund Cell',
    fileSize: '240 KB',
    updatedOn: '02-04-2026',
    description:
      'Standard application format for Primary School Teachers seeking refundable/non-refundable General Provident Fund advance or final closure upon retirement.',
    fieldsSummary: [
      'GPF Account Number & Latest Closing Balance',
      'Purpose of Withdrawal (Medical / Housing / Education / Superannuation)',
      'Bank Account & IFSC Verification Mandate',
      'SI of Schools Verification & Forwarding Endorsement',
    ],
  },
  {
    id: 'frm-03',
    formCode: 'DPSC-FRM-03',
    title: 'Mutual & General Transfer No-Objection & PTR Declaration Proforma',
    titleBn: 'সাধারণ ও মিউচুয়াল বদলির অনাপত্তিপত্র ও পিটিআর ঘোষণা ফর্ম',
    department: 'Transfer & Posting Cell',
    fileSize: '215 KB',
    updatedOn: '20-04-2026',
    description:
      'Supporting school-level Pupil-Teacher Ratio (PTR) certification and Head Teacher declaration required alongside Utsashree online transfer applications.',
    fieldsSummary: [
      'Current School Roll Strength (Classes PP to V)',
      'Sanctioned vs Existing Teacher Strength',
      'Date of Confirmation & Length of Continuous Service',
      'Preferred Circle / School Choices (up to 3)',
    ],
  },
  {
    id: 'frm-04',
    formCode: 'DPSC-FRM-04',
    title: 'Pension, Gratuity & Family Pension Sanction Checklist (e-Pension)',
    titleBn: 'পেনশন, গ্র্যাচুইটি ও পারিবারিক পেনশন অনুমোদন চেকলিস্ট (ই-পেনশন)',
    department: 'Pension Cell',
    fileSize: '310 KB',
    updatedOn: '10-04-2026',
    description:
      'Comprehensive document bundle checklist for retiring primary teachers to initiate seamless e-Pension processing 12 months prior to superannuation.',
    fieldsSummary: [
      'Original Service Book & ROPA 1998 / 2009 / 2019 Option Forms',
      'Joint Photograph with Spouse & Nominee Form',
      'No-Liability & Overdrawal Clearance Certificate',
      'Last Pay Certificate (LPC) & Aadhaar-linked Bank Details',
    ],
  },
  {
    id: 'frm-05',
    formCode: 'DPSC-FRM-05',
    title: 'Head Teacher (HT) Promotion & Panel Inclusion Proforma',
    titleBn: 'প্রধান শিক্ষক (HT) পদোন্নতি ও প্যানেলভুক্তির আবেদন ফর্ম',
    department: 'Establishment Cell',
    fileSize: '196 KB',
    updatedOn: '01-04-2026',
    description:
      'Service particulars verification sheet for senior Assistant Teachers applying for Circle-wise Head Teacher gradation and empanelment.',
    fieldsSummary: [
      'Date of First Appointment & Training Completion (PTTI / D.El.Ed.)',
      'Academic Qualification Testimonials',
      'School Joining History Across Circles',
      'SI of Schools Seniority Endorsement',
    ],
  },
  {
    id: 'frm-06',
    formCode: 'DPSC-RTI-A',
    title: 'Right to Information Act, 2005 — Application Form-A',
    titleBn: 'তথ্য জানার অধিকার আইন, ২০০৫ — আবেদন ফর্ম-ক',
    department: 'RTI & Public Information Cell',
    fileSize: '142 KB',
    updatedOn: '15-01-2026',
    description:
      'Official RTI Form-A addressed to the State Public Information Officer (SPIO), North 24 Parganas DPSC, along with Court Fee Stamp / IPO instructions.',
    fieldsSummary: [
      'Applicant Full Name & Postal Address',
      'Particulars of Information Requested & Period',
      'Fee Payment Details (Rs. 10/- Court Fee Stamp or IPO / Cash Challan)',
      'BPL Exemption Supporting Certificate (if applicable)',
    ],
  },
];

export const GALLERY_ITEMS: GalleryItem[] = [
  {
    id: 'gal-1',
    src: dpscPrimaryLearningImg,
    title: 'Foundational Reading Circle — Barasat Sadar Primary Cluster',
    titleBn: 'বুনিয়াদি পাঠচক্র — বারাসাত সদর প্রাথমিক ক্লাস্টার',
    caption:
      'Students participating in morning open-veranda reading sessions using state-issued illustrated Bengali textbooks under the Foundational Literacy & Numeracy (FLN) drive.',
    date: '14 March 2026',
    location: 'Barasat East CLRC, North 24 Parganas',
  },
  {
    id: 'gal-2',
    src: dpscBookDistributionImg,
    title: 'Book Day & Free Textbook Distribution Ceremony 2026',
    titleBn: 'বই দিবস ও বিনামূল্যে পাঠ্যপুস্তক বিতরণ অনুষ্ঠান ২০২৬',
    caption:
      'Primary educators handing over fresh sets of "Amar Boi" and "Butterfly" textbooks to young learners on the inaugural day of the academic session.',
    date: '02 January 2026',
    location: 'Basirhat South Circle, North 24 Parganas',
  },
  {
    id: 'gal-3',
    src: dpscClassroomLessonImg,
    title: 'Joyful Classroom Pedagogy & Visual Learning Aid Initiative',
    titleBn: 'আনন্দদায়ক শ্রেণিকক্ষ শিক্ষণ ও দৃশ্যমান শিক্ষা উপকরণ উদ্যোগ',
    caption:
      'Interactive environmental studies ("Amader Paribesh") lesson conducted with illustrated chalkboard diagrams and regional maps across government primary classrooms.',
    date: '19 February 2026',
    location: 'Barrackpore North CLRC, North 24 Parganas',
  },
];

export const WB_GOVT_LINKS = [
  { label: 'West Bengal Government Portal (Egiye Bangla)', href: 'https://wb.gov.in' },
  { label: 'Banglar Shiksha (School Education Dept.)', href: 'https://banglarshiksha.wb.gov.in' },
  { label: 'West Bengal Board of Primary Education (WBBPE)', href: 'https://wbbpe.wb.gov.in' },
  { label: 'WB IFMS (Salary & Treasury Gateway)', href: 'https://wbifms.gov.in' },
  { label: 'PM POSHAN (Mid-Day Meal Portal, WB)', href: 'https://mdm.wbsed.gov.in' },
];

export const MDM_WEEKLY_MENU = [
  { day: 'Monday', menu: 'Steamed Rice, Musur Dal, Seasonal Vegetable Curry (Aloo-Posto / Kumro)' },
  { day: 'Tuesday', menu: 'Steamed Rice, Soybean Curry with Potatoes, Mixed Greens / Chana Dal' },
  { day: 'Wednesday', menu: 'Steamed Rice, Egg Curry (1 Boiled Egg per student) & Dal' },
  { day: 'Thursday', menu: 'Khichuri with Mixed Seasonal Vegetables & Fried Potato / Labra' },
  { day: 'Friday', menu: 'Steamed Rice, Mug Dal, Seasonal Vegetable & Local Fish / Egg Substitute' },
  { day: 'Saturday', menu: 'Steamed Rice, Cholar Dal / Mixed Curry & Seasonal Fruit (as per grant)' },
];

export const RTI_OFFICERS = [
  {
    role: 'First Appellate Authority (FAA)',
    designation: 'Chairman, North 24 Parganas DPSC',
    room: 'Room No. 201, Sikshabhaban, 97/97A K.N.C. Road, Barasat – 700124',
    phone: '033-2552-3194',
  },
  {
    role: 'State Public Information Officer (SPIO)',
    designation: 'Secretary, North 24 Parganas DPSC',
    room: 'Room No. 104, Sikshabhaban, Barasat – 700124',
    phone: '033-2552-3195',
  },
  {
    role: 'Assistant Public Information Officer (APIO)',
    designation: 'Head Assistant (Establishment), N24P DPSC',
    room: 'Room No. 102, RTI Counter, Sikshabhaban, Barasat – 700124',
    phone: '033-2552-3195 (Ext. 12)',
  },
];

export const PORTAL_TEXT = {
  en: {
    govtTop: 'Government of West Bengal  |  Department of School Education',
    skipToContent: 'Skip to Main Content',
    highContrast: 'High Contrast',
    normalContrast: 'Standard View',
    officialLogin: 'Official Login',
    councilTitle: 'North 24 Parganas District Primary School Council',
    councilSubtitle: 'Department of School Education, Government of West Bengal',
    searchPlaceholder: 'Search notices, memo numbers, circles, or forms...',
    searchButton: 'Search',
    nav: {
      home: 'Home',
      about: 'About DPSC',
      notices: 'Notices & Orders',
      appointment: 'Chairman Appointment',
      teachers: "Teachers' Corner",
      circles: 'Circles (CLRC)',
      downloads: 'Downloads',
      rti: 'RTI',
      sports2026: '42nd Sports 2026',
      contact: 'Contact',
    },
    tickerLabel: 'Latest Circulars',
    heroKicker: 'Statutory Body under West Bengal Primary Education Act, 1973',
    heroTitle: 'Advancing Equitable Primary Education Across North 24 Parganas',
    heroDesc:
      'Administering 3,642 government-aided primary schools across 62 Circle Level Resource Centres with transparent teacher governance, free textbooks, and universal midday nutrition.',
    heroPrimaryCta: 'Browse Notices & Orders',
    heroAppointmentCta: 'Appointment with Chairman',
    heroSportsCta: '42nd Annual Sports 2026',
    quickActions: {
      notices: {
        title: 'Latest Notices',
        desc: 'Official circulars, memos, and holiday directives',
      },
      sports: {
        title: '42nd Annual Sports 2026',
        desc: 'Final results, medal tally & digital certificates',
      },
      grievance: {
        title: 'Online Grievance',
        desc: 'File service, salary, or school grievances online',
      },
      downloads: {
        title: 'Download Forms',
        desc: 'Leave, GPF, e-Pension, Transfer & RTI Form-A',
      },
    },
    stats: {
      schools: 'Total Primary Schools',
      schoolsSub: 'Govt. Aided & Sponsored',
      teachers: 'Total Teachers',
      teachersSub: 'Head & Assistant Teachers',
      circles: 'Total Circles (CLRC)',
      circlesSub: 'Across 5 Sub-Divisions',
      students: 'Total Students',
      studentsSub: 'Enrolled Classes PP–V',
    },
    noticeBoardTitle: 'Official Notice & Circular Board',
    noticeBoardSub:
      'Authentic district orders, memos, transfer notifications, and statutory circulars issued from Sikshabhaban, Barasat.',
    noticeSearchPlaceholder: 'Filter by Memo No., subject, or keyword...',
    viewPdf: 'View / Download PDF',
    leadershipTitle: 'Council Leadership & Institutional Overview',
    leadershipSub:
      'Guided by statutory accountability and dedicated to strengthening foundational education in every block and municipality of North 24 Parganas.',
    aboutTitle: 'About North 24 Parganas DPSC',
    aboutBody1:
      'Constituted under the West Bengal Primary Education Act, 1973, the North 24 Parganas District Primary School Council (headquartered at Sikshabhaban, Barasat) oversees primary education administration across five sub-divisions: Barasat Sadar, Barrackpore, Basirhat, Bongaon, and Bidhannagar.',
    aboutBody2:
      'Working in close coordination with the Department of School Education, West Bengal Board of Primary Education (WBBPE), and 62 Circle Level Resource Centres (CLRCs), the Council manages school recognition, teacher establishment, service welfare, pension sanction, textbook distribution, and PM POSHAN monitoring.',
    servicesTitle: 'Official Services & Public Works',
    servicesSub:
      'Direct digital access to circle directories, teacher service resources, nutrition monitoring, statutory disclosures, and citizen grievance redressal.',
    downloadsTitle: 'Official Forms & Proformas',
    downloadsSub:
      'Standardized downloadable proformas for leave, GPF, transfer, e-Pension, HT promotion, and RTI applications.',
    footerAddressTitle: 'Headquarters Address',
    footerLinksTitle: 'West Bengal Government Portals',
    footerHelplineTitle: 'Helpline & Helpdesk',
    copyright: '© 2026 North 24 Parganas District Primary School Council · n24pgsdpsc.in',
    visitorCounter: 'Portal Visitors',
  },
  bn: {
    govtTop: 'পশ্চিমবঙ্গ সরকার  |  বিদ্যালয় শিক্ষা বিভাগ',
    skipToContent: 'মূল অংশে যান',
    highContrast: 'উচ্চ বৈসাদৃশ্য',
    normalContrast: 'সাধারণ দৃশ্য',
    officialLogin: 'অফিশিয়াল লগইন',
    councilTitle: 'উত্তর ২৪ পরগনা জেলা প্রাথমিক বিদ্যালয় সংসদ',
    councilSubtitle: 'বিদ্যালয় শিক্ষা বিভাগ, পশ্চিমবঙ্গ সরকার',
    searchPlaceholder: 'বিজ্ঞপ্তি, মেমো নম্বর, চক্র বা ফর্ম খুঁজুন...',
    searchButton: 'অনুসন্ধান',
    nav: {
      home: 'হোম',
      about: 'সংসদ পরিচিতি',
      notices: 'বিজ্ঞপ্তি ও নির্দেশ',
      appointment: 'সভাপতির সাক্ষাৎ',
      teachers: 'শিক্ষক কর্নার',
      circles: 'চক্র (CLRC)',
      downloads: 'ডাউনলোড',
      rti: 'আরটিআই',
      sports2026: '৪২তম বার্ষিক ক্রীড়া ২০২৬',
      contact: 'যোগাযোগ',
    },
    tickerLabel: 'সাম্প্রতিক বিজ্ঞপ্তি',
    heroKicker: 'পশ্চিমবঙ্গ প্রাথমিক শিক্ষা আইন, ১৯৭৩-এর অধীনে সংবিধিবদ্ধ সংস্থা',
    heroTitle: 'উত্তর ২৪ পরগনা জুড়ে সমমানের প্রাথমিক শিক্ষার প্রসারে প্রতিশ্রুতিবদ্ধ',
    heroDesc:
      '৬২টি চক্র স্তরীয় সম্পদ কেন্দ্রের (CLRC) মাধ্যমে ৩,৬৪২টি সরকারি সাহায্যপ্রাপ্ত প্রাথমিক বিদ্যালয়ের স্বচ্ছ পরিচালনা, বিনামূল্যে পাঠ্যপুস্তক বিতরণ এবং পিএম পোষণ তদারকি।',
    heroPrimaryCta: 'বিজ্ঞপ্তি ও নির্দেশ দেখুন',
    heroAppointmentCta: 'সভাপতির সাক্ষাতের আবেদন',
    heroSportsCta: '৪২তম বার্ষিক ক্রীড়া ২০২৬',
    quickActions: {
      notices: {
        title: 'সর্বশেষ বিজ্ঞপ্তি',
        desc: 'সরকারি সার্কুলার, মেমো ও ছুটির নির্দেশিকা',
      },
      sports: {
        title: '৪২তম বার্ষিক ক্রীড়া ২০২৬',
        desc: 'চূড়ান্ত ফলাফল, পদক তালিকা ও ডিজিটাল শংসাপত্র',
      },
      grievance: {
        title: 'অনলাইন অভিযোগ',
        desc: 'চাকরি, বেতন বা বিদ্যালয় সংক্রান্ত অভিযোগ জানান',
      },
      downloads: {
        title: 'ফর্ম ডাউনলোড',
        desc: 'ছুটি, জিপিএফ, ই-পেনশন, বদলি ও আরটিআই ফর্ম-ক',
      },
    },
    stats: {
      schools: 'মোট প্রাথমিক বিদ্যালয়',
      schoolsSub: 'সরকারি সাহায্যপ্রাপ্ত ও স্পনসরড',
      teachers: 'মোট শিক্ষক-শিক্ষিকা',
      teachersSub: 'প্রধান ও সহকারী শিক্ষক',
      circles: 'মোট চক্র (CLRC)',
      circlesSub: '৫টি মহকুমা জুড়ে',
      students: 'মোট শিক্ষার্থী',
      studentsSub: 'প্রাক-প্রাথমিক থেকে পঞ্চম শ্রেণি',
    },
    noticeBoardTitle: 'সরকারি বিজ্ঞপ্তি ও সার্কুলার বোর্ড',
    noticeBoardSub:
      'শিক্ষাভবন, বারাসাত থেকে প্রকাশিত প্রামাণ্য জেলা নির্দেশ, মেমো, বদলি বিজ্ঞপ্তি ও সার্কুলার।',
    noticeSearchPlaceholder: 'মেমো নম্বর, বিষয় বা কীওয়ার্ড দিয়ে খুঁজুন...',
    viewPdf: 'পিডিএফ দেখুন / ডাউনলোড',
    leadershipTitle: 'সংসদ নেতৃত্ব ও প্রাতিষ্ঠানিক পরিচিতি',
    leadershipSub:
      'উত্তর ২৪ পরগনার প্রতিটি ব্লক ও পুরসভায় প্রাথমিক শিক্ষার বুনিয়াদ সুদৃঢ় করতে স্বচ্ছ ও দায়িত্বশীল প্রশাসন।',
    aboutTitle: 'উত্তর ২৪ পরগনা জেলা প্রাথমিক বিদ্যালয় সংসদ সম্পর্কে',
    aboutBody1:
      'পশ্চিমবঙ্গ প্রাথমিক শিক্ষা আইন, ১৯৭৩ অনুসারে গঠিত উত্তর ২৪ পরগনা জেলা প্রাথমিক বিদ্যালয় সংসদ (সদর দপ্তর: শিক্ষাভবন, বারাসাত) জেলার ৫টি মহকুমা—বারাসাত সদর, ব্যারাকপুর, বসিরহাট, বনগাঁ ও বিধাননগরে প্রাথমিক শিক্ষা প্রশাসন পরিচালনা করে।',
    aboutBody2:
      'বিদ্যালয় শিক্ষা বিভাগ, পশ্চিমবঙ্গ প্রাথমিক শিক্ষা পর্ষদ (WBBPE) এবং ৬২টি চক্রের (CLRC) সমন্বয়ে বিদ্যালয় অনুমোদন, শিক্ষক নিয়োগ ও বদলি, বেতন-পেনশন নিষ্পত্তি, পাঠ্যপুস্তক বিতরণ এবং পিএম পোষণ তদারকি করা হয়।',
    servicesTitle: 'সরকারি পরিষেবা ও জনকল্যাণমূলক কাজ',
    servicesSub:
      'চক্র ডিরেক্টরি, শিক্ষক পরিষেবা, মিড-ডে মিল তদারকি, আরটিআই প্রকাশনা ও অভিযোগ নিষ্পত্তির সরাসরি ডিজিটাল মাধ্যম।',
    downloadsTitle: 'সরকারি ফর্ম ও প্রোফর্মা',
    downloadsSub:
      'ছুটি, জিপিএফ, বদলি, ই-পেনশন, প্রধান শিক্ষক পদোন্নতি ও আরটিআই আবেদনের অনুমোদিত ফর্ম।',
    footerAddressTitle: 'সদর দপ্তরের ঠিকানা',
    footerLinksTitle: 'পশ্চিমবঙ্গ সরকারের পোর্টাল',
    footerHelplineTitle: 'হেল্পলাইন ও সহায়তা কেন্দ্র',
    copyright: '© ২০২৬ উত্তর ২৪ পরগনা জেলা প্রাথমিক বিদ্যালয় সংসদ · n24pgsdpsc.in',
    visitorCounter: 'মোট দর্শক',
  },
} as const;

export function downloadPrescribedFormText(form: PrescribedForm): void {
  const lines = [
    '================================================================',
    '  NORTH 24 PARGANAS DISTRICT PRIMARY SCHOOL COUNCIL (DPSC)',
    '  Sikshabhaban, 97/97A K.N.C. Road, Barasat, Kolkata - 700124',
    '  Department of School Education, Government of West Bengal',
    '================================================================',
    '',
    `FORM CODE   : ${form.formCode}`,
    `DEPARTMENT  : ${form.department}`,
    `UPDATED ON  : ${form.updatedOn}`,
    `TITLE       : ${form.title}`,
    `BENGALI     : ${form.titleBn}`,
    '',
    'DESCRIPTION:',
    form.description,
    '',
    'REQUIRED PARTICULARS / ENCLOSURES:',
    ...form.fieldsSummary.map((f, idx) => `  ${idx + 1}. ${f}`),
    '',
    '----------------------------------------------------------------',
    'Applicant Signature & Date: ____________________________________',
    'Head Teacher / TIC Endorsement: ________________________________',
    'SI of Schools (CLRC) Verification: _____________________________',
    '----------------------------------------------------------------',
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${form.formCode}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
