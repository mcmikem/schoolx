export const ANDROID_APP_URL =
  process.env.NEXT_PUBLIC_ANDROID_APP_URL ||
  "https://github.com/mcmikem/schoolx/releases/download/skoolmate-android-v1.0.0/app-release.apk";
export const modules = [
  { icon: "group", label: "Student & parent records" },
  { icon: "how_to_reg", label: "Attendance and period registers" },
  { icon: "fact_check", label: "Exams, grades, and report cards" },
  { icon: "payments", label: "Fees, payroll, and budgets" },
  { icon: "assignment", label: "UNEB registration and MoES exports" },
  { icon: "sms", label: "Bulk SMS, alerts, and parent portal" },
];

export const plans = [
  {
    name: "Starter",
    price: "UGX 1,400",
    cadence: "per student/term",
    bestFor: "Rural primary · under 200 students",
    contrastLabel: "≈ 470 UGX/student/month — less than a soda",
    promoBadge: "30% OFF",
    features: [
      "Student records & profiles",
      "Daily attendance",
      "CA entry & report cards",
      "Fee collection & tracking",
      "MTN MoMo + Airtel Money",
      "Offline-first PWA (works without internet)",
      "ID card generation",
      "PDF report card download",
      "Up to 3 admin users",
    ],
    lossItems: [
      "No parent portal — parents can't check results online",
      "No bulk SMS — you type messages one by one",
      "No NCDC syllabus tools — scheme of work stays manual",
      "No UNEB registration — candidates handled offline",
    ],
  },
  {
    name: "Growth",
    price: "UGX 2,450",
    cadence: "per student/term",
    bestFor: "Urban primary · 200-500 students",
    contrastLabel: "≈ 820 UGX/student/month — less than a chapati a day",
    promoBadge: "30% OFF",
    features: [
      "Everything in Starter",
      "Bulk SMS (200/term included)",
      "Parent portal",
      "NCDC syllabus & scheme of work",
      "Lesson plans & homework",
      "Dorm & transport modules",
      "Library management",
      "Budget tracking",
      "Ugandan school-day timetables",
      "KPI dashboards",
      "Up to 10 admin users",
    ],
    featured: true,
    lossItems: [
      "No UNEB registration — candidates need manual handling",
      "No payroll — staff salaries managed elsewhere",
      "No AI insights — trends are calculated by hand",
    ],
  },
  {
    name: "Enterprise",
    price: "UGX 3,850",
    cadence: "per student/term",
    bestFor: "Secondary · 500+ students",
    contrastLabel: "≈ 1,280 UGX/student/month — less than a bottle of water a day",
    promoBadge: "30% OFF",
    features: [
      "Everything in Growth",
      "UNEB candidate registration",
      "MoES exports & board reports",
      "Full payroll management",
      "Staff leave & substitutions",
      "AI insights & DNA analysis",
      "Workflow automation",
      "Full audit logs",
      "Push notifications (web + mobile)",
      "Unlimited admin users",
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
