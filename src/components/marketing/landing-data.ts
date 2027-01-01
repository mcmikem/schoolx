import { ALL_PACKS } from "@/lib/modules/catalog";

const documentsPack = ALL_PACKS.find((pack) => pack.key === "documents")!;
const { small, medium, large } = documentsPack.annual_price;
const ugx = (amount: number) => amount.toLocaleString("en-UG");
/** What Starter and pack-buying schools pay a year, by school size. */
export const DOCUMENTS_PRICE = `UGX ${ugx(small)}, ${ugx(medium)} or ${ugx(large)} a year by school size`;

export const ANDROID_APP_URL =
  process.env.NEXT_PUBLIC_ANDROID_APP_URL ||
  "https://github.com/mcmikem/schoolx/releases/download/skoolmate-android-v1.0.0/app-release.apk";
export const modules = [
  { icon: "group", label: "Student & parent records" },
  { icon: "how_to_reg", label: "Attendance and period registers" },
  { icon: "fact_check", label: "Exams, grades, and report cards" },
  { icon: "payments", label: "Fees, payroll, and budgets" },
  { icon: "assignment", label: "UNEB candidate lists and headcount sheets" },
  { icon: "sms", label: "Bulk SMS, alerts, and parent portal" },
];

export const plans = [
  {
    name: "Starter",
    price: "UGX 1,400",
    cadence: "per student/term",
    bestFor: "Run the office · up to 200 students",
    contrastLabel: "≈ 470 UGX/student/month — less than a soda",
    promoBadge: "30% OFF",
    features: [
      "Fees and receipts",
      "Daily attendance",
      "Marks and report cards",
      "3 office logins, teachers unlimited",
      "100 SMS a term",
      "Setup help on WhatsApp",
    ],
    lossItems: [
      "No parent portal",
      "No expenses, budget or timetable",
      `Letters and exam paper printing cost extra: UGX ${ugx(small)} to ${ugx(large)} a year`,
    ],
  },
  {
    name: "Growth",
    price: "UGX 2,450",
    cadence: "per student/term",
    bestFor: "Keep parents paying · any size",
    contrastLabel: "≈ 820 UGX/student/month — less than a chapati a day",
    promoBadge: "30% OFF",
    features: [
      "Everything in Starter",
      "Parent portal",
      "Letters, circulars and exam paper printing",
      "500 SMS a term",
      "Expenses and budget",
      "Timetable and class performance",
      "10 office logins",
      "Setup help by phone",
    ],
    featured: true,
    lossItems: ["No boarding, transport, library or health", "No payroll or staff leave"],
  },
  {
    name: "Enterprise",
    price: "UGX 3,850",
    cadence: "per student/term",
    bestFor: "Run the whole school · any size",
    contrastLabel: "≈ 1,280 UGX/student/month — less than a bottle of water a day",
    promoBadge: "30% OFF",
    features: [
      "Everything in Growth",
      "Boarding, transport, library and health",
      "Payroll and staff leave",
      "UNEB candidate lists and headcount sheets",
      "2,000 SMS a term",
      "Unlimited office logins",
      "A setup visit and staff training",
    ],
  },
  {
    name: "Lifetime",
    price: "UGX 8-15M",
    cadence: "one-time",
    description: "Ownership, no monthly fees",
    contrastLabel: "≈ 2 years of Enterprise — own it forever",
    features: [
      "All Enterprise features",
      "Source code license",
      "On-premise deployment",
      "White-label option",
      "2-day dedicated onboarding",
      "1-year support included",
      "By application only",
    ],
  },
];

export const securityDetails = [
  {
    icon: "fingerprint",
    title: "Who can see what",
    desc: "Staff and parents each get a view made for their role: teachers see their classes, parents their children, bursars the fees.",
  },
  {
    icon: "admin_panel_settings",
    title: "Data ownership",
    desc: "Schools retain ownership of their records. Authorized school users can request exports, and schools can arrange return or deletion reviews when service ends, subject to legal retention duties and the school agreement.",
  },
  {
    icon: "security",
    title: "Infrastructure security",
    desc: "SkoolMate uses managed cloud services and account access controls. Ask us for current hosting, backup, security, and processing-location details.",
  },
  {
    icon: "gavel",
    title: "Uganda compliance",
    desc: "Built to align with Uganda's Data Protection and Privacy Act, 2019.",
  },
  {
    icon: "devices",
    title: "Device safety",
    desc: "Sessions expire after inactivity. Each login requires authentication. If a teacher loses their phone, you can revoke their access instantly from the dashboard without affecting anyone else.",
  },
  {
    icon: "history",
    title: "Audit trail",
    desc: "Important changes are logged with who made them and when, which makes mistakes easier to trace.",
  },
];

export const faqItems = [
  {
    q: "Do I need internet to use SkoolMate OS?",
    a: "SkoolMate OS works best with internet, but all plans include offline mode. Teachers can mark attendance and enter grades without connection, and everything syncs automatically when internet returns.",
  },
  {
    q: "Can I import my existing student data?",
    a: "Yes. You can upload student records via CSV/Excel during setup. Our team can also help migrate data from your current system at no extra cost.",
  },
  {
    q: "What happens if I cancel my subscription?",
    a: "When service ends, the school can request an export or deletion review. We handle school data according to the agreement, applicable retention duties, and the documented return or deletion process. Contact us to confirm timing.",
  },
  {
    q: "Will it work on my phone?",
    a: "Yes. SkoolMate OS is fully responsive and works on any smartphone, tablet, or computer. The mobile experience is optimised for teachers marking attendance on the go.",
  },
  {
    q: "What's the difference between Full Suite and Modular billing?",
    a: "Both give you the same SkoolMate features, just different ways to pay. Full Suite is our standard model: pick a plan (Starter, Growth, or Enterprise) and pay per student per term — all features in that tier are included automatically. Modular is an alternative: core modules are free based on your school size, and you add individual modules at annual prices. You're never charged both ways. You can switch between modes in Settings at any time.",
  },
  {
    q: "How long does setup take?",
    a: "Most schools are up and running in under 5 minutes. Add your school name, create classes, and you can start recording attendance immediately. Full setup with all students typically takes one afternoon.",
  },
  {
    q: "Is there training for our staff?",
    a: "Yes. We provide free onboarding via WhatsApp or in-person for schools in Uganda. We also have video tutorials and a help section inside the dashboard.",
  },
];

export const storyMoments = [
  "Registers getting lost between offices and classrooms.",
  "Marks being calculated late into the night before report deadlines.",
  "Report cards taking weeks because the workflow lives in separate books and spreadsheets.",
  "Headteachers making serious decisions without a clear view of attendance, fees, or performance.",
];

export const storyPrinciples = [
  { icon: "school", label: "Simple enough for any teacher to use" },
  { icon: "wifi_off", label: "Reliable even when the internet is not" },
  { icon: "hub", label: "Attendance, marks, fees, and messages in one place" },
  { icon: "timer", label: "Saves time instead of creating more admin work" },
];
