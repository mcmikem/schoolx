/** @jest-environment node */
import { GET } from "@/app/api/cron/sms-reminders/route";

const fees = jest.fn().mockResolvedValue({ count: 1 });
const absent = jest.fn().mockResolvedValue({ count: 1 });
let rows: Record<string, any[]> = {};

jest.mock("@/lib/sms-automation", () => ({
  sendFeeOverdueReminders: (o: any) => fees(o),
  sendAbsenteeAlert: (o: any) => absent(o),
}));
jest.mock("@/lib/api-utils", () => ({
  requireCronSecretOrDeny: () => ({ ok: true }),
  createServiceRoleClientOrThrow: () => ({
    from: (table: string) => {
      const query: any = {
        select: () => query,
        eq: () => query,
        in: () => query,
        then: (resolve: any) => resolve({ data: rows[table] || [], error: null }),
      };
      return query;
    },
  }),
}));

const run = () => GET({} as any).then((r) => r.json());

beforeEach(() => {
  fees.mockClear();
  absent.mockClear();
});

it("texts nobody when no school switched a reminder on", async () => {
  rows = { schools: [{ id: "a", name: "A" }] };
  await run();
  expect(fees).not.toHaveBeenCalled();
  expect(absent).not.toHaveBeenCalled();
});

it("sends only the reminders each school switched on", async () => {
  rows = {
    sms_triggers: [{ school_id: "a", event_type: "student_absent" }],
    sms_automations: [{ school_id: "b", automation_type: "fee_overdue" }],
    schools: [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
    ],
  };
  await run();
  expect(fees.mock.calls.map((c) => c[0].schoolId)).toEqual(["b"]);
  expect(absent.mock.calls.map((c) => c[0].schoolId)).toEqual(["a"]);
});
