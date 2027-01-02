import { summariseLedger } from "@/lib/fee-ledger";
import { applicableParentFees } from "@/lib/parent-portal";

describe("credit brought forward", () => {
  const fees = [{ id: "t", name: "Tuition", amount: 500000, class_id: "p2", term: 3 }];

  it("comes off what the parent is shown", () => {
    const rows = applicableParentFees(fees as never, { class_id: "p2", opening_balance: -100000 });
    expect(rows.reduce((sum, row) => sum + Number(row.amount), 0)).toBe(400000);
    expect(rows.at(-1)?.name).toBe("Credit brought forward");
  });

  it("is listed on the bursar's ledger", () => {
    expect(summariseLedger({ fees, openingBalance: -100000 })).toMatchObject({
      openingBalance: -100000,
      itemised: true,
    });
  });
});
