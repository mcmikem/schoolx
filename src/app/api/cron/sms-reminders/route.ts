import { NextRequest, NextResponse } from "next/server";
import { sendFeeOverdueReminders, sendAbsenteeAlert } from "@/lib/sms-automation";
import { requireCronSecretOrDeny, createServiceRoleClientOrThrow } from "@/lib/api-utils";

export async function GET(request: NextRequest) {
  const cron = requireCronSecretOrDeny(request);
  if (!cron.ok) return cron.response;

  try {
    const supabase = createServiceRoleClientOrThrow();
    // Text parents only for schools that switched a reminder on.
    const [triggers, switches] = await Promise.all([
      supabase
        .from("sms_triggers")
        .select("school_id, event_type")
        .eq("is_active", true)
        .in("event_type", ["fee_overdue", "student_absent", "absentee_alert"]),
      supabase
        .from("sms_automations")
        .select("school_id, automation_type")
        .eq("is_active", true)
        .in("automation_type", ["fee_overdue", "absentee_alert"]),
    ]);
    if (triggers.error) throw triggers.error;
    if (switches.error) throw switches.error;

    const wanted = new Map<string, Set<string>>();
    for (const row of [
      ...(triggers.data || []),
      ...(switches.data || []).map((s) => ({ school_id: s.school_id, event_type: s.automation_type })),
    ]) {
      const events = wanted.get(row.school_id) ?? new Set<string>();
      events.add(row.event_type);
      wanted.set(row.school_id, events);
    }

    let schools: { id: string; name: string }[] = [];
    if (wanted.size > 0) {
      const { data, error } = await supabase
        .from("schools")
        .select("id, name")
        .in("id", [...wanted.keys()])
        .in("subscription_status", ["active", "trial"]);
      if (error) throw error;
      schools = data || [];
    }

    if (!schools || schools.length === 0) {
      return NextResponse.json({
        success: true,
        timestamp: new Date().toISOString(),
        results: { message: "No school has reminders switched on" },
      });
    }

    const results: Record<string, any> = {};

    for (const school of schools) {
      try {
        const events = wanted.get(school.id)!;
        const feeResult = events.has("fee_overdue")
          ? await sendFeeOverdueReminders({ schoolId: school.id, isDemo: false })
          : null;
        const absentResult =
          events.has("student_absent") || events.has("absentee_alert")
            ? await sendAbsenteeAlert({ schoolId: school.id, isDemo: false })
            : null;
        results[school.id] = {
          schoolName: school.name,
          fee_overdue: feeResult,
          absentee_alert: absentResult,
        };
      } catch (schoolError) {
        results[school.id] = {
          schoolName: school.name,
          error: schoolError instanceof Error ? schoolError.message : "Unknown error",
        };
      }
    }

    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      schoolsProcessed: schools.length,
      results,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        error: "Internal server error",
        timestamp: new Date().toISOString(),
      },
      { status: 500 },
    );
  }
}
