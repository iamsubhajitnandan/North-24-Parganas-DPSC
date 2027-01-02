import dpscPrimaryLearningImg from '../assets/images/dpsc_primary_learning_1798128584788.jpg';
import dpscBookDistributionImg from '../assets/images/dpsc_book_distribution_1798141282098.jpg';
import dpscClassroomLessonImg from '../assets/images/dpsc_classroom_lesson_1798141280609.jpg';
import {
  NORTH_24_PARGANAS_CIRCLES_BY_SUBDIVISION,
  NORTH_24_PARGANAS_SUBDIVISIONS,
  type North24ParganasSubDivision,
} from './defaults';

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
  subDivision: North24ParganasSubDivision;
  circleCode: string;
  siDesignation: string;
  address?: string;
  schoolsCount?: number;
  teachersCount?: number;
  phone?: string;
  email?: string;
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
  fileUrl?: string;
  fieldsSummary: string[];
  isActive?: boolean;
  updatedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GalleryItem {
  id: string;
  src: string;
  driveUrl?: string;
  title: string;
  titleBn: string;
  caption: string;
  date: string;
  location: string;
  displayOrder?: number;
  isActive?: boolean;
  updatedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GalleryPhotoRecord {
  id: string;
  title: string;
  titleBn?: string;
  caption?: string;
  driveUrl: string;
  imageUrl: string;
  date: string;
  location: string;
  displayOrder: number;
  isActive: boolean;
  updatedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type OfficialFormRecord = PrescribedForm;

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
  status: 'Registered & Forwarded' | 'Under Verification' | 'Action Taken' | 'Resolved' | 'Closed';
  adminRemarks?: string;
  submittedAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GrievanceStatusPublic {
  trackingId: string;
  status: 'Registered & Forwarded' | 'Under Verification' | 'Action Taken' | 'Resolved' | 'Closed';
  category: string;
  subDivision: string;
  circle: string;
  adminRemarks: string;
  submittedAt: string;
  updatedAt?: unknown;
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
  allottedDate?: string;
  purpose: string;
  details: string;
  status: 'Pending Review' | 'Scheduled' | 'Completed';
  adminRemarks?: string;
  submittedAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AppointmentStatusPublic {
  refId: string;
  status: 'Pending Review' | 'Scheduled' | 'Completed';
  purpose: string;
  circle: string;
  preferredDate: string;
  allottedDate: string;
  adminRemarks: string;
  submittedAt: string;
  updatedAt?: unknown;
}

export interface RtiOfficerInfo {
  role: string;
  designation: string;
  room: string;
  phone: string;
}

export interface PortalDetailsConfig {
  officeAddress: string;
  officeHours: string;
  helplinePhone: string;
  officialEmail: string;
  helpdeskNote: string;
  visitingHours: string;
  totalSchools: string;
  totalTeachers: string;
  totalStudents: string;
  rtiOfficers: RtiOfficerInfo[];
  chairmanAppointmentEnabled?: boolean;
  grievanceEnabled?: boolean;
  updatedBy?: string;
  updatedAt?: unknown;
}

export const SUB_DIVISIONS = ['All', ...NORTH_24_PARGANAS_SUBDIVISIONS] as const;

const SUB_DIVISION_CODE_PREFIX: Record<North24ParganasSubDivision, string> = {
  Barasat: 'BRST',
  Barrackpore: 'BKP',
  Basirhat: 'BSRH',
  Bongaon: 'BNGN',
};

export const CLRC_CIRCLES: ClrcCircle[] = NORTH_24_PARGANAS_SUBDIVISIONS.flatMap(
  (subDivision) => {
    const prefix = SUB_DIVISION_CODE_PREFIX[subDivision];
    return NORTH_24_PARGANAS_CIRCLES_BY_SUBDIVISION[subDivision].map((circleName, idx) => ({
      id: `clrc-${prefix.toLowerCase()}-${String(idx + 1).padStart(2, '0')}`,
      name: circleName,
      subDivision,
      circleCode: `N24-${prefix}-${String(idx + 1).padStart(2, '0')}`,
      siDesignation: `SI of Schools, ${circleName}`,
    }));
  }
);

export const PRESCRIBED_FORMS: PrescribedForm[] = [];

export const GALLERY_ITEMS: GalleryItem[] = [
  {
    id: 'gal-1',
    src: dpscPrimaryLearningImg,
    title: 'Foundational Reading Circle — Barasat Primary Cluster',
    titleBn: 'বুনিয়াদি পাঠচক্র — বারাসাত প্রাথমিক ক্লাস্টার',
    caption:
      'Students participating in morning open-veranda reading sessions using state-issued illustrated Bengali textbooks under the Foundational Literacy & Numeracy (FLN) drive.',
    date: '14 March 2026',
    location: 'BARASAT Circle, North 24 Parganas',
  },
  {
    id: 'gal-2',
    src: dpscBookDistributionImg,
    title: 'Book Day & Free Textbook Distribution Ceremony 2026',
    titleBn: 'বই দিবস ও বিনামূল্যে পাঠ্যপুস্তক বিতরণ অনুষ্ঠান ২০২৬',
    caption:
      'Primary educators handing over fresh sets of "Amar Boi" and "Butterfly" textbooks to young learners on the inaugural day of the academic session.',
    date: '02 January 2026',
    location: 'BASIRHAT SOUTH Circle, North 24 Parganas',
  },
  {
    id: 'gal-3',
    src: dpscClassroomLessonImg,
    title: 'Joyful Classroom Pedagogy & Visual Learning Aid Initiative',
    titleBn: 'আনন্দদায়ক শ্রেণিকক্ষ শিক্ষণ ও দৃশ্যমান শিক্ষা উপকরণ উদ্যোগ',
    caption:
      'Interactive environmental studies ("Amader Paribesh") lesson conducted with illustrated chalkboard diagrams and regional maps across government primary classrooms.',
    date: '19 February 2026',
    location: 'BARRACKPORE Circle, North 24 Parganas',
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

export const DPSC_OFFICE_ADDRESS =
  'N/7, KK Mitra Road, Champadali, Banamalipur, Barasat, Kolkata, West Bengal 700124';

export const RTI_OFFICERS: RtiOfficerInfo[] = [
  {
    role: 'First Appellate Authority (FAA)',
    designation: 'Chairman, North 24 Parganas DPSC',
    room: `Room No. 201, ${DPSC_OFFICE_ADDRESS}`,
    phone: '033-2552-3194',
  },
  {
    role: 'State Public Information Officer (SPIO)',
    designation: 'Secretary, North 24 Parganas DPSC',
    room: `Room No. 104, ${DPSC_OFFICE_ADDRESS}`,
    phone: '033-2552-3195',
  },
  {
    role: 'Assistant Public Information Officer (APIO)',
    designation: 'Head Assistant (Establishment), N24P DPSC',
    room: `Room No. 102, RTI Counter, ${DPSC_OFFICE_ADDRESS}`,
    phone: '033-2552-3195 (Ext. 12)',
  },
];

export const DEFAULT_PORTAL_DETAILS: PortalDetailsConfig = {
  officeAddress: DPSC_OFFICE_ADDRESS,
  officeHours:
    'Office Hours: Monday – Friday, 10:30 AM to 5:30 PM (Closed on Saturdays, Sundays & WB Govt. Holidays)',
  helplinePhone: '033-2552-3194 / 3195',
  officialEmail: 'dpscn24pgs@wb.gov.in',
  helpdeskNote:
    `Pension & GPF Helpdesk: Tuesdays & Thursdays, 11:30 AM – 4:00 PM at Room No. 108, ${DPSC_OFFICE_ADDRESS}.`,
  visitingHours: `Mon–Fri, 12:30 PM – 4:00 PM at ${DPSC_OFFICE_ADDRESS}.`,
  totalSchools: '3,642',
  totalTeachers: '14,890+',
  totalStudents: '4,18,500+',
  rtiOfficers: RTI_OFFICERS,
  chairmanAppointmentEnabled: true,
  grievanceEnabled: true,
};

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
      gallery: 'Photo Gallery',
      rti: 'RTI',
      sports2026: '42nd Sports 2026',
      contact: 'Contact',
    },
    tickerLabel: 'Latest Circulars',
    heroKicker: 'Statutory Body under West Bengal Primary Education Act, 1973',
    heroTitle: 'District Primary School Council (DPSC), North 24 Parganas',
    heroDesc:
      'Administering 3,642 government-aided primary schools across 57 Circle Level Resource Centres with transparent teacher governance, free textbooks, and universal midday nutrition.',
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
      circlesSub: 'Across 4 Sub-Divisions',
      students: 'Total Students',
      studentsSub: 'Enrolled Classes PP–V',
    },
    noticeBoardTitle: 'Official Notice & Circular Board',
    noticeBoardSub:
      'Authentic district orders, memos, transfer notifications, and statutory circulars issued from N/7, KK Mitra Road, Champadali, Banamalipur, Barasat, Kolkata, West Bengal 700124.',
    noticeSearchPlaceholder: 'Filter by Memo No., subject, or keyword...',
    viewPdf: 'View / Download PDF',
    leadershipTitle: 'Council Leadership & Institutional Overview',
    leadershipSub:
      'Guided by statutory accountability and dedicated to strengthening foundational education in every block and municipality of North 24 Parganas.',
    aboutTitle: 'About North 24 Parganas DPSC',
    aboutBody1:
      'Constituted under the West Bengal Primary Education Act, 1973, the North 24 Parganas District Primary School Council (headquartered at N/7, KK Mitra Road, Champadali, Banamalipur, Barasat, Kolkata, West Bengal 700124) oversees primary education administration across four sub-divisions: Barasat, Barrackpore, Basirhat, and Bongaon.',
    aboutBody2:
      'Working in close coordination with the Department of School Education, West Bengal Board of Primary Education (WBBPE), and 57 Circle Level Resource Centres (CLRCs), the Council manages school recognition, teacher establishment, service welfare, pension sanction, textbook distribution, and PM POSHAN monitoring.',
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
      gallery: 'ফটো গ্যালারি',
      rti: 'আরটিআই',
      sports2026: '৪২তম বার্ষিক ক্রীড়া ২০২৬',
      contact: 'যোগাযোগ',
    },
    tickerLabel: 'সাম্প্রতিক বিজ্ঞপ্তি',
    heroKicker: 'পশ্চিমবঙ্গ প্রাথমিক শিক্ষা আইন, ১৯৭৩-এর অধীনে সংবিধিবদ্ধ সংস্থা',
    heroTitle: 'উত্তর ২৪ পরগনা জেলা প্রাথমিক বিদ্যালয় সংসদ (DPSC)',
    heroDesc:
      '৫৭টি চক্র স্তরীয় সম্পদ কেন্দ্রের (CLRC) মাধ্যমে ৩,৬৪২টি সরকারি সাহায্যপ্রাপ্ত প্রাথমিক বিদ্যালয়ের স্বচ্ছ পরিচালনা, বিনামূল্যে পাঠ্যপুস্তক বিতরণ এবং পিএম পোষণ তদারকি।',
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
      circlesSub: '৪টি মহকুমা জুড়ে',
      students: 'মোট শিক্ষার্থী',
      studentsSub: 'প্রাক-প্রাথমিক থেকে পঞ্চম শ্রেণি',
    },
    noticeBoardTitle: 'সরকারি বিজ্ঞপ্তি ও সার্কুলার বোর্ড',
    noticeBoardSub:
      'এন/৭, কে.কে. মিত্র রোড, চাঁপাডালি, বনমালীপুর, বারাসাত, কলকাতা, পশ্চিমবঙ্গ ৭০০১২৪ থেকে প্রকাশিত প্রামাণ্য জেলা নির্দেশ, মেমো, বদলি বিজ্ঞপ্তি ও সার্কুলার।',
    noticeSearchPlaceholder: 'মেমো নম্বর, বিষয় বা কীওয়ার্ড দিয়ে খুঁজুন...',
    viewPdf: 'পিডিএফ দেখুন / ডাউনলোড',
    leadershipTitle: 'সংসদ নেতৃত্ব ও প্রাতিষ্ঠানিক পরিচিতি',
    leadershipSub:
      'উত্তর ২৪ পরগনার প্রতিটি ব্লক ও পুরসভায় প্রাথমিক শিক্ষার বুনিয়াদ সুদৃঢ় করতে স্বচ্ছ ও দায়িত্বশীল প্রশাসন।',
    aboutTitle: 'উত্তর ২৪ পরগনা জেলা প্রাথমিক বিদ্যালয় সংসদ সম্পর্কে',
    aboutBody1:
      'পশ্চিমবঙ্গ প্রাথমিক শিক্ষা আইন, ১৯৭৩ অনুসারে গঠিত উত্তর ২৪ পরগনা জেলা প্রাথমিক বিদ্যালয় সংসদ (সদর দপ্তর: এন/৭, কে.কে. মিত্র রোড, চাঁপাডালি, বনমালীপুর, বারাসাত, কলকাতা, পশ্চিমবঙ্গ ৭০০১২৪) জেলার ৪টি মহকুমা—বারাসাত, ব্যারাকপুর, বসিরহাট ও বনগাঁ-তে প্রাথমিক শিক্ষা প্রশাসন পরিচালনা করে।',
    aboutBody2:
      'বিদ্যালয় শিক্ষা বিভাগ, পশ্চিমবঙ্গ প্রাথমিক শিক্ষা পর্ষদ (WBBPE) এবং ৫৭টি চক্রের (CLRC) সমন্বয়ে বিদ্যালয় অনুমোদন, শিক্ষক নিয়োগ ও বদলি, বেতন-পেনশন নিষ্পত্তি, পাঠ্যপুস্তক বিতরণ এবং পিএম পোষণ তদারকি করা হয়।',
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
    '  N/7, KK Mitra Road, Champadali, Banamalipur, Barasat, Kolkata, West Bengal 700124',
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
