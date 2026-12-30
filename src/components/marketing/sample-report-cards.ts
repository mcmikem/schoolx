import {
  generateNurseryReportBody,
  generateUgandaPrimaryHTML,
  ugandaDocumentShell,
  type UgandaPrintInput,
} from "@/components/reports/ugandaPrimaryReport";
import { buildSecondarySummaryMarkup, SECONDARY_SUMMARY_STYLES } from "@/lib/secondary-summary-report";

/**
 * Report cards for the public website, drawn by the same code that prints a
 * school's own cards. The school and the pupils are made up.
 */

const school = {
  name: "Sample Hill School",
  address: "P.O. Box 100, Mukono",
  phone: "0700 000000",
  motto: "Learn and serve",
  email: "info@example.com",
  primaryColor: "#0f4c3a",
  logoUrl: "/samples/crest.svg",
  stampUrl: "/samples/stamp.svg",
  sigClassUrl: "/samples/signature-class.svg",
  sigHeadUrl: "/samples/signature-head.svg",
  classTeacherName: "S. Namara",
  headTeacherName: "R. Kiggundu",
};

const subject = (name: string, bot: number, mot: number, eot: number, agg: number, grade: string, initials: string) => {
  const avg = Math.round((bot + mot + eot) / 3);
  const remarks = avg >= 80 ? "Excellent work" : avg >= 70 ? "Very good" : "Good, keep it up";
  return { name, bot, mot, eot, avg, agg, grade, initials, remarks };
};

const primary: UgandaPrintInput = {
  school,
  pupil: {
    name: "Grace Nakimuli",
    studentNumber: "SHS-0142",
    photoUrl: "/samples/pupil-primary.jpg",
    gender: "Female",
    className: "P.6",
    term: 2,
    year: "2027",
    attendancePresent: 61,
    attendanceTotal: 64,
  },
  subjects: [
    subject("English", 82, 85, 88, 1, "D1", "SN"),
    subject("Mathematics", 68, 72, 76, 3, "C3", "JO"),
    subject("Social Studies", 74, 78, 79, 2, "D2", "MA"),
    subject("Science", 80, 84, 86, 1, "D1", "PK"),
  ],
  totals: { midTotal: 304, endTotal: 329, avgMean: 79, aggSum: 7, division: "DIV I" },
  comments: {
    classTeacher: "Grace works hard and helps others in class. Keep practising mathematics.",
    hm: "A very good term. Well done.",
  },
  behaviour: [
    { skill: "Discipline", rating: 5 },
    { skill: "Cleanliness", rating: 4 },
    { skill: "Responsibility", rating: 5 },
    { skill: "Sports", rating: 4 },
  ],
  generatedAt: new Date(2027, 7, 20),
  position: 3,
  classSize: 42,
  termEnds: "20/08/2027",
  feeBalance: 0,
  nextTermBegins: "13/09/2027",
  requirements: ["Ream of paper (1 ream)", "Toilet paper (4 rolls)"],
};

const secondary = buildSecondarySummaryMarkup({
  school: {
    name: school.name,
    phone: school.phone,
    email: school.email,
    logoUrl: school.logoUrl,
    address: school.address,
    motto: school.motto,
    color: school.primaryColor,
    stampUrl: school.stampUrl,
  },
  term: 2,
  year: "2027",
  student: {
    name: "Daniel Okello",
    admissionNo: "SHS-0871",
    className: "S3",
    photoUrl: "/samples/pupil-secondary.jpg",
    status: "",
    result: "",
  },
  subjects: [
    { name: "English Language", a1: 2.5, a2: 2.7, examPercent: 71, project: 78, teacher: "SN" },
    { name: "Mathematics", a1: 2.1, a2: 2.3, examPercent: 64, project: 70, teacher: "JO" },
    { name: "Physics", a1: 2.0, a2: 2.4, examPercent: 58, project: 66, teacher: "PK" },
    { name: "Chemistry", a1: 1.8, a2: 2.2, examPercent: 55, project: 68, teacher: "PK" },
    { name: "Biology", a1: 2.6, a2: 2.8, examPercent: 80, project: 82, teacher: "RT" },
    { name: "Geography", a1: 2.4, a2: 2.4, examPercent: 69, project: 75, teacher: "MA" },
    { name: "History & Political Education", a1: 2.7, a2: 2.9, examPercent: 77, project: 80, teacher: "MA" },
  ],
  classTeacher: {
    name: "S. Namara",
    comment: "Daniel is a steady, careful learner who asks good questions in class.",
    signatureUrl: school.sigClassUrl,
  },
  headTeacher: {
    name: "R. Kiggundu",
    comment: "A strong term. Keep up the effort in the sciences.",
    signatureUrl: school.sigHeadUrl,
  },
  termEnds: "20/08/2027",
  nextTermBegins: "13/09/2027",
  qrSvg: '<img src="/samples/qr.svg" alt="Verification code">',
});

const nursery = generateNurseryReportBody({
  ...primary,
  pupil: {
    ...primary.pupil,
    name: "Liam Mugisha",
    studentNumber: "SHS-1204",
    gender: "Male",
    className: "Top Class",
    photoUrl: "/samples/pupil-nursery.jpg",
  },
  subjects: [
    ["Language development", "secure", "Speaks clearly and names everyday objects."],
    ["Numbers", "developing", "Counts to 20; working on writing numerals."],
    ["Social development", "secure", "Shares and takes turns."],
    ["Health habits", "secure", "Washes hands without being reminded."],
    ["Creative arts", "developing", "Enjoys drawing and singing."],
  ].map(([name, competencyLevel, competencyNotes]) => ({
    name,
    competencyLevel,
    competencyNotes,
    bot: null,
    mot: null,
    eot: null,
    avg: null,
    agg: null,
    grade: "",
    remarks: competencyNotes,
  })),
  comments: { classTeacher: "Liam is happy and curious.", hm: "Well done." },
});

// The revised P1–P3 curriculum is still in draft, so this follows what has been
// published about it: broad learning areas, continuous assessment, no positions.
const lowerPrimary = generateNurseryReportBody({
  ...primary,
  title: "LOWER PRIMARY PROGRESS REPORT",
  pupil: {
    ...primary.pupil,
    name: "Mercy Achieng",
    studentNumber: "SHS-0933",
    className: "P.2",
    photoUrl: "/samples/pupil-lower-primary.jpg",
  },
  subjects: [
    ["Literacy: English", "secure", "Reads short stories aloud with confidence."],
    ["Literacy: Local language", "secure", "Tells a story clearly and in order."],
    ["Mathematics", "developing", "Adds and subtracts to 100; practising place value."],
    ["Religious Education", "secure", "Shows respect and kindness to others."],
    ["Pre-vocational skills", "developing", "Enjoys art, music and games; improving neatness."],
  ].map(([name, competencyLevel, competencyNotes]) => ({
    name,
    competencyLevel,
    competencyNotes,
    bot: null,
    mot: null,
    eot: null,
    avg: null,
    agg: null,
    grade: "",
    remarks: competencyNotes,
  })),
  comments: { classTeacher: "Mercy is a confident reader who helps her friends.", hm: "A very good term. Well done." },
  requirements: ["Ream of paper (1 ream)"],
});

export const SAMPLE_REPORT_CARDS = [
  { id: "primary", label: "Primary (P.1 to P.7)", html: generateUgandaPrimaryHTML(primary) },
  {
    id: "secondary",
    label: "Lower secondary (S1 to S4)",
    html: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${SECONDARY_SUMMARY_STYLES}</style></head><body>${secondary}</body></html>`,
  },
  {
    id: "lower-primary",
    label: "Lower primary, new curriculum (P.1 to P.3, draft guidance)",
    html: ugandaDocumentShell("Lower primary report", lowerPrimary),
  },
  { id: "nursery", label: "Nursery", html: ugandaDocumentShell("Nursery report", nursery) },
];
