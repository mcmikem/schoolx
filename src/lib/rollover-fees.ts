import { type CarryFee, type CarryPupil, carriedBalances } from "@/lib/rollover";
import { supabase } from "@/lib/supabase";

/** Reads what is needed and works out the balances to carry before a class change. */
export async function loadCarriedBalances(
  schoolId: string,
  moves: Record<string, string[]>,
  newYear: string,
): Promise<Record<string, number>> {
  const { data: fees, error } = await supabase
    .from("fee_structure")
    .select("class_id, amount, academic_year, name, category, boarding_status")
    .eq("school_id", schoolId)
    .is("deleted_at", null);
  if (error) throw error;

  const ids = Object.values(moves).flat();
  const pupils: CarryPupil[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error: pupilError } = await supabase
      .from("students")
      .select("id, class_id, opening_balance, boarding_status, takes_meals, is_new_admission")
      .eq("school_id", schoolId)
      .in("id", ids.slice(i, i + 200));
    if (pupilError) throw pupilError;
    pupils.push(...((data || []) as CarryPupil[]));
  }

  return carriedBalances(pupils, moves, (fees || []) as CarryFee[], newYear);
}

/** Saves the carried balances. Values are absolute, so saving twice is harmless. */
export async function saveCarriedBalances(schoolId: string, balances: Record<string, number>): Promise<void> {
  const entries = Object.entries(balances);
  for (let i = 0; i < entries.length; i += 20) {
    await Promise.all(
      entries.slice(i, i + 20).map(async ([id, amount]) => {
        const { data, error } = await supabase
          .from("students")
          .update({ opening_balance: amount })
          .eq("school_id", schoolId)
          .eq("id", id)
          .select("id");
        if (error) throw error;
        if (!data?.length) throw new Error("A fee balance could not be saved");
      }),
    );
  }
}
