import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { normalizeAuthPhone, sanitizeString } from "@/lib/validation";
import { supabaseClientOptions } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { passwordMeetsPolicy, PASSWORD_POLICY_MESSAGE } from "@/lib/password-policy";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

export function createSupabaseAdminClient() {
  if (!supabaseUrl || !supabaseServiceKey) {
    throw new Error("Server configuration error");
  }

  return createClient(
    supabaseUrl,
    supabaseServiceKey,
    supabaseClientOptions({
      auth: { autoRefreshToken: false, persistSession: false },
    }),
  );
}

export function normalizeProvisioningPhone(phone: string) {
  const normalizedPhone = normalizeAuthPhone(phone);

  if (normalizedPhone.length < 10 || normalizedPhone.length > 15) {
    throw new Error("Invalid phone number");
  }

  return normalizedPhone;
}

export function sanitizeProvisioningName(fullName: string) {
  const sanitizedName = sanitizeString(fullName);

  if (sanitizedName.length < 2) {
    throw new Error("Name must be at least 2 characters");
  }

  return sanitizedName;
}

export function buildProvisioningEmail(phone: string) {
  return `${phone}@omuto.org`;
}

interface CreateManagedUserAccountInput {
  supabaseAdmin: SupabaseClient;
  fullName: string;
  phone: string;
  password: string;
  role: string;
  schoolId?: string | null;
  email?: string | null;
  isActive?: boolean;
}

export async function createManagedUserAccount({
  supabaseAdmin,
  fullName,
  phone,
  password,
  role,
  schoolId = null,
  email = null,
  isActive = true,
}: CreateManagedUserAccountInput) {
  if (!passwordMeetsPolicy(password)) {
    throw new Error(PASSWORD_POLICY_MESSAGE);
  }

  const sanitizedName = sanitizeProvisioningName(fullName);
  const sanitizedPhone = normalizeProvisioningPhone(phone);

  const { data: existingUser } = await supabaseAdmin
    .from("users")
    .select("id")
    .eq("phone", sanitizedPhone)
    .maybeSingle();

  if (existingUser) {
    throw new Error("This phone number already exists");
  }

  const authEmail = email || buildProvisioningEmail(sanitizedPhone);
  const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
    email: authEmail,
    password,
    email_confirm: true,
    user_metadata: {
      full_name: sanitizedName,
      phone: sanitizedPhone,
      role,
    },
  });

  if (authError || !authData.user?.id) {
    throw authError || new Error("Failed to create auth user");
  }

  const { data: profile, error: userError } = await supabaseAdmin
    .from("users")
    .insert({
      auth_id: authData.user.id,
      school_id: schoolId,
      full_name: sanitizedName,
      phone: sanitizedPhone,
      email,
      role,
      is_active: isActive,
    })
    .select("id")
    .single();

  if (userError || !profile) {
    await supabaseAdmin.auth.admin.deleteUser(authData.user.id);
    throw userError || new Error("Failed to create user profile");
  }

  // Fee and marks permissions read user_roles, not users.role. A database
  // trigger (20261220000000) does this too; writing it here covers a database
  // that has not had that migration yet.
  const { error: roleError } = await supabaseAdmin
    .from("user_roles")
    .upsert({ user_id: profile.id, role, is_primary: true }, { onConflict: "user_id,role" });
  if (roleError) logger.warn("Could not record the new account's role", roleError);

  return {
    /** The login (auth.users) id. */
    userId: authData.user.id,
    /** The staff/profile (public.users) id, which classes and subjects point to. */
    profileId: profile.id as string,
    phone: sanitizedPhone,
    authEmail,
  };
}

export async function deleteManagedUserAccount(supabaseAdmin: SupabaseClient, authUserId: string) {
  await supabaseAdmin.from("users").delete().eq("auth_id", authUserId);
  await supabaseAdmin.auth.admin.deleteUser(authUserId);
}
