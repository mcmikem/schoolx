-- ============================================
-- OMUTO SCHOOL MANAGEMENT SYSTEM
-- Supabase Database Schema
-- Designed for Uganda Primary & Secondary Schools
-- ============================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Also ensure gen_random_uuid is available (Postgres 13+)
DO $$ BEGIN CREATE EXTENSION IF NOT EXISTS "pgcrypto"; EXCEPTION WHEN duplicate_object THEN END $$;

-- ============================================
-- 1. SCHOOLS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS schools (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    school_code TEXT UNIQUE NOT NULL,
    district TEXT NOT NULL,
    subcounty TEXT,
    parish TEXT,
    village TEXT,
    school_type TEXT CHECK (school_type IN ('primary', 'secondary', 'combined')) NOT NULL,
    ownership TEXT CHECK (ownership IN ('private', 'government', 'government_aided')) DEFAULT 'private',
    phone TEXT,
    email TEXT,
    logo_url TEXT,
    primary_color TEXT DEFAULT '#1e3a5f',
    uneb_center_number TEXT,
    subscription_plan TEXT CHECK (subscription_plan IN ('free_trial', 'basic', 'premium', 'max', 'starter', 'growth', 'enterprise', 'lifetime')) DEFAULT 'free_trial',
    subscription_status TEXT CHECK (subscription_status IN ('active', 'expired', 'trial', 'past_due', 'suspended', 'canceled', 'unpaid')) DEFAULT 'trial',
    trial_ends_at TIMESTAMPTZ,
    stripe_customer_id TEXT,
    stripe_subscription_id TEXT,
    paypal_subscription_id TEXT,
    last_payment_at TIMESTAMPTZ,
    next_payment_date TIMESTAMPTZ,
    signature_headteacher_url TEXT,
    signature_class_teacher_url TEXT,
    billing_mode TEXT NOT NULL DEFAULT 'full_suite' CHECK (billing_mode IN ('full_suite', 'modular')),
    school_size_band TEXT NOT NULL DEFAULT 'small' CHECK (school_size_band IN ('small', 'medium', 'large')),
    feature_stage TEXT DEFAULT 'core',
    support_phone TEXT DEFAULT '256727790003',
    student_id_format TEXT DEFAULT 'STU{YYYY}{####}',
    has_boarding BOOLEAN DEFAULT false,
    has_houses BOOLEAN DEFAULT false,
    has_student_council BOOLEAN DEFAULT false,
    has_prefects BOOLEAN DEFAULT false,
    location_type TEXT CHECK (location_type IN ('urban', 'peri_urban', 'rural')) DEFAULT 'urban',
    address TEXT,
    motto TEXT,
    principal_name TEXT,
    report_header TEXT,
    report_footer TEXT,
    id_card_style TEXT DEFAULT 'standard',
    onboarded_by UUID,
    is_tester BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 2. USERS TABLE (All user types)
-- ============================================
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    auth_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT,
    role TEXT CHECK (role IN ('super_admin', 'school_admin', 'admin', 'headmaster', 'board', 'dean_of_studies', 'bursar', 'teacher', 'secretary', 'dorm_master', 'student', 'parent', 'marketer')) NOT NULL,
    avatar_url TEXT,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE schools
  DROP CONSTRAINT IF EXISTS schools_onboarded_by_fkey;
ALTER TABLE schools
  ADD CONSTRAINT schools_onboarded_by_fkey FOREIGN KEY (onboarded_by) REFERENCES users(id) ON DELETE SET NULL;

-- ============================================
-- 3. ACADEMIC YEARS
-- ============================================
CREATE TABLE IF NOT EXISTS academic_years (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    year TEXT NOT NULL, -- e.g. "2026"
    is_current BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 4. TERMS
-- ============================================
CREATE TABLE IF NOT EXISTS terms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    academic_year_id UUID REFERENCES academic_years(id) ON DELETE CASCADE,
    term_number INTEGER CHECK (term_number IN (1, 2, 3)) NOT NULL,
    start_date DATE,
    end_date DATE,
    is_current BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 5. CLASSES (e.g. P.5A, S.2B)
-- ============================================
CREATE TABLE IF NOT EXISTS classes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    name TEXT NOT NULL, -- e.g. "P.5A", "S.2B"
    level TEXT NOT NULL, -- e.g. "P.5", "S.2"
    stream TEXT, -- e.g. "A", "B", "Science", "Arts"
    class_teacher_id UUID REFERENCES users(id),
    max_students INTEGER DEFAULT 60,
    academic_year TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(school_id, name, academic_year)
);

-- ============================================
-- 6. SUBJECTS
-- ============================================
CREATE TABLE IF NOT EXISTS subjects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    level TEXT CHECK (level IN ('primary', 'secondary', 'both')) DEFAULT 'both',
    is_compulsory BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Insert default Uganda subjects
INSERT INTO subjects (school_id, name, code, level, is_compulsory) VALUES
-- These will be inserted per school during setup
-- Primary subjects
(NULL, 'English Language', 'ENG', 'primary', true),
(NULL, 'Mathematics', 'MATH', 'primary', true),
(NULL, 'Integrated Science', 'SCI', 'primary', true),
(NULL, 'Social Studies', 'SST', 'primary', true),
(NULL, 'Religious Education', 'RE', 'primary', true),
(NULL, 'Local Language', 'LL', 'primary', true),
(NULL, 'Kiswahili', 'KIS', 'primary', true),
(NULL, 'CAPE (Music, Dance & Drama)', 'CAPE1', 'primary', true),
(NULL, 'CAPE (Physical Education)', 'CAPE2', 'primary', true),
(NULL, 'CAPE (Arts & Technology)', 'CAPE3', 'primary', true),
-- Secondary subjects (New Lower Secondary Curriculum)
(NULL, 'English Language', 'ENG', 'secondary', true),
(NULL, 'Mathematics', 'MATH', 'secondary', true),
(NULL, 'Integrated Science', 'SCI', 'secondary', true),
(NULL, 'Social Studies', 'SST', 'secondary', true),
(NULL, 'Entrepreneurship', 'ENT', 'secondary', true),
(NULL, 'ICT', 'ICT', 'secondary', true),
(NULL, 'Physical Education', 'PE', 'secondary', true),
(NULL, 'Creative Arts', 'CA', 'secondary', true),
(NULL, 'Technology & Design', 'TD', 'secondary', true),
(NULL, 'Religious Education', 'RE', 'secondary', true);

-- RLS for subjects
DROP POLICY IF EXISTS "School users subjects select" ON "subjects";
CREATE POLICY "School users subjects select"
ON "subjects"
FOR SELECT
TO authenticated
USING (
  school_id = my_school_id()
);

DROP POLICY IF EXISTS "School users subjects write" ON "subjects";
CREATE POLICY "School users subjects write"
ON "subjects"
FOR ALL
TO authenticated
USING (
  school_id = my_school_id()
)
WITH CHECK (
  school_id = my_school_id()
);

-- ============================================
-- 6.5 HOUSES (Sports/competition houses)
-- ============================================
CREATE TABLE IF NOT EXISTS houses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    color TEXT,
    motto TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 7. STUDENTS
-- ============================================
CREATE TABLE IF NOT EXISTS students (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id),
    student_number TEXT NOT NULL,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    gender TEXT CHECK (gender IN ('M', 'F')) NOT NULL,
    date_of_birth DATE,
    parent_name TEXT NOT NULL,
    parent_phone TEXT NOT NULL,
    parent_phone2 TEXT,
    parent_email TEXT,
    address TEXT,
    class_id UUID REFERENCES classes(id),
    admission_date DATE DEFAULT CURRENT_DATE,
    ple_index_number TEXT, -- For secondary students
    uneab_number TEXT, -- UNEB candidate number (column spelling matches prod)
    status TEXT CHECK (status IN ('active', 'transferred', 'dropped', 'completed')) DEFAULT 'active',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(school_id, student_number)
);

-- Extended student fields (keep schema.sql in sync with application selects)
ALTER TABLE students ADD COLUMN IF NOT EXISTS blood_type TEXT;
ALTER TABLE students ADD COLUMN IF NOT EXISTS religion TEXT;
ALTER TABLE students ADD COLUMN IF NOT EXISTS nationality TEXT DEFAULT 'Ugandan';
ALTER TABLE students ADD COLUMN IF NOT EXISTS photo_url TEXT;
ALTER TABLE students ADD COLUMN IF NOT EXISTS passport_photo_url TEXT;
ALTER TABLE students ADD COLUMN IF NOT EXISTS transfer_from TEXT;
ALTER TABLE students ADD COLUMN IF NOT EXISTS transfer_to TEXT;
ALTER TABLE students ADD COLUMN IF NOT EXISTS transfer_reason TEXT;
ALTER TABLE students ADD COLUMN IF NOT EXISTS dropout_reason TEXT;
ALTER TABLE students ADD COLUMN IF NOT EXISTS dropout_date DATE;
ALTER TABLE students ADD COLUMN IF NOT EXISTS repeating BOOLEAN DEFAULT false;
ALTER TABLE students ADD COLUMN IF NOT EXISTS last_attendance_date DATE;
ALTER TABLE students ADD COLUMN IF NOT EXISTS consecutive_absent_days INTEGER DEFAULT 0;
ALTER TABLE students ADD COLUMN IF NOT EXISTS house_id UUID;
ALTER TABLE students ADD COLUMN IF NOT EXISTS previous_school TEXT;
ALTER TABLE students ADD COLUMN IF NOT EXISTS district_origin TEXT;
ALTER TABLE students ADD COLUMN IF NOT EXISTS sub_county TEXT;
ALTER TABLE students ADD COLUMN IF NOT EXISTS parish TEXT;
ALTER TABLE students ADD COLUMN IF NOT EXISTS village TEXT;
ALTER TABLE students ADD COLUMN IF NOT EXISTS boarding_status TEXT DEFAULT 'day';
ALTER TABLE students ADD COLUMN IF NOT EXISTS games_house TEXT;
ALTER TABLE students ADD COLUMN IF NOT EXISTS is_class_monitor BOOLEAN DEFAULT false;
ALTER TABLE students ADD COLUMN IF NOT EXISTS prefect_role TEXT;
ALTER TABLE students ADD COLUMN IF NOT EXISTS student_council_role TEXT;
ALTER TABLE students ADD COLUMN IF NOT EXISTS opening_balance NUMERIC(12,2) DEFAULT 0;
ALTER TABLE students ADD COLUMN IF NOT EXISTS nin TEXT;

-- takes_meals: true = pupil eats at school and is charged the Meals fee;
-- false/NULL = not charged. See migrations/20261125000000_student_meal_opt_in.sql.
ALTER TABLE students ADD COLUMN IF NOT EXISTS takes_meals BOOLEAN;
-- is_new_admission: true = newly admitted this year, charged the Registration
-- fee; false/NULL = already on roll or undecided, not charged. See
-- migrations/20261127000000_student_new_admission.sql.
ALTER TABLE students ADD COLUMN IF NOT EXISTS is_new_admission BOOLEAN;

CREATE INDEX IF NOT EXISTS idx_students_school_status
  ON public.students (school_id, status);

-- ============================================
-- 8. TEACHER SUBJECTS (Teacher-Subject assignments)
-- ============================================
CREATE TABLE IF NOT EXISTS teacher_subjects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id UUID REFERENCES users(id) ON DELETE CASCADE,
    subject_id UUID REFERENCES subjects(id) ON DELETE CASCADE,
    class_id UUID REFERENCES classes(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 9. ATTENDANCE
-- ============================================
CREATE TABLE IF NOT EXISTS attendance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID REFERENCES students(id) ON DELETE CASCADE,
    class_id UUID REFERENCES classes(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    period_number INTEGER DEFAULT 1, -- matches prod (202605190001_scenarios_fixes.sql)
    status TEXT CHECK (status IN ('present', 'absent', 'late', 'excused')) NOT NULL,
    remarks TEXT,
    recorded_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(student_id, date, period_number)
);

-- ============================================
-- 10. GRADES (Continuous Assessment & Exams)
-- ============================================
CREATE TABLE IF NOT EXISTS grades (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID REFERENCES students(id) ON DELETE CASCADE,
    subject_id UUID REFERENCES subjects(id) ON DELETE CASCADE,
    class_id UUID REFERENCES classes(id) ON DELETE CASCADE,
    assessment_type TEXT CHECK (assessment_type IN ('ca1', 'ca2', 'ca3', 'ca4', 'class_test', 'saturday', 'project', 'exam', 'competency', 'u1', 'u2', 'eot', 'bot', 'mid_term', 'holiday_package', 'hpg', 'mock', 'mock_exam', 'aoi', 'identifier_score')) NOT NULL,
    score NUMERIC(5,2) NOT NULL,
    max_score NUMERIC(5,2) DEFAULT 100,
    term INTEGER CHECK (term IN (1, 2, 3)) NOT NULL,
    academic_year TEXT NOT NULL,
    recorded_by UUID REFERENCES users(id),
    exam_supervisor_id UUID REFERENCES users(id),
    ca_locked BOOLEAN DEFAULT false,
    locked_by UUID REFERENCES users(id),
    locked_at TIMESTAMPTZ,
    competency_level TEXT,
    topic_name TEXT,
    teacher_remark TEXT,
    identifier_score NUMERIC(3,1),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(student_id, subject_id, assessment_type, term, academic_year)
);

-- ============================================
-- 11. FEE STRUCTURE
-- ============================================
CREATE TABLE IF NOT EXISTS fee_structure (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    class_id UUID REFERENCES classes(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    amount NUMERIC(12,2) NOT NULL,
    term INTEGER CHECK (term IN (1, 2, 3)) NOT NULL,
    academic_year TEXT NOT NULL,
    due_date DATE,
    category TEXT DEFAULT 'tuition',
    boarding_status TEXT CHECK (boarding_status IS NULL OR boarding_status IN ('day', 'boarding')),
    deleted_at TIMESTAMPTZ,
    deleted_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(school_id, class_id, name, term, academic_year)
);

-- ============================================
-- 11.5 ACADEMIC TERMS (also see "terms" table above for FK-based variant)
-- ============================================
CREATE TABLE IF NOT EXISTS academic_terms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    term_number INT NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    academic_year TEXT NOT NULL,
    is_current BOOLEAN DEFAULT FALSE,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(school_id, term_number, academic_year)
);

ALTER TABLE academic_terms ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE academic_terms ADD COLUMN IF NOT EXISTS code TEXT;
ALTER TABLE academic_terms ADD COLUMN IF NOT EXISTS term_number INT;
ALTER TABLE academic_terms ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;
ALTER TABLE academic_terms ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE academic_terms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "School users academic_terms select" ON academic_terms;
CREATE POLICY "School users academic_terms select"
ON academic_terms
FOR SELECT
TO authenticated
USING (
  school_id IN (
    SELECT school_id
    FROM users
    WHERE auth_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "School users academic_terms write" ON academic_terms;
CREATE POLICY "School users academic_terms write"
ON academic_terms
FOR ALL
TO authenticated
USING (
  school_id IN (
    SELECT school_id
    FROM users
    WHERE auth_id = auth.uid()
  )
)
WITH CHECK (
  school_id IN (
    SELECT school_id
    FROM users
    WHERE auth_id = auth.uid()
  )
);

-- ============================================
-- 12. FEE PAYMENTS
-- ============================================
CREATE TABLE IF NOT EXISTS fee_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    student_id UUID REFERENCES students(id) ON DELETE CASCADE,
    fee_id UUID REFERENCES fee_structure(id) ON DELETE SET NULL,
    student_fee_term_id UUID REFERENCES student_fee_terms(id) ON DELETE SET NULL,
    amount_paid NUMERIC(12,2) NOT NULL,
    payment_method TEXT CHECK (payment_method IN ('cash', 'mobile_money', 'bank', 'installment', 'in_kind')) NOT NULL,
    payment_reference TEXT,
    paid_by TEXT,
    notes TEXT,
    payment_date DATE DEFAULT CURRENT_DATE,
    recorded_by UUID REFERENCES users(id),
    deleted_at TIMESTAMPTZ,
    deleted_by UUID REFERENCES users(id),
    updated_at TIMESTAMPTZ,
    updated_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 13. EVENTS / CALENDAR
-- ============================================
CREATE TABLE IF NOT EXISTS events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    event_type TEXT CHECK (event_type IN ('exam', 'meeting', 'holiday', 'event', 'academic', 'substitution')) NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE,
    created_by UUID REFERENCES users(id),
    audience TEXT NOT NULL DEFAULT 'school' CHECK (audience IN ('personal', 'staff', 'school', 'parents', 'class')),
    all_day BOOLEAN NOT NULL DEFAULT TRUE,
    start_time TIME,
    end_time TIME,
    time_zone TEXT NOT NULL DEFAULT 'Africa/Kampala',
    location TEXT,
    class_id UUID REFERENCES classes(id),
    responsible_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT events_class_audience_class_id_check CHECK (audience <> 'class' OR class_id IS NOT NULL),
    CONSTRAINT events_time_range_check CHECK (
      all_day OR (
        start_time IS NOT NULL AND end_time IS NOT NULL
        AND (end_date > start_date OR end_time > start_time)
      )
    )
);

-- RLS for events
DROP POLICY IF EXISTS "School users events select" ON "events";
CREATE POLICY "School users events select"
ON "events"
FOR SELECT
TO authenticated
USING (
  school_id = my_school_id()
  AND (
    is_school_admin(my_school_id())
    OR responsible_user_id = my_user_id()
    OR audience IN ('school', 'parents')
    OR (audience = 'staff' AND is_school_staff(my_school_id()))
    OR (audience = 'personal' AND created_by = my_user_id())
    OR (
      audience = 'class'
      AND (
        is_school_admin(my_school_id())
        OR (is_school_staff(my_school_id()) AND class_id IN (SELECT public.my_assigned_class_ids()))
        OR EXISTS (
          SELECT 1 FROM public.parent_students ps
          JOIN public.students st ON st.id = ps.student_id
          WHERE ps.parent_id = my_user_id()
            AND st.school_id = events.school_id
            AND st.class_id = events.class_id
        )
        OR EXISTS (
          SELECT 1 FROM public.students st
          WHERE st.user_id = my_user_id()
            AND st.school_id = events.school_id
            AND st.class_id = events.class_id
        )
      )
    )
  )
);

DROP POLICY IF EXISTS "School users events write" ON "events";
CREATE POLICY "events_insert_scoped"
ON "events" FOR INSERT TO authenticated
WITH CHECK (
  school_id = my_school_id()
  AND is_school_staff(my_school_id())
  AND (audience <> 'personal' OR created_by = my_user_id())
  AND (
    responsible_user_id IS NULL OR responsible_user_id = my_user_id()
    OR (
      is_school_admin(my_school_id()) AND EXISTS (
        SELECT 1 FROM public.users u
        WHERE u.id = events.responsible_user_id
          AND u.school_id = events.school_id
          AND u.is_active = TRUE
          AND u.role NOT IN ('parent', 'student')
      )
    )
  )
  AND (audience <> 'class' OR EXISTS (
    SELECT 1 FROM public.classes c WHERE c.id = events.class_id AND c.school_id = events.school_id
  ))
);
CREATE POLICY "events_update_scoped"
ON "events" FOR UPDATE TO authenticated
USING (
  school_id = my_school_id()
  AND (is_school_admin(my_school_id()) OR created_by = my_user_id() OR responsible_user_id = my_user_id())
)
WITH CHECK (
  school_id = my_school_id()
  AND (is_school_admin(my_school_id()) OR created_by = my_user_id() OR responsible_user_id = my_user_id())
  AND (
    responsible_user_id IS NULL OR responsible_user_id = my_user_id()
    OR (
      is_school_admin(my_school_id()) AND EXISTS (
        SELECT 1 FROM public.users u
        WHERE u.id = events.responsible_user_id
          AND u.school_id = events.school_id
          AND u.is_active = TRUE
          AND u.role NOT IN ('parent', 'student')
      )
    )
  )
  AND (audience <> 'class' OR EXISTS (
    SELECT 1 FROM public.classes c WHERE c.id = events.class_id AND c.school_id = events.school_id
  ))
);
CREATE POLICY "events_delete_scoped"
ON "events" FOR DELETE TO authenticated
USING (
  school_id = my_school_id()
  AND (is_school_admin(my_school_id()) OR created_by = my_user_id() OR responsible_user_id = my_user_id())
);

CREATE INDEX IF NOT EXISTS idx_events_school_start_date
  ON public.events (school_id, start_date DESC);
CREATE INDEX IF NOT EXISTS idx_events_class_date
  ON public.events (class_id, start_date) WHERE audience = 'class';
CREATE INDEX IF NOT EXISTS idx_events_responsible_date
  ON public.events (responsible_user_id, start_date) WHERE responsible_user_id IS NOT NULL;

-- School settings (RLS with my_school_id() helper — SECURITY DEFINER bypasses recursion)
DROP POLICY IF EXISTS "School users can access school_settings" ON school_settings;
CREATE POLICY "School users can access school_settings"
ON school_settings
FOR ALL
TO authenticated
USING (school_id = my_school_id())
WITH CHECK (school_id = my_school_id());

-- ============================================
-- 14. MESSAGES (SMS Log)
-- ============================================
CREATE TABLE IF NOT EXISTS messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    recipient_type TEXT CHECK (recipient_type IN ('individual', 'class', 'all', 'bulk', 'staff_and_parents')) NOT NULL,
    recipient_id UUID,
    phone TEXT,
    message TEXT NOT NULL,
    status TEXT CHECK (status IN ('pending', 'sent', 'delivered', 'failed')) DEFAULT 'pending',
    delivery_status TEXT,
    recipient_count INTEGER DEFAULT 1,
    message_id TEXT,
    channel TEXT,
    sent_by UUID REFERENCES users(id),
    sent_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_school_created
  ON public.messages (school_id, created_at DESC);

-- ============================================
-- 16. SCHOOL SETTINGS
-- ============================================
CREATE TABLE IF NOT EXISTS school_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    value TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(school_id, key)
);

-- ============================================
-- 18. AUDIT LOG
-- ============================================
CREATE TABLE IF NOT EXISTS audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id),
    user_name TEXT,
    action TEXT CHECK (action IN ('create', 'update', 'delete', 'view', 'login', 'logout')) NOT NULL,
    module TEXT NOT NULL,
    description TEXT,
    record_id TEXT,
    old_value JSONB,
    new_value JSONB,
    ip_address TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_school ON audit_log(school_id);
CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_log(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_module ON audit_log(module);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at DESC);

-- ============================================
-- 16B. APP EVENTS — usage & error tracking
-- ============================================
CREATE TABLE IF NOT EXISTS app_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    school_id UUID REFERENCES schools(id) ON DELETE SET NULL,
    event_type TEXT NOT NULL CHECK (event_type IN ('page_view', 'feature_use', 'error', 'api_call')),
    event_name TEXT NOT NULL,
    metadata JSONB DEFAULT '{}',
    url TEXT,
    ip_address TEXT,
    user_agent TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_events_created ON app_events (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_app_events_type ON app_events (event_type);
CREATE INDEX IF NOT EXISTS idx_app_events_name ON app_events (event_name);
CREATE INDEX IF NOT EXISTS idx_app_events_school ON app_events (school_id);
CREATE INDEX IF NOT EXISTS idx_app_events_user ON app_events (user_id);

ALTER TABLE app_events ENABLE ROW LEVEL SECURITY;

-- Super admins can read all events
CREATE POLICY app_events_select_super_admin ON app_events
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.auth_id = auth.uid()
        AND users.role = 'super_admin'
    )
  );

-- Service role can insert events (API endpoint uses service role)
CREATE POLICY app_events_insert_service ON app_events
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- ============================================
-- 17. PARENT-STUDENT LINK
-- ============================================
CREATE TABLE IF NOT EXISTS parent_students (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_id UUID REFERENCES users(id) ON DELETE CASCADE,
    student_id UUID REFERENCES students(id) ON DELETE CASCADE,
    relationship TEXT DEFAULT 'parent',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(parent_id, student_id)
);

-- ============================================
-- 18. ACTIVITY COMMENTS
-- ============================================
CREATE TABLE IF NOT EXISTS activity_comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    entity_type VARCHAR(50) NOT NULL,
    entity_id UUID NOT NULL,
    author_id UUID REFERENCES users(id),
    author_name VARCHAR(100),
    content TEXT NOT NULL,
    comment_type VARCHAR(20) DEFAULT 'note' CHECK (comment_type IN ('note', 'system', 'action_required', 'resolved')),
    is_internal BOOLEAN DEFAULT false,
    parent_id UUID REFERENCES activity_comments(id),
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_activity_comments_entity ON activity_comments(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_activity_comments_author ON activity_comments(author_id);
ALTER TABLE activity_comments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users activity_comments all" ON activity_comments;
CREATE POLICY "School users activity_comments all" ON activity_comments FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 19. AUTOMATED MESSAGE LOGS
-- ============================================
CREATE TABLE IF NOT EXISTS automated_message_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    trigger_id UUID REFERENCES sms_triggers(id) ON DELETE SET NULL,
    trigger_key TEXT,
    recipient_id UUID REFERENCES users(id) ON DELETE SET NULL,
    status TEXT NOT NULL CHECK (status IN ('sent', 'failed')) DEFAULT 'sent',
    record_id TEXT,
    sent_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_automated_message_logs_school ON automated_message_logs(school_id);
CREATE INDEX IF NOT EXISTS idx_automated_message_logs_trigger ON automated_message_logs(trigger_id, created_at);
ALTER TABLE automated_message_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users automated_message_logs select" ON automated_message_logs;
CREATE POLICY "School users automated_message_logs select" ON automated_message_logs FOR SELECT TO authenticated USING (school_id = my_school_id());
DROP POLICY IF EXISTS "School users automated_message_logs insert" ON automated_message_logs;
CREATE POLICY "School users automated_message_logs insert" ON automated_message_logs FOR INSERT TO authenticated WITH CHECK (school_id = my_school_id());

-- ============================================
-- 20. CANTEEN ITEMS
-- ============================================
CREATE TABLE IF NOT EXISTS canteen_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    category TEXT DEFAULT 'food',
    price NUMERIC(12,2) NOT NULL,
    stock INTEGER DEFAULT 0,
    unit TEXT DEFAULT 'pieces',
    is_active BOOLEAN DEFAULT true,
    image_url TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE canteen_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users canteen_items all" ON canteen_items;
CREATE POLICY "School users canteen_items all" ON canteen_items FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 21. CANTEEN ORDERS
-- ============================================
CREATE TABLE IF NOT EXISTS canteen_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_id UUID REFERENCES students(id) ON DELETE SET NULL,
    items JSONB DEFAULT '[]',
    total NUMERIC(12,2) NOT NULL,
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'preparing', 'ready', 'completed')),
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE canteen_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users canteen_orders all" ON canteen_orders;
CREATE POLICY "School users canteen_orders all" ON canteen_orders FOR ALL TO authenticated
USING (
  (school_id = my_school_id() AND is_staff_role())
  OR student_id IN (SELECT my_student_ids())
)
WITH CHECK (
  (school_id = my_school_id() AND is_staff_role())
  OR (school_id = my_school_id() AND student_id IS NOT NULL AND student_id IN (SELECT my_student_ids()))
);

-- ============================================
-- 22. CANTEEN SALES
-- ============================================
CREATE TABLE IF NOT EXISTS canteen_sales (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_id UUID REFERENCES students(id) ON DELETE SET NULL,
    total_amount NUMERIC(12,2) NOT NULL,
    payment_method TEXT DEFAULT 'cash',
    items JSONB DEFAULT '[]',
    recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE canteen_sales ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users canteen_sales all" ON canteen_sales;
CREATE POLICY "School users canteen_sales all" ON canteen_sales FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 23. COURSES
-- ============================================
CREATE TABLE IF NOT EXISTS courses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    description TEXT,
    category TEXT DEFAULT 'core',
    is_active BOOLEAN DEFAULT true,
    is_elective BOOLEAN DEFAULT false,
    is_laboratory BOOLEAN DEFAULT false,
    credit_hours INTEGER DEFAULT 0,
    max_score INTEGER DEFAULT 100,
    passing_score INTEGER DEFAULT 50,
    color TEXT DEFAULT '#3b82f6',
    icon TEXT DEFAULT 'menu_book',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(school_id, code)
);
CREATE INDEX IF NOT EXISTS idx_courses_school_name ON courses(school_id, name);
ALTER TABLE courses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users courses all" ON courses;
CREATE POLICY "School users courses all" ON courses FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 24. COURSE CLASSES
-- ============================================
CREATE TABLE IF NOT EXISTS course_classes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    course_id UUID REFERENCES courses(id) ON DELETE CASCADE,
    class_id UUID REFERENCES classes(id) ON DELETE CASCADE,
    academic_year VARCHAR(10) NOT NULL,
    term_id UUID REFERENCES academic_terms(id),
    teacher_id UUID REFERENCES users(id),
    is_compulsory BOOLEAN DEFAULT true,
    weight DECIMAL(3,2) DEFAULT 1.00,
    max_score INTEGER DEFAULT 100,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(course_id, class_id, academic_year)
);
CREATE INDEX IF NOT EXISTS idx_course_classes_course ON course_classes(course_id);
CREATE INDEX IF NOT EXISTS idx_course_classes_class ON course_classes(class_id);
CREATE INDEX IF NOT EXISTS idx_course_classes_year ON course_classes(academic_year);
ALTER TABLE course_classes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users course_classes all" ON course_classes;
CREATE POLICY "School users course_classes all" ON course_classes FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 25. DROPOUT INTERVENTIONS
-- ============================================
CREATE TABLE IF NOT EXISTS dropout_interventions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_id UUID REFERENCES students(id) ON DELETE CASCADE,
    student_name TEXT,
    reason TEXT,
    action_taken TEXT,
    logged_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE dropout_interventions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users dropout_interventions all" ON dropout_interventions;
CREATE POLICY "School users dropout_interventions all" ON dropout_interventions FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 26. FEE ADJUSTMENTS
-- ============================================
CREATE TABLE IF NOT EXISTS fee_adjustments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    amount NUMERIC(12,2) NOT NULL,
    adjustment_type TEXT CHECK (adjustment_type IN ('discount', 'scholarship', 'penalty', 'manual_credit', 'write_off', 'bursary', 'amnesty')) NOT NULL,
    fee_id UUID REFERENCES fee_structure(id) ON DELETE SET NULL,
    notes TEXT,
    recorded_by UUID REFERENCES users(id),
    deleted_at TIMESTAMPTZ,
    deleted_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fee_adjustments_student ON fee_adjustments(student_id);
CREATE INDEX IF NOT EXISTS idx_fee_adjustments_type ON fee_adjustments(adjustment_type);
CREATE INDEX IF NOT EXISTS idx_fee_adjustments_fee_id ON fee_adjustments(fee_id);
ALTER TABLE fee_adjustments ENABLE ROW LEVEL SECURITY;
-- Rules for fee_adjustments: see migrations/20261231000006_fee_adjustments_role_rules.sql

-- ============================================
-- 26b. BURSAR FINANCE: OTHER INCOME, BURSARIES, UNEB, REQUIREMENTS, CLEARANCE
-- ============================================
-- These tables arrived in the bursar finance upgrade (20261114000000) but were
-- never back-filled into this file, so a schema.sql-built database drifted from
-- a migrated one. Kept identical to the migration.

-- Money in that is not school fees: capitation, grants, donations, farm, rent.
CREATE TABLE IF NOT EXISTS other_income (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    source TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'other' CHECK (category IN ('capitation', 'grant', 'sfg', 'donation', 'alumni', 'farm', 'rent', 'uniform_sales', 'tuck_shop', 'other')),
    amount NUMERIC(12,2) NOT NULL CHECK (amount <> 0),
    received_on DATE NOT NULL DEFAULT CURRENT_DATE,
    term INTEGER CHECK (term BETWEEN 1 AND 3),
    academic_year TEXT,
    reference TEXT,
    notes TEXT,
    received_by UUID REFERENCES users(id) ON DELETE SET NULL,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_other_income_school_date ON other_income(school_id, received_on DESC) WHERE deleted_at IS NULL;
ALTER TABLE other_income ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users other_income all" ON other_income;
CREATE POLICY "School users other_income all" ON other_income FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- A bursary says who funded it and what it covers, unlike a bare adjustment row.
CREATE TABLE IF NOT EXISTS bursaries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    sponsor TEXT,
    amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
    covers_term INTEGER CHECK (covers_term BETWEEN 1 AND 3),
    academic_year TEXT,
    is_conditional BOOLEAN NOT NULL DEFAULT false,
    conditions TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'withdrawn')),
    awarded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_bursaries_student ON bursaries(school_id, student_id) WHERE deleted_at IS NULL;
ALTER TABLE bursaries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users bursaries all" ON bursaries;
CREATE POLICY "School users bursaries all" ON bursaries FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- UNEB registration money is a liability held for UNEB, never school income.
CREATE TABLE IF NOT EXISTS uneb_remittances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    academic_year TEXT NOT NULL,
    level TEXT NOT NULL,
    invoice_number TEXT,
    amount_invoiced NUMERIC(12,2) NOT NULL DEFAULT 0,
    amount_collected NUMERIC(12,2) NOT NULL DEFAULT 0,
    amount_remitted NUMERIC(12,2) NOT NULL DEFAULT 0,
    remitted_on DATE,
    bank_reference TEXT,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'part_remitted', 'remitted', 'closed')),
    notes TEXT,
    recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE uneb_remittances ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users uneb_remittances all" ON uneb_remittances;
CREATE POLICY "School users uneb_remittances all" ON uneb_remittances FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- The second bill: levies published per class/term in the end-of-term circular.
CREATE TABLE IF NOT EXISTS requirement_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    class_id UUID REFERENCES classes(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    is_mandatory BOOLEAN NOT NULL DEFAULT true,
    is_monetary BOOLEAN NOT NULL DEFAULT false,
    amount NUMERIC(12,2) CHECK (amount IS NULL OR amount >= 0),
    unit TEXT,
    supplied_by_school BOOLEAN NOT NULL DEFAULT false,
    term INTEGER CHECK (term BETWEEN 1 AND 3),
    academic_year TEXT,
    display_order INTEGER NOT NULL DEFAULT 0,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_requirement_items_lookup ON requirement_items(school_id, academic_year, term) WHERE deleted_at IS NULL;
ALTER TABLE requirement_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users requirement_items all" ON requirement_items;
CREATE POLICY "School users requirement_items all" ON requirement_items FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- Per-pupil compliance board for those requirements.
CREATE TABLE IF NOT EXISTS student_requirements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    requirement_id UUID NOT NULL REFERENCES requirement_items(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'brought', 'paid', 'waived')),
    amount_paid NUMERIC(12,2) NOT NULL DEFAULT 0,
    fulfilled_on DATE,
    verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (student_id, requirement_id)
);
CREATE INDEX IF NOT EXISTS idx_student_requirements_student ON student_requirements(school_id, student_id);
ALTER TABLE student_requirements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users student_requirements all" ON student_requirements;
CREATE POLICY "School users student_requirements all" ON student_requirements FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- Drives report-card/transcript release and the defaulter list. Never an exam gate.
CREATE TABLE IF NOT EXISTS clearance_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    academic_year TEXT NOT NULL,
    term INTEGER NOT NULL CHECK (term BETWEEN 1 AND 3),
    fees_cleared BOOLEAN NOT NULL DEFAULT false,
    requirements_cleared BOOLEAN NOT NULL DEFAULT false,
    balance_at_clearance NUMERIC(12,2) NOT NULL DEFAULT 0,
    is_cleared BOOLEAN NOT NULL DEFAULT false,
    cleared_on DATE,
    cleared_by UUID REFERENCES users(id) ON DELETE SET NULL,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (student_id, academic_year, term)
);
CREATE INDEX IF NOT EXISTS idx_clearance_school_term ON clearance_records(school_id, academic_year, term);
ALTER TABLE clearance_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users clearance_records all" ON clearance_records;
CREATE POLICY "School users clearance_records all" ON clearance_records FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 27. FEE TERMS
-- ============================================
CREATE TABLE IF NOT EXISTS fee_terms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    code VARCHAR(20) NOT NULL,
    description TEXT,
    term_type VARCHAR(20) DEFAULT 'fixed_days' CHECK (term_type IN ('fixed_days', 'fixed_date', 'installments')),
    total_amount DECIMAL(12, 2) NOT NULL,
    discount_percentage DECIMAL(5, 2) DEFAULT 0,
    no_of_days INTEGER,
    day_type VARCHAR(20) CHECK (day_type IN ('before', 'after')),
    is_active BOOLEAN DEFAULT true,
    academic_year VARCHAR(20) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(school_id, code, academic_year)
);
CREATE INDEX IF NOT EXISTS idx_fee_terms_school ON fee_terms(school_id);
CREATE INDEX IF NOT EXISTS idx_fee_terms_year ON fee_terms(academic_year);
ALTER TABLE fee_terms ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users fee_terms all" ON fee_terms;
CREATE POLICY "School users fee_terms all" ON fee_terms FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 28. FEE TERM LINES
-- ============================================
CREATE TABLE IF NOT EXISTS fee_term_lines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    term_id UUID NOT NULL REFERENCES fee_terms(id) ON DELETE CASCADE,
    installment_number INTEGER NOT NULL,
    due_days INTEGER,
    due_date DATE,
    amount_percentage DECIMAL(5, 2) NOT NULL CHECK (amount_percentage > 0 AND amount_percentage <= 100),
    amount DECIMAL(12, 2),
    is_optional BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fee_term_lines_term ON fee_term_lines(term_id);
ALTER TABLE fee_term_lines ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users fee_term_lines all" ON fee_term_lines;
CREATE POLICY "School users fee_term_lines all" ON fee_term_lines FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 29. INVENTORY ALERTS
-- ============================================
CREATE TABLE IF NOT EXISTS inventory_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    asset_id UUID,
    alert_type TEXT NOT NULL,
    current_stock NUMERIC(12,2),
    reorder_level NUMERIC(12,2),
    deficit NUMERIC(12,2),
    notified_at TIMESTAMPTZ,
    status TEXT DEFAULT 'pending',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- INVENTORY TRANSACTIONS TABLE (stock ledger)
-- ============================================
CREATE TABLE IF NOT EXISTS inventory_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    asset_id UUID NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    transaction_type TEXT NOT NULL CHECK (transaction_type IN ('in', 'out', 'adjustment', 'return')),
    quantity NUMERIC(12,2) NOT NULL DEFAULT 0,
    recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    notes TEXT,
    transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE inventory_alerts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users inventory_alerts all" ON inventory_alerts;
CREATE POLICY "School users inventory_alerts all" ON inventory_alerts FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

ALTER TABLE inventory_transactions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users inventory_transactions select" ON inventory_transactions;
CREATE POLICY "School users inventory_transactions select" ON inventory_transactions FOR SELECT TO authenticated USING (school_id = my_school_id());
DROP POLICY IF EXISTS "School staff inventory_transactions write" ON inventory_transactions;
CREATE POLICY "School staff inventory_transactions write" ON inventory_transactions FOR ALL TO authenticated USING (school_id = my_school_id() AND (is_school_admin() OR is_school_staff(my_school_id()))) WITH CHECK (school_id = my_school_id() AND (is_school_admin() OR is_school_staff(my_school_id())));

-- ============================================
-- 30. NOTICE ACKNOWLEDGMENTS
-- ============================================
CREATE TABLE IF NOT EXISTS notice_acknowledgments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    notice_id UUID NOT NULL REFERENCES notices(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    acknowledged_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(notice_id, user_id)
);
ALTER TABLE notice_acknowledgments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users notice_acknowledgments all" ON notice_acknowledgments;
CREATE POLICY "School users notice_acknowledgments all" ON notice_acknowledgments FOR ALL TO authenticated USING (
  EXISTS (
    SELECT 1 FROM notices n
    JOIN users u ON u.id = notice_acknowledgments.user_id
    WHERE n.id = notice_acknowledgments.notice_id
      AND n.school_id = my_school_id()
  )
);

-- ============================================
-- 31. PARENT MESSAGES
-- ============================================
CREATE TABLE IF NOT EXISTS parent_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    parent_id UUID REFERENCES users(id) ON DELETE CASCADE,
    student_id UUID REFERENCES students(id) ON DELETE SET NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    sender_role TEXT NOT NULL CHECK (sender_role IN ('parent', 'school')),
    is_read BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_parent_messages_school ON parent_messages(school_id);
CREATE INDEX IF NOT EXISTS idx_parent_messages_parent ON parent_messages(parent_id);
CREATE INDEX IF NOT EXISTS idx_parent_messages_student ON parent_messages(student_id);
ALTER TABLE parent_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users parent_messages all" ON parent_messages;
CREATE POLICY "School users parent_messages all" ON parent_messages FOR ALL TO authenticated
USING (
  (school_id = my_school_id() AND is_staff_role())
  OR parent_id IN (SELECT id FROM users WHERE auth_id = auth.uid())
)
WITH CHECK (
  (school_id = my_school_id() AND is_staff_role())
  OR (school_id = my_school_id() AND parent_id IN (SELECT id FROM users WHERE auth_id = auth.uid()))
);

-- ============================================
-- 31.5 PARENT NOTIFICATIONS
-- ============================================
CREATE TABLE IF NOT EXISTS parent_notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    parent_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    student_id UUID REFERENCES students(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT,
    action_url TEXT,
    is_read BOOLEAN DEFAULT false,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_parent_notifications_parent ON parent_notifications(parent_id);
CREATE INDEX IF NOT EXISTS idx_parent_notifications_school ON parent_notifications(school_id);
ALTER TABLE parent_notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Parent notifications own" ON parent_notifications;
CREATE POLICY "Parent notifications own" ON parent_notifications FOR ALL TO authenticated USING (
  parent_id IN (SELECT id FROM users WHERE auth_id = auth.uid())
) WITH CHECK (
  parent_id IN (SELECT id FROM users WHERE auth_id = auth.uid())
);

DROP POLICY IF EXISTS "School users parent_notifications all" ON parent_notifications;
CREATE POLICY "School users parent_notifications all" ON parent_notifications FOR ALL TO authenticated USING (
  school_id = my_school_id() AND is_staff_role()
) WITH CHECK (
  school_id = my_school_id() AND is_staff_role()
);

-- ============================================
-- 32. PASSWORD RESET TOKENS
-- ============================================
CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user ON password_reset_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_expires ON password_reset_tokens(expires_at) WHERE used_at IS NULL;
ALTER TABLE password_reset_tokens ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "password_reset_tokens_owner" ON password_reset_tokens;
CREATE POLICY "password_reset_tokens_owner" ON password_reset_tokens FOR SELECT TO authenticated USING (user_id IN (SELECT id FROM users WHERE auth_id = auth.uid()));
DROP POLICY IF EXISTS "password_reset_tokens_insert" ON password_reset_tokens;
CREATE POLICY "password_reset_tokens_insert" ON password_reset_tokens FOR INSERT TO authenticated WITH CHECK (true);

-- ============================================
-- 33. PAYMENTS (Subscription Invoices)
-- ============================================
CREATE TABLE IF NOT EXISTS payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    plan TEXT NOT NULL,
    amount NUMERIC(12,2) NOT NULL,
    currency TEXT DEFAULT 'UGX',
    provider TEXT DEFAULT 'manual',
    payment_status TEXT DEFAULT 'pending',
    transaction_id TEXT,
    invoice_url TEXT,
    receipt_url TEXT,
    paid_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users payments all" ON payments;
CREATE POLICY "School users payments all" ON payments FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 34. PAYROLL DEDUCTIONS
-- ============================================
CREATE TABLE IF NOT EXISTS payroll_deductions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    payroll_record_id UUID,
    staff_id UUID,
    type TEXT NOT NULL,
    amount NUMERIC(12,2) NOT NULL,
    month INTEGER,
    year INTEGER,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE payroll_deductions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users payroll_deductions all" ON payroll_deductions;
CREATE POLICY "School users payroll_deductions all" ON payroll_deductions FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 35. PAYROLL RECORDS
-- ============================================
CREATE TABLE IF NOT EXISTS payroll_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    staff_id UUID NOT NULL,
    month INTEGER NOT NULL,
    year INTEGER NOT NULL,
    gross_salary NUMERIC(12,2) NOT NULL,
    allowances NUMERIC(12,2) DEFAULT 0,
    nssf_employee NUMERIC(12,2) DEFAULT 0,
    nssf_employer NUMERIC(12,2) DEFAULT 0,
    nssf_total NUMERIC(12,2) DEFAULT 0,
    paye NUMERIC(12,2) DEFAULT 0,
    other_deductions NUMERIC(12,2) DEFAULT 0,
    total_deductions NUMERIC(12,2) DEFAULT 0,
    net_salary NUMERIC(12,2) NOT NULL,
    bank_account TEXT,
    bank_name TEXT,
    nssf_number TEXT,
    tin_number TEXT,
    status TEXT DEFAULT 'processed',
    processed_at TIMESTAMPTZ,
    processed_by TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE payroll_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users payroll_records all" ON payroll_records;
CREATE POLICY "School users payroll_records all" ON payroll_records FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 36. PAYROLL SUMMARIES
-- ============================================
CREATE TABLE IF NOT EXISTS payroll_summaries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    month INTEGER NOT NULL,
    year INTEGER NOT NULL,
    staff_count INTEGER DEFAULT 0,
    total_gross NUMERIC(12,2) DEFAULT 0,
    total_nssf NUMERIC(12,2) DEFAULT 0,
    total_paye NUMERIC(12,2) DEFAULT 0,
    total_net NUMERIC(12,2) DEFAULT 0,
    generated_at TIMESTAMPTZ,
    generated_by TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE payroll_summaries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users payroll_summaries all" ON payroll_summaries;
CREATE POLICY "School users payroll_summaries all" ON payroll_summaries FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 37. PERIOD ATTENDANCE
-- ============================================
CREATE TABLE IF NOT EXISTS period_attendance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    class_id UUID REFERENCES classes(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    period TEXT NOT NULL,
    status TEXT NOT NULL,
    recorded_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(student_id, date, period)
);
ALTER TABLE period_attendance ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users period_attendance all" ON period_attendance;
DROP POLICY IF EXISTS "School users period_attendance select" ON period_attendance;
DROP POLICY IF EXISTS "School users period_attendance write" ON period_attendance;
CREATE POLICY "School users period_attendance select" ON period_attendance FOR SELECT TO authenticated USING (
  (school_id = my_school_id() AND is_staff_role())
  OR student_id IN (SELECT my_student_ids())
);
CREATE POLICY "School users period_attendance write" ON period_attendance FOR ALL TO authenticated USING (
  school_id = my_school_id() AND is_staff_role()
) WITH CHECK (school_id = my_school_id() AND is_staff_role());

-- ============================================
-- 37d. STUDENT COMMENTS (report-card comments)
-- ============================================
CREATE TABLE IF NOT EXISTS student_comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    comment TEXT NOT NULL,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(student_id, subject_id)
);
ALTER TABLE student_comments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users student_comments select" ON student_comments;
DROP POLICY IF EXISTS "School users student_comments write" ON student_comments;
CREATE POLICY "School users student_comments select" ON student_comments FOR SELECT TO authenticated USING (
  (student_id IN (SELECT id FROM students WHERE school_id = my_school_id()) AND is_staff_role())
  OR student_id IN (SELECT my_student_ids())
);
CREATE POLICY "School users student_comments write" ON student_comments FOR ALL TO authenticated USING (
  student_id IN (SELECT id FROM students WHERE school_id = my_school_id()) AND is_staff_role()
) WITH CHECK (student_id IN (SELECT id FROM students WHERE school_id = my_school_id()) AND is_staff_role());

-- ============================================
-- 38. PROMOTION HISTORY
-- ============================================
CREATE TABLE IF NOT EXISTS promotion_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_id UUID REFERENCES students(id) ON DELETE CASCADE,
    student_name TEXT,
    from_class TEXT,
    to_class TEXT,
    promotion_type TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE promotion_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users promotion_history all" ON promotion_history;
CREATE POLICY "School users promotion_history all" ON promotion_history FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 39. PUSH SUBSCRIPTIONS
-- ============================================
CREATE TABLE IF NOT EXISTS push_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL,
    keys JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(user_id)
);
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "push_subscriptions_own" ON push_subscriptions;
CREATE POLICY "push_subscriptions_own" ON push_subscriptions FOR ALL TO authenticated USING (user_id IN (SELECT id FROM users WHERE auth_id = auth.uid())) WITH CHECK (user_id IN (SELECT id FROM users WHERE auth_id = auth.uid()));

-- ============================================
-- 40. RATE LIMIT LOG
-- ============================================
CREATE TABLE IF NOT EXISTS rate_limit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    key TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rate_limit_log_key_created ON rate_limit_log(key, created_at);
ALTER TABLE rate_limit_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "rate_limit_log_service_role" ON rate_limit_log;
CREATE POLICY "rate_limit_log_service_role" ON rate_limit_log FOR ALL TO service_role USING (true);

-- ============================================
-- 41. REPORT CARDS
-- ============================================
CREATE TABLE IF NOT EXISTS report_cards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    class_id UUID REFERENCES classes(id) ON DELETE SET NULL,
    academic_year TEXT NOT NULL,
    term INTEGER NOT NULL,
    subjects JSONB DEFAULT '[]',
    aggregate NUMERIC,
    division TEXT,
    best4 NUMERIC[],
    attendance_rate NUMERIC,
    generated_at TIMESTAMPTZ,
    generated_by TEXT,
    report_format TEXT DEFAULT 'numerical' CHECK (report_format IN ('numerical', 'competency', 'cbc')),
    identifier_total NUMERIC,
    formative_total NUMERIC,
    summative_total NUMERIC,
    grading_scheme JSONB,
    date_of_issue DATE,
    next_term_opens DATE,
    class_teacher_name TEXT,
    head_teacher_name TEXT,
    class_teacher_remark TEXT,
    head_teacher_remark TEXT,
    remark_updated_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(student_id, academic_year, term)
);
CREATE INDEX IF NOT EXISTS idx_report_cards_class_term ON report_cards (class_id, academic_year, term);
ALTER TABLE report_cards ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users report_cards all" ON report_cards;
CREATE POLICY "School users report_cards all" ON report_cards FOR ALL TO authenticated USING (school_id = my_school_id() AND is_staff_role()) WITH CHECK (school_id = my_school_id() AND is_staff_role());

-- ============================================
-- 42. SALARY PAYMENTS
-- ============================================
CREATE TABLE IF NOT EXISTS salary_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    staff_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    month INTEGER CHECK (month BETWEEN 1 AND 12) NOT NULL,
    year INTEGER NOT NULL,
    base_paid NUMERIC(12, 2) NOT NULL,
    allowances_paid NUMERIC(12, 2) DEFAULT 0,
    deductions_applied NUMERIC(12, 2) DEFAULT 0,
    net_paid NUMERIC(12, 2) NOT NULL,
    payment_date DATE DEFAULT CURRENT_DATE,
    payment_status TEXT CHECK (payment_status IN ('pending', 'processing', 'paid', 'failed')) DEFAULT 'paid',
    reference_number TEXT,
    remarks TEXT,
    processed_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE salary_payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users salary_payments all" ON salary_payments;
CREATE POLICY "School users salary_payments all" ON salary_payments FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 43. SCHOOL WORKFLOWS
-- ============================================
CREATE TABLE IF NOT EXISTS school_workflows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    trigger_id TEXT NOT NULL,
    action_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_school_workflows_school_id ON school_workflows(school_id);
ALTER TABLE school_workflows ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users school_workflows all" ON school_workflows;
CREATE POLICY "School users school_workflows all" ON school_workflows FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 44. SETUP CHECKLIST
-- ============================================
CREATE TABLE IF NOT EXISTS setup_checklist (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    item_key TEXT NOT NULL,
    item_label TEXT NOT NULL,
    is_completed BOOLEAN DEFAULT FALSE,
    completed_at TIMESTAMPTZ,
    skipped BOOLEAN DEFAULT FALSE,
    skipped_at TIMESTAMPTZ,
    sort_order INTEGER,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(school_id, item_key)
);
ALTER TABLE setup_checklist ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users setup_checklist all" ON setup_checklist;
CREATE POLICY "School users setup_checklist all" ON setup_checklist FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 45. SMS AUTOMATIONS
-- ============================================
CREATE TABLE IF NOT EXISTS sms_automations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    automation_type TEXT NOT NULL CHECK (automation_type IN ('fee_overdue', 'absentee_alert', 'payment_confirmation', 'report_card_ready')),
    is_active BOOLEAN DEFAULT true,
    schedule_days INTEGER[] DEFAULT '{7, 14, 30}',
    last_run_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(school_id, automation_type)
);
ALTER TABLE sms_automations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users sms_automations all" ON sms_automations;
CREATE POLICY "School users sms_automations all" ON sms_automations FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 46. SMS LOGS
-- ============================================
CREATE TABLE IF NOT EXISTS sms_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE SET NULL,
    automation_type TEXT NOT NULL,
    student_id UUID REFERENCES students(id) ON DELETE SET NULL,
    parent_phone TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'failed', 'pending', 'demo')),
    metadata JSONB DEFAULT '{}',
    sent_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE sms_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users sms_logs all" ON sms_logs;
CREATE POLICY "School users sms_logs all" ON sms_logs FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 47. SMS TRIGGERS
-- ============================================
CREATE TABLE IF NOT EXISTS sms_triggers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    event_type TEXT NOT NULL CHECK (event_type IN ('fee_overdue', 'student_absent', 'staff_absent', 'exam_results')),
    threshold_days INTEGER DEFAULT 0,
    template_id UUID REFERENCES sms_templates(id) ON DELETE SET NULL,
    is_active BOOLEAN DEFAULT true,
    last_run_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE sms_triggers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users sms_triggers all" ON sms_triggers;
CREATE POLICY "School users sms_triggers all" ON sms_triggers FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 47.5 SMS QUOTA
-- ============================================
CREATE TABLE IF NOT EXISTS sms_quota (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    monthly_limit INTEGER NOT NULL DEFAULT 500,
    monthly_used INTEGER NOT NULL DEFAULT 0,
    reset_day INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(school_id)
);
CREATE INDEX IF NOT EXISTS idx_sms_quota_school ON sms_quota(school_id);
ALTER TABLE sms_quota ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users sms_quota all" ON sms_quota;
CREATE POLICY "School users sms_quota all" ON sms_quota FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 47.6 SMS USAGE
-- ============================================
CREATE TABLE IF NOT EXISTS sms_usage (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    month TEXT NOT NULL,
    year INTEGER NOT NULL,
    sent_count INTEGER DEFAULT 0,
    failed_count INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(school_id, month, year)
);
CREATE INDEX IF NOT EXISTS idx_sms_usage_school ON sms_usage(school_id);
CREATE INDEX IF NOT EXISTS idx_sms_usage_month_year ON sms_usage(school_id, year, month);
ALTER TABLE sms_usage ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users sms_usage all" ON sms_usage;
CREATE POLICY "School users sms_usage all" ON sms_usage FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 48. STAFF
-- ============================================
CREATE TABLE IF NOT EXISTS staff (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    employee_number TEXT,
    position TEXT,
    department TEXT,
    role TEXT,
    gross_salary NUMERIC(12,2) DEFAULT 0,
    allowances NUMERIC(12,2) DEFAULT 0,
    deductions NUMERIC(12,2) DEFAULT 0,
    bank_account TEXT,
    bank_name TEXT,
    nssf_number TEXT,
    tin_number TEXT,
    status TEXT DEFAULT 'active',
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE staff ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users staff all" ON staff;
CREATE POLICY "School users staff all" ON staff FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 49. STAFF REVIEWS
-- ============================================
CREATE TABLE IF NOT EXISTS staff_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    staff_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reviewer_id UUID REFERENCES users(id) ON DELETE SET NULL,
    review_date DATE DEFAULT CURRENT_DATE,
    period_start DATE,
    period_end DATE,
    rating INTEGER CHECK (rating BETWEEN 1 AND 5),
    strengths TEXT,
    areas_for_improvement TEXT,
    goals TEXT,
    comments TEXT,
    status TEXT CHECK (status IN ('draft', 'shared', 'completed')) DEFAULT 'draft',
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE staff_reviews ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users staff_reviews all" ON staff_reviews;
CREATE POLICY "School users staff_reviews all" ON staff_reviews FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 50. STAFF SALARIES
-- ============================================
CREATE TABLE IF NOT EXISTS staff_salaries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    staff_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    base_salary NUMERIC(12, 2) NOT NULL DEFAULT 0,
    allowances NUMERIC(12, 2) DEFAULT 0,
    deductions NUMERIC(12, 2) DEFAULT 0,
    currency TEXT DEFAULT 'UGX',
    payment_method TEXT CHECK (payment_method IN ('bank', 'mobile_money', 'cash', 'cheque')) DEFAULT 'cash',
    bank_name TEXT,
    account_number TEXT,
    mobile_money_number TEXT,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(staff_id)
);
ALTER TABLE staff_salaries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users staff_salaries all" ON staff_salaries;
CREATE POLICY "School users staff_salaries all" ON staff_salaries FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 51. STUDENT ENROLLMENTS
-- ============================================
CREATE TABLE IF NOT EXISTS student_enrollments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    academic_year VARCHAR(20) NOT NULL,
    roll_number VARCHAR(50),
    enrollment_date TIMESTAMPTZ DEFAULT NOW(),
    state VARCHAR(20) DEFAULT 'running' CHECK (state IN ('draft', 'running', 'completed', 'transferred', 'dropped')),
    completion_date TIMESTAMPTZ,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES users(id),
    UNIQUE(student_id, class_id, academic_year)
);
CREATE INDEX IF NOT EXISTS idx_enrollment_student ON student_enrollments(student_id);
CREATE INDEX IF NOT EXISTS idx_enrollment_class ON student_enrollments(class_id);
CREATE INDEX IF NOT EXISTS idx_enrollment_year ON student_enrollments(academic_year);
ALTER TABLE student_enrollments ENABLE ROW LEVEL SECURITY;
-- Rules for student_enrollments: see migrations/20261231000006_fee_adjustments_role_rules.sql

-- ============================================
-- 52. STUDENT FEE TERMS
-- ============================================
CREATE TABLE IF NOT EXISTS student_fee_terms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    fee_term_id UUID NOT NULL REFERENCES fee_terms(id) ON DELETE CASCADE,
    class_id UUID REFERENCES classes(id),
    academic_year VARCHAR(20) NOT NULL,
    total_amount DECIMAL(12, 2) NOT NULL,
    discount_amount DECIMAL(12, 2) DEFAULT 0,
    final_amount DECIMAL(12, 2) NOT NULL,
    amount_paid DECIMAL(12, 2) DEFAULT 0,
    balance DECIMAL(12, 2) GENERATED ALWAYS AS (final_amount - amount_paid) STORED,
    start_date DATE,
    status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'completed', 'cancelled')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(student_id, fee_term_id, academic_year)
);
CREATE INDEX IF NOT EXISTS idx_student_fee_terms_student ON student_fee_terms(student_id);
ALTER TABLE student_fee_terms ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users student_fee_terms all" ON student_fee_terms;
CREATE POLICY "School users student_fee_terms all" ON student_fee_terms FOR ALL TO authenticated
USING (
  (school_id = my_school_id() AND is_staff_role())
  OR student_id IN (SELECT my_student_ids())
)
WITH CHECK (
  (school_id = my_school_id() AND is_staff_role())
  OR (school_id = my_school_id() AND student_id IN (SELECT my_student_ids()))
);

-- ============================================
-- 53. STUDENT FEES
-- ============================================
CREATE TABLE IF NOT EXISTS student_fees (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    total_fees NUMERIC(12,2) DEFAULT 0,
    amount_paid NUMERIC(12,2) DEFAULT 0,
    balance NUMERIC(12,2) GENERATED ALWAYS AS (total_fees - amount_paid) STORED,
    academic_year VARCHAR(20),
    term INTEGER,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE student_fees ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users student_fees all" ON student_fees;
CREATE POLICY "School users student_fees all" ON student_fees FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 54. STUDENT GRADES
-- ============================================
CREATE TABLE IF NOT EXISTS student_grades (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    subject_id UUID REFERENCES subjects(id) ON DELETE CASCADE,
    academic_year TEXT NOT NULL,
    term INTEGER NOT NULL,
    ca1 NUMERIC(5,2) DEFAULT 0,
    ca2 NUMERIC(5,2) DEFAULT 0,
    ca3 NUMERIC(5,2) DEFAULT 0,
    ca4 NUMERIC(5,2) DEFAULT 0,
    project NUMERIC(5,2) DEFAULT 0,
    exam_score NUMERIC(5,2) DEFAULT 0,
    final_score NUMERIC(5,2),
    status TEXT DEFAULT 'draft',
    locked BOOLEAN DEFAULT false,
    locked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE student_grades ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users student_grades all" ON student_grades;
DROP POLICY IF EXISTS "School users student_grades select" ON student_grades;
DROP POLICY IF EXISTS "School users student_grades write" ON student_grades;
CREATE POLICY "School users student_grades select" ON student_grades FOR SELECT TO authenticated USING (
  (student_id IN (SELECT id FROM students WHERE school_id = my_school_id()) AND is_staff_role())
  OR student_id IN (SELECT my_student_ids())
);
CREATE POLICY "School users student_grades write" ON student_grades FOR ALL TO authenticated USING (
  student_id IN (SELECT id FROM students WHERE school_id = my_school_id()) AND is_staff_role()
) WITH CHECK (student_id IN (SELECT id FROM students WHERE school_id = my_school_id()) AND is_staff_role());

-- ============================================
-- 55. STUDENT TRANSFERS
-- ============================================
CREATE TABLE IF NOT EXISTS student_transfers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    transfer_type TEXT CHECK (transfer_type IN ('in', 'out')) NOT NULL,
    previous_school TEXT,
    next_school TEXT,
    transfer_date DATE NOT NULL,
    reason TEXT,
    status TEXT CHECK (status IN ('pending', 'approved', 'rejected', 'completed')) DEFAULT 'pending',
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE student_transfers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users student_transfers all" ON student_transfers;
CREATE POLICY "School users student_transfers all" ON student_transfers FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 56. STUDENT WALLETS
-- ============================================
CREATE TABLE IF NOT EXISTS student_wallets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE UNIQUE,
    balance NUMERIC(12,2) DEFAULT 0,
    daily_spend_limit NUMERIC(12,2),
    last_topup_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_student_wallets_school ON student_wallets(school_id);
ALTER TABLE student_wallets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users student_wallets all" ON student_wallets;
CREATE POLICY "School users student_wallets all" ON student_wallets FOR ALL TO authenticated
USING (
  (school_id = my_school_id() AND is_staff_role())
  OR student_id IN (SELECT my_student_ids())
)
WITH CHECK (
  (school_id = my_school_id() AND is_staff_role())
  OR (school_id = my_school_id() AND student_id IN (SELECT my_student_ids()))
);

-- ============================================
-- 57. SUGGESTIONS
-- ============================================
CREATE TABLE IF NOT EXISTS suggestions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    category TEXT DEFAULT 'feedback',
    status TEXT DEFAULT 'pending',
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE
);
ALTER TABLE suggestions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users suggestions all" ON suggestions;
CREATE POLICY "School users suggestions all" ON suggestions FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 58. TEACHER SUBSTITUTIONS
-- ============================================
CREATE TABLE IF NOT EXISTS teacher_substitutions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    absent_teacher_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    substitute_teacher_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    period INTEGER NOT NULL,
    reason TEXT,
    status TEXT CHECK (status IN ('pending', 'completed', 'cancelled')) DEFAULT 'completed',
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE teacher_substitutions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users teacher_substitutions all" ON teacher_substitutions;
CREATE POLICY "School users teacher_substitutions all" ON teacher_substitutions FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 59. TERM ARCHIVES
-- ============================================
CREATE TABLE IF NOT EXISTS term_archives (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    academic_year TEXT NOT NULL,
    term INTEGER NOT NULL,
    classes_count INTEGER,
    students_count INTEGER,
    grades_count INTEGER,
    archived_at TIMESTAMPTZ,
    archived_by TEXT,
    data JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE term_archives ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users term_archives all" ON term_archives;
DROP POLICY IF EXISTS "School users term_archives select" ON term_archives;
DROP POLICY IF EXISTS "School users term_archives write" ON term_archives;
CREATE POLICY "School users term_archives select" ON term_archives FOR SELECT TO authenticated USING (
  school_id = my_school_id() AND is_staff_role()
);
CREATE POLICY "School users term_archives write" ON term_archives FOR ALL TO authenticated USING (
  school_id = my_school_id() AND is_staff_role()
) WITH CHECK (school_id = my_school_id() AND is_staff_role());

-- ============================================
-- 60. TIMETABLE SLOTS
-- ============================================
CREATE TABLE IF NOT EXISTS timetable_slots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    is_lesson BOOLEAN DEFAULT true,
    order_number INTEGER NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE timetable_slots ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users timetable_slots all" ON timetable_slots;
CREATE POLICY "School users timetable_slots all" ON timetable_slots FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- 61. WALLET TRANSACTIONS
-- ============================================
CREATE TABLE IF NOT EXISTS wallet_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    wallet_id UUID REFERENCES student_wallets(id) ON DELETE CASCADE,
    student_id UUID REFERENCES students(id) ON DELETE CASCADE,
    amount NUMERIC(12,2) NOT NULL,
    transaction_type TEXT CHECK (transaction_type IN ('topup', 'spend', 'refund', 'adjustment')),
    type TEXT,
    description TEXT,
    reference_id TEXT,
    reference TEXT,
    -- Who made the transaction. A top-up is cash handed over at the counter,
    -- and the amount alone records nothing about who took it. NULL on rows
    -- written before this column existed, and on entries made by a parent in
    -- the portal, who is not a staff account. See
    -- migrations/20261129000000_wallet_transaction_recorder.sql.
    recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_wallet_transactions_school ON wallet_transactions(school_id);
CREATE INDEX IF NOT EXISTS idx_wallet_transactions_recorded_by ON wallet_transactions(school_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_transactions_wallet ON wallet_transactions(wallet_id);
ALTER TABLE wallet_transactions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users wallet_transactions all" ON wallet_transactions;
CREATE POLICY "School users wallet_transactions all" ON wallet_transactions FOR ALL TO authenticated
USING (
  (school_id = my_school_id() AND is_staff_role())
  OR student_id IN (SELECT my_student_ids())
)
WITH CHECK (
  (school_id = my_school_id() AND is_staff_role())
  OR (school_id = my_school_id() AND student_id IN (SELECT my_student_ids()))
);

-- ============================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================

ALTER TABLE "schools" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "academic_years" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "terms" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "classes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "subjects" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "houses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "students" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "teacher_subjects" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "attendance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "grades" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fee_structure" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fee_payments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "parent_students" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "school_settings" ENABLE ROW LEVEL SECURITY;

-- Helper: SECURITY DEFINER functions to avoid RLS recursion when querying users
CREATE OR REPLACE FUNCTION my_school_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT school_id FROM users WHERE auth_id = auth.uid() LIMIT 1
$$;

CREATE OR REPLACE FUNCTION is_school_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT is_school_admin(my_school_id())
$$;

CREATE OR REPLACE FUNCTION is_school_staff(p_school_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM users
    WHERE auth_id = auth.uid()
      AND school_id = p_school_id
      AND role IN (
        'school_admin', 'headmaster', 'admin', 'super_admin', 'board',
        'dean_of_studies', 'bursar', 'teacher', 'secretary', 'dorm_master'
      )
  )
$$;

CREATE OR REPLACE FUNCTION is_school_admin(p_school_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM users
    WHERE auth_id = auth.uid()
      AND school_id = p_school_id
      AND role IN ('school_admin', 'headmaster', 'admin', 'super_admin')
  )
$$;

CREATE OR REPLACE FUNCTION my_student_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT ps.student_id
  FROM parent_students ps
  JOIN users u ON u.id = ps.parent_id
  WHERE u.auth_id = auth.uid()
  UNION
  SELECT s.id
  FROM students s
  JOIN users u ON u.id = s.user_id
  WHERE u.auth_id = auth.uid()
$$;

CREATE OR REPLACE FUNCTION is_staff_role()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM users
    WHERE auth_id = auth.uid()
      AND role IS DISTINCT FROM 'parent'
      AND role IS DISTINCT FROM 'student'
  )
$$;

CREATE OR REPLACE FUNCTION my_children_class_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT DISTINCT s.class_id
  FROM parent_students ps
  JOIN students s ON s.id = ps.student_id
  JOIN users u ON u.id = ps.parent_id
  WHERE u.auth_id = auth.uid()
    AND s.class_id IS NOT NULL
$$;

CREATE OR REPLACE FUNCTION increment_sms_usage(
  p_school_id UUID,
  p_month TEXT,
  p_year INTEGER,
  p_success BOOLEAN
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO sms_usage (school_id, month, year, sent_count, failed_count)
  VALUES (
    p_school_id,
    p_month,
    p_year,
    CASE WHEN p_success THEN 1 ELSE 0 END,
    CASE WHEN p_success THEN 0 ELSE 1 END
  )
  ON CONFLICT (school_id, month, year)
  DO UPDATE SET
    sent_count = sms_usage.sent_count + CASE WHEN p_success THEN 1 ELSE 0 END,
    failed_count = sms_usage.failed_count + CASE WHEN p_success THEN 0 ELSE 1 END;

  UPDATE sms_quota
  SET monthly_used = (
    SELECT COALESCE(SUM(sent_count + failed_count), 0)
    FROM sms_usage
    WHERE school_id = p_school_id AND month = p_month AND year = p_year
  )
  WHERE school_id = p_school_id;
END;
$$;

-- Users can see their own record (no subquery on users to avoid infinite recursion)
DROP POLICY IF EXISTS "Users select own and school" ON "users";
DROP POLICY IF EXISTS "Users select own" ON "users";
CREATE POLICY "Users select own"
ON "users"
FOR SELECT
TO authenticated
USING (auth_id = auth.uid());

-- Users can update their own record
DROP POLICY IF EXISTS "Users update own" ON "users";
CREATE POLICY "Users update own"
ON "users"
FOR UPDATE
TO authenticated
USING (auth_id = auth.uid())
WITH CHECK (auth_id = auth.uid());

-- Super Admin can see everything
DROP POLICY IF EXISTS "Super admin full access" ON "schools";
CREATE POLICY "Super admin full access"
ON "schools"
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM "users"
    WHERE "users"."auth_id" = auth.uid()
      AND "users"."role" = 'super_admin'
  )
);

-- School users can view their own school
DROP POLICY IF EXISTS "School users select own school" ON "schools";
CREATE POLICY "School users select own school"
ON "schools"
FOR SELECT
TO authenticated
USING (id = my_school_id());

-- School admins can update their own school (name, logo, colors, etc.)
DROP POLICY IF EXISTS "School admins update own school" ON "schools";
CREATE POLICY "School admins update own school"
ON "schools"
FOR UPDATE
TO authenticated
USING (id = my_school_id() AND is_school_admin(id))
WITH CHECK (id = my_school_id());

-- =========================
-- ACADEMIC YEARS
-- =========================
DROP POLICY IF EXISTS "School users academic_years select" ON "academic_years";
CREATE POLICY "School users academic_years select"
ON "academic_years"
FOR SELECT
TO authenticated
USING (school_id = my_school_id());

DROP POLICY IF EXISTS "School users academic_years write" ON "academic_years";
CREATE POLICY "School users academic_years write"
ON "academic_years"
FOR ALL
TO authenticated
USING (school_id = my_school_id())
WITH CHECK (school_id = my_school_id());

-- =========================
-- TERMS
-- =========================
DROP POLICY IF EXISTS "School users terms access" ON "terms";
CREATE POLICY "School users terms access"
ON "terms"
FOR ALL
TO authenticated
USING (school_id = my_school_id())
WITH CHECK (school_id = my_school_id());

-- =========================
-- TEACHER SUBJECTS
-- =========================
DROP POLICY IF EXISTS "School users teacher_subjects select" ON "teacher_subjects";
CREATE POLICY "School users teacher_subjects select"
ON "teacher_subjects"
FOR SELECT
TO authenticated
USING (class_id IN (SELECT id FROM classes WHERE school_id = my_school_id()));

DROP POLICY IF EXISTS "School users teacher_subjects write" ON "teacher_subjects";
CREATE POLICY "School users teacher_subjects write"
ON "teacher_subjects"
FOR ALL
TO authenticated
USING (class_id IN (SELECT id FROM classes WHERE school_id = my_school_id()))
WITH CHECK (class_id IN (SELECT id FROM classes WHERE school_id = my_school_id()));

-- =========================
-- FEE STRUCTURE
-- =========================
DROP POLICY IF EXISTS "School users fee_structure select" ON "fee_structure";
CREATE POLICY "School users fee_structure select"
ON "fee_structure"
FOR SELECT
TO authenticated
USING (school_id = my_school_id());

-- Writes are gated on can_manage_fees(), not school membership: a teacher or
-- parent in the school still cannot edit the fee structure. See migration
-- 20261115000000_fee_structure_write_roles.sql for the helper definition.
DROP POLICY IF EXISTS "School users fee_structure write" ON "fee_structure";
CREATE POLICY "School users fee_structure write"
ON "fee_structure"
FOR ALL
TO authenticated
USING (public.can_manage_fees(school_id))
WITH CHECK (public.can_manage_fees(school_id));

-- =========================
-- FEE PAYMENTS
-- =========================
DROP POLICY IF EXISTS "School users fee_payments select" ON "fee_payments";
CREATE POLICY "School users fee_payments select"
ON "fee_payments"
FOR SELECT
TO authenticated
USING (
  (student_id IN (SELECT id FROM students WHERE school_id = my_school_id()) AND is_staff_role())
  OR student_id IN (SELECT my_student_ids())
);

DROP POLICY IF EXISTS "School users fee_payments write" ON "fee_payments";
CREATE POLICY "School users fee_payments write"
ON "fee_payments"
FOR ALL
TO authenticated
USING (student_id IN (SELECT id FROM students WHERE school_id = my_school_id()) AND is_staff_role())
WITH CHECK (student_id IN (SELECT id FROM students WHERE school_id = my_school_id()) AND is_staff_role());

-- =========================
-- MESSAGES
-- =========================
DROP POLICY IF EXISTS "School users messages access" ON "messages";
CREATE POLICY "School users messages access"
ON "messages"
FOR ALL
TO authenticated
USING (school_id = my_school_id())
WITH CHECK (school_id = my_school_id());

-- =========================
-- PARENT STUDENTS
-- =========================
DROP POLICY IF EXISTS "School users parent_students select" ON "parent_students";
CREATE POLICY "School users parent_students select"
ON "parent_students"
FOR SELECT
TO authenticated
USING (
  parent_id IN (SELECT id FROM users WHERE auth_id = auth.uid())
  OR (student_id IN (SELECT id FROM students WHERE school_id = my_school_id()) AND is_staff_role())
);

DROP POLICY IF EXISTS "School users parent_students write" ON "parent_students";
CREATE POLICY "School users parent_students write"
ON "parent_students"
FOR ALL
TO authenticated
USING (student_id IN (SELECT id FROM students WHERE school_id = my_school_id()))
WITH CHECK (student_id IN (SELECT id FROM students WHERE school_id = my_school_id()));

-- =========================
-- STUDENTS
-- =========================

-- SELECT
DROP POLICY IF EXISTS "School users students select" ON "students";
DROP POLICY IF EXISTS students_select ON "students";
CREATE POLICY "School users students select"
ON "students"
FOR SELECT
TO authenticated
USING (
  (school_id = my_school_id() AND is_staff_role())
  OR id IN (SELECT my_student_ids())
);

-- INSERT (create students too)
DROP POLICY IF EXISTS "School users students insert" ON "students";
CREATE POLICY "School users students insert"
ON "students"
FOR INSERT
TO authenticated
WITH CHECK (
  school_id = my_school_id() AND is_staff_role()
);

-- UPDATE
DROP POLICY IF EXISTS "School users students update" ON "students";
DROP POLICY IF EXISTS students_update ON "students";
CREATE POLICY "School users students update"
ON "students"
FOR UPDATE
TO authenticated
USING (
  school_id = my_school_id() AND is_staff_role()
)
WITH CHECK (
  school_id = my_school_id() AND is_staff_role()
);

-- DELETE
DROP POLICY IF EXISTS "School users students delete" ON "students";
CREATE POLICY "School users students delete"
ON "students"
FOR DELETE
TO authenticated
USING (
  school_id = my_school_id() AND is_staff_role()
);

-- =========================
-- CLASSES
-- =========================

DROP POLICY IF EXISTS "School users classes select" ON "classes";
CREATE POLICY "School users classes select"
ON "classes"
FOR SELECT
TO authenticated
USING (
  school_id = my_school_id()
);

DROP POLICY IF EXISTS "School users classes write" ON "classes";
CREATE POLICY "School users classes write"
ON "classes"
FOR ALL
TO authenticated
USING (
  school_id = my_school_id()
)
WITH CHECK (
  school_id = my_school_id()
);

-- =========================
-- HOUSES
-- =========================

DROP POLICY IF EXISTS "School users houses select" ON "houses";
CREATE POLICY "School users houses select"
ON "houses"
FOR SELECT
TO authenticated
USING (
  school_id = my_school_id()
);

DROP POLICY IF EXISTS "School users houses write" ON "houses";
CREATE POLICY "School users houses write"
ON "houses"
FOR ALL
TO authenticated
USING (
  school_id = my_school_id()
)
WITH CHECK (
  school_id = my_school_id()
);

-- =========================
-- ATTENDANCE
-- =========================

DROP POLICY IF EXISTS "School users attendance select" ON "attendance";
CREATE POLICY "School users attendance select"
ON "attendance"
FOR SELECT
TO authenticated
USING (
  ("class_id" IN (
    SELECT "id"
    FROM "classes"
    WHERE school_id = my_school_id()
  ) AND is_staff_role())
  OR student_id IN (SELECT my_student_ids())
);

DROP POLICY IF EXISTS "School users attendance write" ON "attendance";
CREATE POLICY "School users attendance write"
ON "attendance"
FOR ALL
TO authenticated
USING (
  "class_id" IN (
    SELECT "id"
    FROM "classes"
    WHERE school_id = my_school_id()
  ) AND is_staff_role()
)
WITH CHECK (
  "class_id" IN (
    SELECT "id"
    FROM "classes"
    WHERE school_id = my_school_id()
  ) AND is_staff_role()
);

-- =========================
-- GRADES
-- =========================

DROP POLICY IF EXISTS "School users grades select" ON "grades";
CREATE POLICY "School users grades select"
ON "grades"
FOR SELECT
TO authenticated
USING (
  ("class_id" IN (
    SELECT "id"
    FROM "classes"
    WHERE school_id = my_school_id()
  ) AND is_staff_role())
  OR student_id IN (SELECT my_student_ids())
);

DROP POLICY IF EXISTS "School users grades write" ON "grades";
CREATE POLICY "School users grades write"
ON "grades"
FOR ALL
TO authenticated
USING (
  "class_id" IN (
    SELECT "id"
    FROM "classes"
    WHERE school_id = my_school_id()
  ) AND is_staff_role()
)
WITH CHECK (
  "class_id" IN (
    SELECT "id"
    FROM "classes"
    WHERE school_id = my_school_id()
  ) AND is_staff_role()
);

-- ============================================
-- INDEXES FOR PERFORMANCE
-- ============================================
CREATE INDEX IF NOT EXISTS idx_users_auth_id ON users(auth_id);
CREATE INDEX IF NOT EXISTS idx_users_school_id ON users(school_id);
CREATE INDEX IF NOT EXISTS idx_students_school_id ON students(school_id);
CREATE INDEX IF NOT EXISTS idx_students_class_id ON students(class_id);
CREATE INDEX IF NOT EXISTS idx_attendance_student_id ON attendance(student_id);
CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(date);
CREATE INDEX IF NOT EXISTS idx_grades_student_id ON grades(student_id);
CREATE INDEX IF NOT EXISTS idx_grades_subject_id ON grades(subject_id);
CREATE INDEX IF NOT EXISTS idx_fee_payments_student_id ON fee_payments(student_id);
CREATE INDEX IF NOT EXISTS idx_classes_school_id ON classes(school_id);

-- ============================================
-- HELPER FUNCTIONS
-- ============================================

-- Function to get student's term average
CREATE OR REPLACE FUNCTION get_student_term_average(
    p_student_id UUID,
    p_term INTEGER,
    p_academic_year TEXT
)
RETURNS NUMERIC AS $$
DECLARE
    avg_score NUMERIC;
BEGIN
    SELECT AVG(score) INTO avg_score
    FROM grades
    WHERE student_id = p_student_id
    AND term = p_term
    AND academic_year = p_academic_year;
    
    RETURN COALESCE(avg_score, 0);
END;
$$ LANGUAGE plpgsql;

-- Function to get UNEB grade from score
CREATE OR REPLACE FUNCTION get_uneb_grade(score NUMERIC)
RETURNS TEXT AS $$
BEGIN
    IF score >= 80 THEN RETURN 'D1';
    ELSIF score >= 70 THEN RETURN 'D2';
    ELSIF score >= 65 THEN RETURN 'C3';
    ELSIF score >= 60 THEN RETURN 'C4';
    ELSIF score >= 55 THEN RETURN 'C5';
    ELSIF score >= 50 THEN RETURN 'C6';
    ELSIF score >= 45 THEN RETURN 'P7';
    ELSIF score >= 40 THEN RETURN 'P8';
    ELSE RETURN 'F9';
    END IF;
END;
$$ LANGUAGE plpgsql;

-- Function to get division from average score
CREATE OR REPLACE FUNCTION get_uneb_division(avg_score NUMERIC)
RETURNS TEXT AS $$
BEGIN
    IF avg_score >= 80 THEN RETURN 'Division I';
    ELSIF avg_score >= 60 THEN RETURN 'Division II';
    ELSIF avg_score >= 40 THEN RETURN 'Division III';
    ELSIF avg_score >= 20 THEN RETURN 'Division IV';
    ELSE RETURN 'Ungraded';
    END IF;
END;
$$ LANGUAGE plpgsql;

-- ============================================
-- STORAGE BUCKETS SETUP
-- ============================================

-- Create storage bucket for school logos
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'school-logos',
    'school-logos',
    true,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
) ON CONFLICT (id) DO NOTHING;
UPDATE storage.buckets SET public = true WHERE id = 'student-photos';

-- Create policy for authenticated users to upload school logos
DROP POLICY IF EXISTS "Allow authenticated users to upload school logos" ON storage.objects;
CREATE POLICY "Allow authenticated users to upload school logos"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'school-logos');

-- Create policy for authenticated users to update school logos
DROP POLICY IF EXISTS "Allow authenticated users to update school logos" ON storage.objects;
CREATE POLICY "Allow authenticated users to update school logos"
ON storage.objects FOR UPDATE
TO authenticated
USING (bucket_id = 'school-logos');

-- Create policy for anyone to view school logos (for receipt printing)
DROP POLICY IF EXISTS "Allow public to view school logos" ON storage.objects;
CREATE POLICY "Allow public to view school logos"
ON storage.objects FOR SELECT
TO public
USING (bucket_id = 'school-logos');

-- Create policy for authenticated users to delete school logos
DROP POLICY IF EXISTS "Authenticated can delete school logos" ON storage.objects;
CREATE POLICY "Authenticated can delete school logos"
ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'school-logos');

-- Create storage bucket for student photos
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'student-photos',
    'student-photos',
    true,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
) ON CONFLICT (id) DO NOTHING;

-- Create policy for authenticated users to upload student photos
DROP POLICY IF EXISTS "Allow authenticated users to upload student photos" ON storage.objects;
CREATE POLICY "Allow authenticated users to upload student photos"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'student-photos' AND (storage.foldername(name))[1] = my_school_id()::text);

-- Create policy for authenticated users to update student photos
DROP POLICY IF EXISTS "Allow authenticated users to update student photos" ON storage.objects;
CREATE POLICY "Allow authenticated users to update student photos"
ON storage.objects FOR UPDATE
TO authenticated
USING (bucket_id = 'student-photos' AND (storage.foldername(name))[1] = my_school_id()::text)
WITH CHECK (bucket_id = 'student-photos' AND (storage.foldername(name))[1] = my_school_id()::text);

-- Student photos are private personal data. Signed URLs are issued only after
-- this school-scoped policy allows the authenticated caller to read the object.
DROP POLICY IF EXISTS "Allow public to view student photos" ON storage.objects;
DROP POLICY IF EXISTS "School users view student photos" ON storage.objects;
CREATE POLICY "School users view student photos"
ON storage.objects FOR SELECT
TO authenticated
USING (bucket_id = 'student-photos' AND (storage.foldername(name))[1] = my_school_id()::text);

-- Create policy for authenticated users to delete student photos
DROP POLICY IF EXISTS "Authenticated can delete student photos" ON storage.objects;
CREATE POLICY "Authenticated can delete student photos"
ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'student-photos' AND (storage.foldername(name))[1] = my_school_id()::text);

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('exam-papers', 'exam-papers', false, 10485760, ARRAY['application/pdf'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "School staff manage source papers" ON storage.objects;
CREATE POLICY "School staff manage source papers"
ON storage.objects FOR ALL TO authenticated
USING (bucket_id = 'exam-papers' AND (storage.foldername(name))[1] = my_school_id()::text AND is_staff_role())
WITH CHECK (bucket_id = 'exam-papers' AND (storage.foldername(name))[1] = my_school_id()::text AND is_staff_role());

DROP POLICY IF EXISTS "Students view assigned source papers" ON storage.objects;
CREATE POLICY "Students view assigned source papers"
ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'exam-papers'
    AND EXISTS (
        SELECT 1 FROM exams
        WHERE exams.id::text = (storage.foldername(name))[2]
          AND exams.school_id = my_school_id()
          AND exams.class_id IN (SELECT class_id FROM students WHERE id IN (SELECT my_student_ids()))
          AND EXISTS (SELECT 1 FROM users WHERE auth_id = auth.uid() AND role = 'student')
          AND exams.paper_model #>> '{assignment,published}' = 'true'
    )
);

-- ============================================
-- HOMEWORK TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS homework (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
    class_id UUID REFERENCES classes(id) ON DELETE CASCADE,
    due_date DATE NOT NULL,
    marks INTEGER DEFAULT 10,
    academic_year TEXT,
    term INTEGER,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- SYLLABUS / SCHEME OF WORK
-- ============================================
CREATE TABLE IF NOT EXISTS syllabus (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    term INTEGER NOT NULL,
    academic_year TEXT NOT NULL,
    topic TEXT NOT NULL,
    subtopics TEXT, -- JSON array of subtopics
    objectives TEXT,
    weeks_covered TEXT, -- e.g., "Week 1-2"
    resources TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    cross_cutting_theme TEXT[] DEFAULT '{}'
);

-- Topic coverage tracking
CREATE TABLE IF NOT EXISTS topic_coverage (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    syllabus_id UUID NOT NULL REFERENCES syllabus(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    teacher_id UUID REFERENCES users(id) ON DELETE SET NULL,
    status TEXT CHECK (status IN ('not_started', 'in_progress', 'completed')) DEFAULT 'not_started',
    completed_date DATE,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- RLS for syllabus
ALTER TABLE syllabus ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School staff can manage own syllabus" ON syllabus;
CREATE POLICY "School staff can manage own syllabus" ON syllabus
  FOR ALL USING (
    school_id IN (SELECT my_school_id())
  );

-- ============================================
-- NOTICES TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS notices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content TEXT,
    type TEXT DEFAULT 'general',
    priority TEXT DEFAULT 'normal',
    target_audience TEXT DEFAULT 'all',
    published_by UUID REFERENCES users(id) ON DELETE SET NULL,
    publish_date TIMESTAMPTZ,
    expiry_date TIMESTAMPTZ,
    is_published BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- RLS for notices
ALTER TABLE notices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users notices all" ON notices;
CREATE POLICY "School users notices all" ON notices FOR ALL TO authenticated USING (
  EXISTS (
    SELECT 1 FROM users
    WHERE users.auth_id = auth.uid()
      AND users.school_id = notices.school_id
  )
);

-- Add image column to notices
ALTER TABLE notices ADD COLUMN IF NOT EXISTS image_url TEXT;

-- ============================================
-- EXAMS TABLE (For Secondary Schools)
-- ============================================
CREATE TABLE IF NOT EXISTS exams (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    exam_type TEXT CHECK (exam_type IN ('class_test', 'bot', 'mid_term', 'saturday', 'eot', 'mock')) NOT NULL,
    class_id UUID REFERENCES classes(id) ON DELETE CASCADE,
    subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
    exam_date DATE NOT NULL,
    max_score INTEGER DEFAULT 100,
    weight INTEGER DEFAULT 100,
    term INTEGER,
    academic_year TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    -- The parsed question structure of a past paper (from the Exam Lab). NULL
    -- for exams created directly in the Exams page, which are score-only.
    paper_model JSONB
);

-- ============================================
-- EXAM SCORES TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS exam_scores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
    class_id UUID REFERENCES classes(id) ON DELETE CASCADE,
    exam_type TEXT NOT NULL,
    exam_id UUID REFERENCES exams(id) ON DELETE SET NULL,
    score NUMERIC(5,2) NOT NULL,
    max_score NUMERIC(5,2) DEFAULT 100,
    term INTEGER,
    academic_year TEXT,
    recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(student_id, subject_id, exam_type, term, academic_year)
);

-- ============================================
-- EXAM PAPER ANSWERS TABLE
-- ============================================
-- One row per pupil, per question, per saved paper. The Exam Lab's marking
-- script writes the closed-form questions it is allowed to mark; essay tasks
-- are marked here by hand and nothing is marked the paper did not declare
-- machine-markable. UNIQUE is the reconciliation guarantee: re-recording a
-- mark updates this row rather than adding to the tally.
CREATE TABLE IF NOT EXISTS exam_paper_answers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    exam_id UUID NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    question_number INTEGER NOT NULL,
    answer TEXT,
    marks_awarded NUMERIC(5,1),
    marked_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT exam_paper_answers_marks_nonnegative CHECK (marks_awarded IS NULL OR marks_awarded >= 0),
    UNIQUE (exam_id, student_id, question_number)
);

CREATE INDEX IF NOT EXISTS idx_exam_paper_answers_exam
    ON exam_paper_answers (exam_id, student_id);
CREATE INDEX IF NOT EXISTS idx_exam_paper_answers_school
    ON exam_paper_answers (school_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS exam_paper_submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    exam_id UUID NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    answers JSONB NOT NULL DEFAULT '{}'::jsonb,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    marks_awarded NUMERIC(7,2),
    feedback TEXT,
    marked_by UUID REFERENCES users(id) ON DELETE SET NULL,
    marked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (exam_id, student_id),
    CHECK (marks_awarded IS NULL OR marks_awarded >= 0)
);

CREATE INDEX IF NOT EXISTS idx_exam_paper_submissions_exam
    ON exam_paper_submissions (school_id, exam_id, submitted_at DESC);

-- ============================================
-- DORMS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS dorms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    type TEXT CHECK (type IN ('boys', 'girls')) NOT NULL,
    capacity INTEGER DEFAULT 30,
    location TEXT,
    warden_id UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- DORM STUDENTS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS dorm_students (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dorm_id UUID NOT NULL REFERENCES dorms(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    bed_number TEXT,
    assigned_at TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(dorm_id, student_id)
);

-- ============================================
-- DORM ROOMS TABLE (visual room map)
-- ============================================
CREATE TABLE IF NOT EXISTS dorm_rooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dorm_id UUID NOT NULL REFERENCES dorms(id) ON DELETE CASCADE,
    room_number TEXT NOT NULL,
    capacity INTEGER NOT NULL DEFAULT 0,
    current_occupancy INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(dorm_id, room_number)
);

-- ============================================
-- DORM INCIDENTS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS dorm_incidents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    dorm_id UUID REFERENCES dorms(id) ON DELETE CASCADE,
    student_id UUID REFERENCES students(id) ON DELETE SET NULL,
    incident_type TEXT NOT NULL DEFAULT 'other' CHECK (incident_type IN ('misbehavior', 'health', 'maintenance', 'other')),
    description TEXT NOT NULL,
    incident_date DATE NOT NULL DEFAULT CURRENT_DATE,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
    reported_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- STAFF ATTENDANCE TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS staff_attendance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    staff_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    status TEXT CHECK (status IN ('present', 'absent', 'late', 'leave')) DEFAULT 'present',
    time_in TIME,
    time_out TIME,
    remarks TEXT,
    recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(staff_id, date)
);

-- RLS for staff_attendance
ALTER TABLE staff_attendance ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users staff_attendance all" ON staff_attendance;
CREATE POLICY "School users staff_attendance all" ON staff_attendance FOR ALL TO authenticated USING (
  EXISTS (
    SELECT 1 FROM users
    WHERE users.auth_id = auth.uid()
      AND users.school_id IN (SELECT school_id FROM users WHERE users.id = staff_attendance.staff_id)
  )
);

-- ============================================
-- LEAVE REQUESTS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS leave_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    staff_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    leave_type TEXT CHECK (leave_type IN ('sick', 'personal', 'bereavement', 'maternity', 'paternity', 'study', 'annual', 'unpaid', 'other')) NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    days_count INTEGER NOT NULL,
    reason TEXT,
    substitute_suggestion TEXT,
    status TEXT CHECK (status IN ('pending', 'dos_approved', 'approved', 'rejected')) DEFAULT 'pending',
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- SUBJECT ALLOCATIONS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS subject_allocations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    academic_year TEXT NOT NULL,
    term INTEGER,
    is_class_teacher BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(teacher_id, subject_id, class_id, academic_year, term)
);

-- ============================================
-- STUDENT HEALTH RECORDS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS health_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID REFERENCES students(id) ON DELETE CASCADE,
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    student_name TEXT,
    "condition" TEXT,
    severity TEXT,
    treatment TEXT,
    status TEXT,
    admitted_at TIMESTAMPTZ,
    discharged_at TIMESTAMPTZ,
    blood_type TEXT,
    allergies TEXT,
    medical_conditions TEXT,
    medications TEXT,
    emergency_contact_name TEXT,
    emergency_contact_phone TEXT,
    last_checkup_date DATE,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- HEALTH VISITS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS health_visits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    visit_date DATE NOT NULL,
    complaint TEXT,
    diagnosis TEXT,
    treatment TEXT,
    visited_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- INVENTORY/ASSETS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    category TEXT CHECK (category IN ('furniture', 'electronics', 'textbooks', 'equipment', 'vehicle', 'building', 'other')) NOT NULL,
    description TEXT,
    quantity INTEGER DEFAULT 1,
    unit_price NUMERIC(12,2),
    total_value NUMERIC(12,2),
    location TEXT,
    condition TEXT CHECK (condition IN ('new', 'good', 'fair', 'poor', 'damaged')) DEFAULT 'good',
    purchased_date DATE,
    supplier TEXT,
    serial_number TEXT,
    reorder_level INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- ASSET ASSIGNMENTS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS asset_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id UUID NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    assigned_to_type TEXT CHECK (assigned_to_type IN ('class', 'staff', 'student')) NOT NULL,
    assigned_to_id UUID NOT NULL,
    quantity INTEGER DEFAULT 1,
    assigned_date DATE DEFAULT CURRENT_DATE,
    returned_date DATE,
    status TEXT CHECK (status IN ('assigned', 'returned')) DEFAULT 'assigned',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- TRANSPORT/BUSES TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS transport_routes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    route_name TEXT NOT NULL,
    vehicle_number TEXT,
    driver_name TEXT,
    driver_phone TEXT,
    pickup_points TEXT, -- JSON array of pickup points
    monthly_fee NUMERIC(10,2),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- TRANSPORT STUDENTS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS transport_students (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    route_id UUID NOT NULL REFERENCES transport_routes(id) ON DELETE CASCADE,
    pickup_point TEXT,
    start_date DATE,
    end_date DATE,
    status TEXT CHECK (status IN ('active', 'suspended', 'cancelled')) DEFAULT 'active',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- BUDGET & EXPENSES TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS budgets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    name TEXT NOT NULL, -- e.g., "Term 1 2026"
    academic_year TEXT NOT NULL,
    term INTEGER,
    total_budget NUMERIC(12,2) NOT NULL,
    status TEXT CHECK (status IN ('draft', 'approved', 'closed')) DEFAULT 'draft',
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    budget_id UUID REFERENCES budgets(id) ON DELETE SET NULL,
    category TEXT CHECK (category IN ('salaries', 'utilities', 'maintenance', 'supplies', 'transport', 'events', 'other')) NOT NULL,
    description TEXT NOT NULL,
    amount NUMERIC(12,2) NOT NULL,
    expense_date DATE NOT NULL,
    vendor TEXT,
    receipt_number TEXT,
    status TEXT CHECK (status IN ('pending', 'approved', 'paid', 'rejected')) DEFAULT 'pending',
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- STUDENT BEHAVIOR LOG TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS behavior_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    incident_type TEXT CHECK (incident_type IN ('positive', 'negative', 'neutral')) NOT NULL,
    category TEXT, -- e.g., "Disrespect", "Homework", "Helping others"
    description TEXT NOT NULL,
    action_taken TEXT,
    points INTEGER DEFAULT 0, -- Positive/Negative points
    recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- DISCIPLINE TABLE (incident register behind /dashboard/discipline)
-- ============================================
CREATE TABLE IF NOT EXISTS discipline (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_id UUID REFERENCES students(id) ON DELETE CASCADE,
    exam_id UUID REFERENCES exams(id) ON DELETE SET NULL,
    incident_type TEXT NOT NULL,
    description TEXT NOT NULL,
    action_taken TEXT,
    follow_up_date DATE,
    resolved BOOLEAN NOT NULL DEFAULT false,
    reported_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- LESSON PLANS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS lesson_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    teacher_id UUID REFERENCES users(id) ON DELETE SET NULL,
    subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
    class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    topic TEXT NOT NULL,
    subtopics TEXT, -- JSON array
    objectives TEXT,
    teaching_method TEXT,
    materials_needed TEXT,
    procedure TEXT,
    assessment TEXT,
    homework TEXT,
    duration INTEGER, -- minutes
    lesson_date DATE,
    term INTEGER,
    academic_year TEXT,
    status TEXT CHECK (status IN ('draft', 'completed', 'cancelled')) DEFAULT 'draft',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- SCHEME OF WORK TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS scheme_of_work (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    term INTEGER NOT NULL,
    academic_year TEXT NOT NULL,
    week_number INTEGER,
    topic TEXT NOT NULL,
    subtopics TEXT, -- JSON array
    objectives TEXT,
    resources TEXT,
    status TEXT CHECK (status IN ('not_started', 'in_progress', 'completed')) DEFAULT 'not_started',
    completed_date DATE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- TEACHER TIMETABLE TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS teacher_timetable (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    class_id UUID REFERENCES classes(id) ON DELETE CASCADE,
    subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
    day_of_week INTEGER NOT NULL, -- 1=Monday, 7=Sunday
    period_number INTEGER NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    room TEXT,
    academic_year TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- DORM ATTENDANCE TABLE (Nightly Attendance)
-- ============================================
CREATE TABLE IF NOT EXISTS dorm_attendance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    dorm_id UUID REFERENCES dorms(id) ON DELETE CASCADE,
    student_id UUID REFERENCES students(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    check_type TEXT NOT NULL DEFAULT 'night' CHECK (check_type IN ('morning', 'night')),
    status TEXT CHECK (status IN ('present', 'absent', 'sick', 'permission')) DEFAULT 'present',
    absence_reason TEXT,
    absence_notes TEXT,
    notes TEXT,
    checked_by UUID REFERENCES users(id) ON DELETE SET NULL,
    checked_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(dorm_id, student_id, date, check_type)
);

-- ============================================
-- HOMEWORK SUBMISSIONS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS homework_submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    homework_id UUID REFERENCES homework(id) ON DELETE CASCADE,
    student_id UUID REFERENCES students(id) ON DELETE CASCADE,
    submitted_at TIMESTAMPTZ,
    marks_obtained INTEGER,
    feedback TEXT,
    status TEXT CHECK (status IN ('pending', 'submitted', 'graded', 'late')) DEFAULT 'pending',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(homework_id, student_id)
);

-- ============================================
-- UNEB CANDIDATES TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS uneb_candidates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    student_id UUID REFERENCES students(id) ON DELETE CASCADE,
    exam_type TEXT CHECK (exam_type IN ('PLE', 'UCE', 'UACE')) NOT NULL,
    index_number TEXT,
    registration_status TEXT CHECK (registration_status IN ('pending', 'registered', 'confirmed')) DEFAULT 'pending',
    fees_paid BOOLEAN DEFAULT false,
    photo_url TEXT,
    academic_year TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(school_id, student_id, exam_type, academic_year)
);

-- ============================================
-- STUDENT PROMOTIONS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS student_promotions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    student_id UUID REFERENCES students(id) ON DELETE CASCADE,
    from_class_id UUID REFERENCES classes(id) ON DELETE SET NULL,
    to_class_id UUID REFERENCES classes(id) ON DELETE SET NULL,
    academic_year TEXT NOT NULL,
    promotion_type TEXT,
    promoted_by UUID REFERENCES users(id) ON DELETE SET NULL,
    promoted_at TIMESTAMPTZ DEFAULT NOW(),
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- PAYMENT PLANS TABLE (EMI)
-- ============================================
CREATE TABLE IF NOT EXISTS payment_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    student_id UUID REFERENCES students(id) ON DELETE CASCADE,
    total_amount INTEGER NOT NULL,
    installments INTEGER NOT NULL DEFAULT 3,
    start_date DATE NOT NULL,
    status TEXT CHECK (status IN ('active', 'completed', 'defaulted', 'cancelled')) DEFAULT 'active',
    academic_year TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- PAYMENT PLAN INSTALLMENTS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS payment_plan_installments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_id UUID REFERENCES payment_plans(id) ON DELETE CASCADE,
    due_date DATE NOT NULL,
    amount INTEGER NOT NULL,
    paid BOOLEAN DEFAULT false,
    paid_date TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- SMS TEMPLATES TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS sms_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    message TEXT NOT NULL,
    is_active BOOLEAN DEFAULT true,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE sms_templates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users sms_templates all" ON sms_templates;
CREATE POLICY "School users sms_templates all" ON sms_templates FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- LEAVE APPROVAL WORKFLOW TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS leave_approvals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    leave_request_id UUID REFERENCES leave_requests(id) ON DELETE CASCADE,
    approver_id UUID REFERENCES users(id) ON DELETE SET NULL,
    status TEXT CHECK (status IN ('pending', 'approved', 'rejected')) DEFAULT 'pending',
    comments TEXT,
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- EXPENSE APPROVAL TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS expense_approvals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    expense_id UUID REFERENCES expenses(id) ON DELETE CASCADE,
    approver_id UUID REFERENCES users(id) ON DELETE SET NULL,
    status TEXT CHECK (status IN ('pending', 'approved', 'rejected')) DEFAULT 'pending',
    comments TEXT,
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- SUBSCRIPTION PAYMENTS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS subscription_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE NOT NULL,
    plan TEXT CHECK (plan IN ('free_trial', 'basic', 'premium', 'max', 'starter', 'growth', 'enterprise', 'lifetime')) NOT NULL,
    amount NUMERIC(12,2) NOT NULL,
    currency TEXT DEFAULT 'UGX',
    provider TEXT CHECK (provider IN ('stripe', 'paypal', 'mtn', 'airtel', 'system')) NOT NULL,
    transaction_id TEXT NOT NULL,
    payment_status TEXT CHECK (payment_status IN ('pending', 'processing', 'completed', 'failed', 'refunded')) DEFAULT 'pending',
    customer_id TEXT,
    subscription_id TEXT,
    invoice_url TEXT,
    receipt_url TEXT,
    payment_method_detail TEXT,
    phone_number TEXT,
    paid_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_subscription_payments_transaction ON subscription_payments(transaction_id);
CREATE INDEX IF NOT EXISTS idx_subscription_payments_school ON subscription_payments(school_id);
CREATE INDEX IF NOT EXISTS idx_subscription_payments_status ON subscription_payments(payment_status);

-- ============================================
-- PAYMENT HISTORY TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS payment_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE NOT NULL,
    payment_id UUID REFERENCES subscription_payments(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    description TEXT,
    metadata JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_history_school ON payment_history(school_id);
CREATE INDEX IF NOT EXISTS idx_payment_history_payment ON payment_history(payment_id);

-- ============================================
-- MOBILE MONEY PENDING PAYMENTS
-- ============================================
CREATE TABLE IF NOT EXISTS pending_mobile_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE NOT NULL,
    plan TEXT NOT NULL,
    amount NUMERIC(12,2) NOT NULL,
    provider TEXT CHECK (provider IN ('mtn', 'airtel')) NOT NULL,
    phone_number TEXT NOT NULL,
    reference TEXT NOT NULL,
    status TEXT CHECK (status IN ('pending', 'completed', 'failed', 'expired')) DEFAULT 'pending',
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(reference)
);

CREATE INDEX IF NOT EXISTS idx_pending_mobile_payments_reference ON pending_mobile_payments(reference);
CREATE INDEX IF NOT EXISTS idx_pending_mobile_payments_school ON pending_mobile_payments(school_id);

ALTER TABLE subscription_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE pending_mobile_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "School users subscription payments all" ON subscription_payments;
CREATE POLICY "School users subscription payments all" ON subscription_payments FOR ALL TO authenticated USING (
  school_id = my_school_id()
);

DROP POLICY IF EXISTS "School users payment history all" ON payment_history;
CREATE POLICY "School users payment history all" ON payment_history FOR ALL TO authenticated USING (
  school_id = my_school_id()
);

DROP POLICY IF EXISTS "School users pending mobile payments all" ON pending_mobile_payments;
CREATE POLICY "School users pending mobile payments all" ON pending_mobile_payments FOR ALL TO authenticated USING (
  school_id = my_school_id()
);

-- ============================================
-- MARKETER COMMISSION SYSTEM
-- ============================================

CREATE TABLE IF NOT EXISTS marketer_earnings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    marketer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    school_id UUID REFERENCES schools(id) ON DELETE SET NULL,
    earning_type TEXT NOT NULL CHECK (earning_type IN ('onboarding_bonus', 'subscription_commission', 'performance_bonus', 'adjustment', 'digitization_fee')),
    amount NUMERIC(12,2) NOT NULL,
    currency TEXT DEFAULT 'UGX',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'cancelled', 'paid')),
    notes TEXT,
    period_start DATE,
    period_end DATE,
    paid_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_marketer_earnings_marketer ON marketer_earnings (marketer_id);
CREATE INDEX IF NOT EXISTS idx_marketer_earnings_status ON marketer_earnings (status);
CREATE INDEX IF NOT EXISTS idx_marketer_earnings_school ON marketer_earnings (school_id);

ALTER TABLE marketer_earnings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "marketer_earnings_super_admin" ON marketer_earnings;
CREATE POLICY "marketer_earnings_super_admin" ON marketer_earnings FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM users WHERE auth_id = auth.uid() AND role = 'super_admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM users WHERE auth_id = auth.uid() AND role = 'super_admin'));

DROP POLICY IF EXISTS "marketer_earnings_self_read" ON marketer_earnings;
CREATE POLICY "marketer_earnings_self_read" ON marketer_earnings FOR SELECT TO authenticated
  USING (marketer_id IN (SELECT id FROM users WHERE auth_id = auth.uid()));

CREATE TABLE IF NOT EXISTS marketer_payouts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    marketer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount NUMERIC(12,2) NOT NULL,
    currency TEXT DEFAULT 'UGX',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'paid', 'cancelled')),
    paid_at TIMESTAMPTZ,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_marketer_payouts_marketer ON marketer_payouts (marketer_id);
CREATE INDEX IF NOT EXISTS idx_marketer_payouts_status ON marketer_payouts (status);

ALTER TABLE marketer_payouts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "marketer_payouts_super_admin" ON marketer_payouts;
CREATE POLICY "marketer_payouts_super_admin" ON marketer_payouts FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM users WHERE auth_id = auth.uid() AND role = 'super_admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM users WHERE auth_id = auth.uid() AND role = 'super_admin'));

DROP POLICY IF EXISTS "marketer_payouts_self_read" ON marketer_payouts;
CREATE POLICY "marketer_payouts_self_read" ON marketer_payouts FOR SELECT TO authenticated
  USING (marketer_id IN (SELECT id FROM users WHERE auth_id = auth.uid()));

-- ============================================
-- ADDITIONAL TABLES FOR PRODUCTION READINESS
-- ============================================

-- 1. BUDGET ITEMS (Persistence for Budgeting Module)
CREATE TABLE IF NOT EXISTS budget_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    category TEXT NOT NULL,
    type TEXT CHECK (type IN ('income', 'expense')) NOT NULL,
    budgeted NUMERIC(12,2) DEFAULT 0,
    actual NUMERIC(12,2) DEFAULT 0,
    academic_year TEXT,
    term INTEGER,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(school_id, category, academic_year, term)
);

-- 2. PAYROLL HISTORY (Tracking processed salaries)
CREATE TABLE IF NOT EXISTS payroll_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    staff_id UUID REFERENCES users(id) ON DELETE CASCADE,
    month TEXT NOT NULL, -- e.g. "April 2026"
    gross_pay NUMERIC(12,2) NOT NULL,
    nssf_deduction NUMERIC(12,2) DEFAULT 0,
    paye_tax NUMERIC(12,2) DEFAULT 0,
    other_deductions NUMERIC(12,2) DEFAULT 0,
    net_pay NUMERIC(12,2) NOT NULL,
    status TEXT CHECK (status IN ('pending', 'paid')) DEFAULT 'pending',
    payment_method TEXT,
    processed_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(staff_id, month)
);

-- 3. LIBRARY BOOKS
CREATE TABLE IF NOT EXISTS library_books (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    isbn TEXT,
    title TEXT NOT NULL,
    author TEXT,
    publisher TEXT,
    year_published INTEGER,
    category TEXT,
    total_copies INTEGER DEFAULT 1,
    available_copies INTEGER DEFAULT 1,
    shelf_location TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. LIBRARY CHECKOUTS
CREATE TABLE IF NOT EXISTS library_checkouts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    book_id UUID NOT NULL REFERENCES library_books(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    checkout_date DATE DEFAULT CURRENT_DATE,
    due_date DATE,
    return_date DATE,
    status TEXT CHECK (status IN ('checked_out', 'returned', 'overdue')) DEFAULT 'checked_out',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- RLS for new tables
ALTER TABLE budget_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE library_books ENABLE ROW LEVEL SECURITY;
ALTER TABLE library_checkouts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "School users budget_items all" ON budget_items FOR ALL TO authenticated USING (school_id = my_school_id());
CREATE POLICY "School users payroll_history all" ON payroll_history FOR ALL TO authenticated USING (school_id = my_school_id());
CREATE POLICY "School users library_books all" ON library_books FOR ALL TO authenticated USING (school_id = my_school_id());
CREATE POLICY "School users library_checkouts all" ON library_checkouts FOR ALL TO authenticated USING (school_id = my_school_id());

-- ============================================
-- MEAL SERVICE RULES TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS meal_service_rules (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        meal_type TEXT NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'supper')),
        is_enabled BOOLEAN NOT NULL DEFAULT false,
        eligibility TEXT NOT NULL DEFAULT 'all' CHECK (eligibility IN ('all', 'boarding_only')),
        start_time TIME,
        end_time TIME,
        max_servings_per_day SMALLINT NOT NULL DEFAULT 1 CHECK (max_servings_per_day >= 1 AND max_servings_per_day <= 3),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (school_id, meal_type)
);

-- ============================================
-- MEAL SCAN LOGS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS meal_scan_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        meal_type TEXT NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'supper')),
        service_date DATE NOT NULL DEFAULT (timezone('Africa/Kampala', now()))::date,
        served_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        served_by UUID REFERENCES users(id) ON DELETE SET NULL,
        source TEXT NOT NULL DEFAULT 'scanner',
        notes TEXT,
        UNIQUE (school_id, student_id, meal_type, service_date)
);

CREATE INDEX IF NOT EXISTS idx_meal_scan_logs_school_date ON meal_scan_logs (school_id, service_date DESC);
CREATE INDEX IF NOT EXISTS idx_meal_scan_logs_student_date ON meal_scan_logs (student_id, service_date DESC);

CREATE OR REPLACE FUNCTION touch_meal_service_rules_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_touch_meal_service_rules_updated_at ON meal_service_rules;
CREATE TRIGGER trg_touch_meal_service_rules_updated_at
BEFORE UPDATE ON meal_service_rules
FOR EACH ROW
EXECUTE FUNCTION touch_meal_service_rules_updated_at();

ALTER TABLE meal_service_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE meal_scan_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "school users can read meal_service_rules" ON meal_service_rules;
CREATE POLICY "school users can read meal_service_rules"
ON meal_service_rules
FOR SELECT
TO authenticated
USING (school_id = my_school_id());

DROP POLICY IF EXISTS "school admins can write meal_service_rules" ON meal_service_rules;
CREATE POLICY "school admins can write meal_service_rules"
ON meal_service_rules
FOR ALL
TO authenticated
USING (school_id = my_school_id() AND is_school_admin())
WITH CHECK (school_id = my_school_id() AND is_school_admin());

DROP POLICY IF EXISTS "school users can read meal_scan_logs" ON meal_scan_logs;
CREATE POLICY "school users can read meal_scan_logs"
ON meal_scan_logs
FOR SELECT
TO authenticated
USING (school_id = my_school_id());

DROP POLICY IF EXISTS "school users can insert meal_scan_logs" ON meal_scan_logs;
CREATE POLICY "school users can insert meal_scan_logs"
ON meal_scan_logs
FOR INSERT
TO authenticated
WITH CHECK (school_id = my_school_id());

DROP POLICY IF EXISTS "school admins can delete meal_scan_logs" ON meal_scan_logs;
CREATE POLICY "school admins can delete meal_scan_logs"
ON meal_scan_logs
FOR DELETE
TO authenticated
USING (school_id = my_school_id() AND is_school_admin());

CREATE OR REPLACE FUNCTION cleanup_old_meal_scan_logs()
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
    DELETE FROM meal_scan_logs
    WHERE service_date < (timezone('Africa/Kampala', now()))::date;
END;
$$;

-- ============================================
-- SCAN EVENT LOGS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS scan_event_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    entity_type TEXT NOT NULL CHECK (entity_type IN ('student_meal', 'staff_attendance')),
    target_id UUID,
    meal_type TEXT CHECK (meal_type IN ('breakfast', 'lunch', 'supper')),
    attendance_action TEXT CHECK (attendance_action IN ('check_in', 'check_out')),
    operator_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    scanner_id TEXT,
    source TEXT NOT NULL DEFAULT 'scanner',
    raw_scan_hash TEXT,
    is_signed BOOLEAN NOT NULL DEFAULT false,
    signature_valid BOOLEAN,
    decision TEXT NOT NULL CHECK (decision IN ('allowed', 'blocked')),
    reason_code TEXT NOT NULL,
    reason_message TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_scan_event_logs_school_created ON scan_event_logs (school_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_scan_event_logs_target_created ON scan_event_logs (target_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_scan_event_logs_reason_code ON scan_event_logs (reason_code);

ALTER TABLE scan_event_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "school users can read scan_event_logs" ON scan_event_logs;
CREATE POLICY "school users can read scan_event_logs"
ON scan_event_logs
FOR SELECT
TO authenticated
USING (school_id = my_school_id());

DROP POLICY IF EXISTS "school users can insert scan_event_logs" ON scan_event_logs;
CREATE POLICY "school users can insert scan_event_logs"
ON scan_event_logs
FOR INSERT
TO authenticated
WITH CHECK (school_id = my_school_id());

DROP POLICY IF EXISTS "school admins can delete scan_event_logs" ON scan_event_logs;
CREATE POLICY "school admins can delete scan_event_logs"
ON scan_event_logs
FOR DELETE
TO authenticated
USING (school_id = my_school_id() AND is_school_admin());

-- ============================================
-- GRADING SCHEMES TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS grading_schemes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    name TEXT NOT NULL DEFAULT 'UNEB',
    subject_id UUID REFERENCES subjects(id) ON DELETE CASCADE,
    min_score NUMERIC(5,2) NOT NULL,
    max_score NUMERIC(5,2) NOT NULL,
    grade TEXT NOT NULL,
    points INTEGER DEFAULT 0,
    division TEXT,
    is_default BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE grading_schemes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users grading_schemes select" ON grading_schemes;
CREATE POLICY "School users grading_schemes select"
ON grading_schemes
FOR SELECT
TO authenticated
USING (school_id = my_school_id());

DROP POLICY IF EXISTS "School users grading_schemes write" ON grading_schemes;
CREATE POLICY "School users grading_schemes write"
ON grading_schemes
FOR ALL
TO authenticated
USING (school_id = my_school_id())
WITH CHECK (school_id = my_school_id());

-- Insert default UNEB grading scheme
INSERT INTO grading_schemes (school_id, name, min_score, max_score, grade, points, division, is_default) VALUES
(NULL, 'UNEB', 80, 100, 'D1', 1, 'Division I', true),
(NULL, 'UNEB', 70, 79, 'D2', 2, 'Division I', false),
(NULL, 'UNEB', 65, 69, 'C3', 3, 'Division II', false),
(NULL, 'UNEB', 60, 64, 'C4', 4, 'Division II', false),
(NULL, 'UNEB', 55, 59, 'C5', 5, 'Division III', false),
(NULL, 'UNEB', 50, 54, 'C6', 6, 'Division III', false),
(NULL, 'UNEB', 45, 49, 'P7', 7, 'Division IV', false),
(NULL, 'UNEB', 40, 44, 'P8', 8, 'Division IV', false),
(NULL, 'UNEB', 0, 39, 'F9', 9, 'Ungraded', false)
ON CONFLICT DO NOTHING;

-- Parent RLS on report_cards
DROP POLICY IF EXISTS "Parents view own children report_cards" ON report_cards;
CREATE POLICY "Parents view own children report_cards"
ON report_cards
FOR SELECT
TO authenticated
USING (
  student_id IN (
    SELECT ps.student_id
    FROM parent_students ps
    JOIN users u ON u.id = ps.parent_id
    WHERE u.auth_id = auth.uid()
  )
);

-- ============================================================================
-- RLS for tables defined earlier without row-level security
-- These were added in migrations but not backported to schema.sql
-- ============================================================================

ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users audit_log select" ON audit_log;
CREATE POLICY "School users audit_log select" ON audit_log FOR SELECT TO authenticated USING (school_id = my_school_id());
DROP POLICY IF EXISTS "School users audit_log insert" ON audit_log;
CREATE POLICY "School users audit_log insert" ON audit_log FOR INSERT TO authenticated WITH CHECK (school_id = my_school_id());

ALTER TABLE homework ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users homework all" ON homework;
CREATE POLICY "School users homework all" ON homework FOR ALL TO authenticated
USING (
  (school_id = my_school_id() AND is_staff_role())
  OR (school_id = my_school_id() AND class_id IS NULL)
  OR class_id IN (SELECT DISTINCT s.class_id FROM students s WHERE s.id IN (SELECT my_student_ids()) AND s.class_id IS NOT NULL)
)
WITH CHECK (school_id = my_school_id() AND is_staff_role());

ALTER TABLE exams ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users exams all" ON exams;
CREATE POLICY "School users exams all" ON exams FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

ALTER TABLE exam_scores ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users exam_scores all" ON exam_scores;
CREATE POLICY "School users exam_scores all" ON exam_scores FOR ALL TO authenticated USING (student_id IN (SELECT id FROM students WHERE school_id = my_school_id())) WITH CHECK (student_id IN (SELECT id FROM students WHERE school_id = my_school_id()));

ALTER TABLE exam_paper_answers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users exam answers all" ON exam_paper_answers;
CREATE POLICY "School users exam answers all" ON exam_paper_answers FOR ALL TO authenticated USING (school_id = my_school_id() AND is_staff_role()) WITH CHECK (school_id = my_school_id() AND is_staff_role());

ALTER TABLE exam_paper_submissions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff manage paper submissions" ON exam_paper_submissions;
CREATE POLICY "Staff manage paper submissions" ON exam_paper_submissions FOR ALL TO authenticated
USING (
  school_id = my_school_id() AND is_staff_role()
  AND EXISTS (
    SELECT 1 FROM exams
    WHERE exams.id = exam_paper_submissions.exam_id
      AND exams.school_id = exam_paper_submissions.school_id
      AND (
        NOT EXISTS (SELECT 1 FROM users WHERE auth_id = auth.uid() AND role IN ('teacher', 'class_teacher'))
        OR exams.class_id IN (
          SELECT id FROM classes WHERE class_teacher_id = (SELECT id FROM users WHERE auth_id = auth.uid())
          UNION
          SELECT class_id FROM teacher_subjects WHERE teacher_id = (SELECT id FROM users WHERE auth_id = auth.uid())
        )
      )
  )
)
WITH CHECK (
  school_id = my_school_id() AND is_staff_role()
  AND EXISTS (
    SELECT 1 FROM exams
    WHERE exams.id = exam_paper_submissions.exam_id
      AND exams.school_id = exam_paper_submissions.school_id
      AND (
        NOT EXISTS (SELECT 1 FROM users WHERE auth_id = auth.uid() AND role IN ('teacher', 'class_teacher'))
        OR exams.class_id IN (
          SELECT id FROM classes WHERE class_teacher_id = (SELECT id FROM users WHERE auth_id = auth.uid())
          UNION
          SELECT class_id FROM teacher_subjects WHERE teacher_id = (SELECT id FROM users WHERE auth_id = auth.uid())
        )
      )
  )
);
DROP POLICY IF EXISTS "Students read own paper submissions" ON exam_paper_submissions;
CREATE POLICY "Students read own paper submissions" ON exam_paper_submissions FOR SELECT TO authenticated
USING (student_id IN (SELECT my_student_ids()) AND EXISTS (SELECT 1 FROM users WHERE auth_id = auth.uid() AND role = 'student'));
DROP POLICY IF EXISTS "Students submit own published papers" ON exam_paper_submissions;
CREATE POLICY "Students submit own published papers" ON exam_paper_submissions FOR INSERT TO authenticated
WITH CHECK (
    student_id IN (SELECT my_student_ids())
    AND EXISTS (SELECT 1 FROM users WHERE auth_id = auth.uid() AND role = 'student')
    AND school_id = my_school_id()
    AND marks_awarded IS NULL AND feedback IS NULL AND marked_by IS NULL
    AND EXISTS (SELECT 1 FROM exams WHERE exams.id = exam_id AND exams.school_id = exam_paper_submissions.school_id AND exams.class_id IN (SELECT class_id FROM students WHERE id IN (SELECT my_student_ids())) AND exams.paper_model #>> '{assignment,published}' = 'true')
);

ALTER TABLE dorms ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users dorms select" ON dorms;
CREATE POLICY "School users dorms select" ON dorms FOR SELECT TO authenticated USING (school_id = my_school_id());
DROP POLICY IF EXISTS "School admins dorms write" ON dorms;
CREATE POLICY "School admins dorms write" ON dorms FOR ALL TO authenticated USING (school_id = my_school_id() AND (is_school_admin() OR is_school_staff(my_school_id()))) WITH CHECK (school_id = my_school_id() AND (is_school_admin() OR is_school_staff(my_school_id())));

ALTER TABLE dorm_students ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users dorm_students all" ON dorm_students;
DROP POLICY IF EXISTS "School users dorm_students select" ON dorm_students;
CREATE POLICY "School users dorm_students select" ON dorm_students FOR SELECT TO authenticated USING (dorm_id IN (SELECT id FROM dorms WHERE school_id = my_school_id()));
DROP POLICY IF EXISTS "School staff dorm_students write" ON dorm_students;
CREATE POLICY "School staff dorm_students write" ON dorm_students FOR ALL TO authenticated USING (dorm_id IN (SELECT id FROM dorms WHERE school_id = my_school_id()) AND (is_school_admin() OR is_school_staff(my_school_id()))) WITH CHECK (dorm_id IN (SELECT id FROM dorms WHERE school_id = my_school_id()) AND (is_school_admin() OR is_school_staff(my_school_id())));

ALTER TABLE dorm_rooms ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users dorm_rooms select" ON dorm_rooms;
CREATE POLICY "School users dorm_rooms select" ON dorm_rooms FOR SELECT TO authenticated USING (dorm_id IN (SELECT id FROM dorms WHERE school_id = my_school_id()));
DROP POLICY IF EXISTS "School staff dorm_rooms write" ON dorm_rooms;
CREATE POLICY "School staff dorm_rooms write" ON dorm_rooms FOR ALL TO authenticated USING (dorm_id IN (SELECT id FROM dorms WHERE school_id = my_school_id()) AND (is_school_admin() OR is_school_staff(my_school_id()))) WITH CHECK (dorm_id IN (SELECT id FROM dorms WHERE school_id = my_school_id()) AND (is_school_admin() OR is_school_staff(my_school_id())));

ALTER TABLE dorm_incidents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users dorm_incidents select" ON dorm_incidents;
CREATE POLICY "School users dorm_incidents select" ON dorm_incidents FOR SELECT TO authenticated USING (school_id = my_school_id());
DROP POLICY IF EXISTS "School staff dorm_incidents write" ON dorm_incidents;
CREATE POLICY "School staff dorm_incidents write" ON dorm_incidents FOR ALL TO authenticated USING (school_id = my_school_id() AND (is_school_admin() OR is_school_staff(my_school_id()))) WITH CHECK (school_id = my_school_id() AND (is_school_admin() OR is_school_staff(my_school_id())));

ALTER TABLE leave_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users leave_requests all" ON leave_requests;
CREATE POLICY "School users leave_requests all" ON leave_requests FOR ALL TO authenticated USING (school_id = my_school_id() OR EXISTS (SELECT 1 FROM users u WHERE u.id = staff_id AND u.school_id = my_school_id())) WITH CHECK (school_id = my_school_id() OR EXISTS (SELECT 1 FROM users u WHERE u.id = staff_id AND u.school_id = my_school_id()));

ALTER TABLE subject_allocations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users subject_allocations all" ON subject_allocations;
CREATE POLICY "School users subject_allocations all" ON subject_allocations FOR ALL TO authenticated USING (class_id IN (SELECT id FROM classes WHERE school_id = my_school_id())) WITH CHECK (class_id IN (SELECT id FROM classes WHERE school_id = my_school_id()));

ALTER TABLE health_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users health_records all" ON health_records;
CREATE POLICY "School users health_records all" ON health_records FOR ALL TO authenticated USING ((student_id IN (SELECT id FROM students WHERE school_id = my_school_id())) OR (student_id IS NULL AND school_id = my_school_id())) WITH CHECK ((student_id IN (SELECT id FROM students WHERE school_id = my_school_id())) OR (student_id IS NULL AND school_id = my_school_id()));

ALTER TABLE health_visits ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users health_visits all" ON health_visits;
CREATE POLICY "School users health_visits all" ON health_visits FOR ALL TO authenticated USING (student_id IN (SELECT id FROM students WHERE school_id = my_school_id())) WITH CHECK (student_id IN (SELECT id FROM students WHERE school_id = my_school_id()));

ALTER TABLE assets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users assets all" ON assets;
CREATE POLICY "School users assets all" ON assets FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

ALTER TABLE asset_assignments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users asset_assignments all" ON asset_assignments;
CREATE POLICY "School users asset_assignments all" ON asset_assignments FOR ALL TO authenticated USING (asset_id IN (SELECT id FROM assets WHERE school_id = my_school_id())) WITH CHECK (asset_id IN (SELECT id FROM assets WHERE school_id = my_school_id()));

ALTER TABLE transport_routes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users transport_routes all" ON transport_routes;
CREATE POLICY "School users transport_routes all" ON transport_routes FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

ALTER TABLE transport_students ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users transport_students all" ON transport_students;
CREATE POLICY "School users transport_students all" ON transport_students FOR ALL TO authenticated USING (student_id IN (SELECT id FROM students WHERE school_id = my_school_id())) WITH CHECK (student_id IN (SELECT id FROM students WHERE school_id = my_school_id()));

ALTER TABLE budgets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users budgets all" ON budgets;
CREATE POLICY "School users budgets all" ON budgets FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users expenses all" ON expenses;
CREATE POLICY "School users expenses all" ON expenses FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

ALTER TABLE behavior_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users behavior_logs all" ON behavior_logs;
CREATE POLICY "School users behavior_logs all" ON behavior_logs FOR ALL TO authenticated USING (student_id IN (SELECT id FROM students WHERE school_id = my_school_id())) WITH CHECK (student_id IN (SELECT id FROM students WHERE school_id = my_school_id()));

ALTER TABLE discipline ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users discipline select" ON discipline;
CREATE POLICY "School users discipline select" ON discipline FOR SELECT TO authenticated USING (school_id = my_school_id());
DROP POLICY IF EXISTS "School staff discipline write" ON discipline;
CREATE POLICY "School staff discipline write" ON discipline FOR ALL TO authenticated USING (school_id = my_school_id() AND (is_school_admin() OR is_school_staff(my_school_id()))) WITH CHECK (school_id = my_school_id() AND (is_school_admin() OR is_school_staff(my_school_id())));

ALTER TABLE lesson_plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School staff lesson_plans all" ON lesson_plans;
CREATE POLICY "School staff lesson_plans all" ON lesson_plans FOR ALL TO authenticated USING (school_id = my_school_id() AND is_school_staff(my_school_id())) WITH CHECK (school_id = my_school_id() AND is_school_staff(my_school_id()));

ALTER TABLE scheme_of_work ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users scheme_of_work all" ON scheme_of_work;
CREATE POLICY "School users scheme_of_work all" ON scheme_of_work FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

ALTER TABLE teacher_timetable ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users teacher_timetable all" ON teacher_timetable;
CREATE POLICY "School users teacher_timetable all" ON teacher_timetable FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM users u WHERE u.id = teacher_timetable.teacher_id AND u.school_id = my_school_id())) WITH CHECK (EXISTS (SELECT 1 FROM users u WHERE u.id = teacher_timetable.teacher_id AND u.school_id = my_school_id()));

DROP POLICY IF EXISTS "Parents teacher_timetable select" ON teacher_timetable;
CREATE POLICY "Parents teacher_timetable select" ON teacher_timetable
FOR SELECT TO authenticated
USING (class_id IN (SELECT my_children_class_ids()));

ALTER TABLE dorm_attendance ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users dorm_attendance all" ON dorm_attendance;
DROP POLICY IF EXISTS "School users dorm_attendance select" ON dorm_attendance;
CREATE POLICY "School users dorm_attendance select" ON dorm_attendance FOR SELECT TO authenticated USING (school_id = my_school_id());
DROP POLICY IF EXISTS "School staff dorm_attendance write" ON dorm_attendance;
CREATE POLICY "School staff dorm_attendance write" ON dorm_attendance FOR ALL TO authenticated USING (school_id = my_school_id() AND (is_school_admin() OR is_school_staff(my_school_id()))) WITH CHECK (school_id = my_school_id() AND (is_school_admin() OR is_school_staff(my_school_id())));

ALTER TABLE homework_submissions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users homework_submissions all" ON homework_submissions;
CREATE POLICY "School users homework_submissions all" ON homework_submissions FOR ALL TO authenticated
USING (
  (school_id = my_school_id() AND is_staff_role())
  OR student_id IN (SELECT my_student_ids())
)
WITH CHECK (school_id = my_school_id() AND is_staff_role());

ALTER TABLE uneb_candidates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users uneb_candidates all" ON uneb_candidates;
CREATE POLICY "School users uneb_candidates all" ON uneb_candidates FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

ALTER TABLE student_promotions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users student_promotions all" ON student_promotions;
CREATE POLICY "School users student_promotions all" ON student_promotions FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

ALTER TABLE payment_plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users payment_plans all" ON payment_plans;
CREATE POLICY "School users payment_plans all" ON payment_plans FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

ALTER TABLE payment_plan_installments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users payment_plan_installments all" ON payment_plan_installments;
CREATE POLICY "School users payment_plan_installments all" ON payment_plan_installments FOR ALL TO authenticated USING (plan_id IN (SELECT id FROM payment_plans WHERE school_id = my_school_id())) WITH CHECK (plan_id IN (SELECT id FROM payment_plans WHERE school_id = my_school_id()));

ALTER TABLE leave_approvals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users leave_approvals all" ON leave_approvals;
CREATE POLICY "School users leave_approvals all" ON leave_approvals FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

ALTER TABLE expense_approvals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users expense_approvals all" ON expense_approvals;
CREATE POLICY "School users expense_approvals all" ON expense_approvals FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

ALTER TABLE topic_coverage ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users topic_coverage all" ON topic_coverage;
CREATE POLICY "School users topic_coverage all" ON topic_coverage FOR ALL TO authenticated USING (class_id IN (SELECT id FROM classes WHERE school_id = my_school_id())) WITH CHECK (class_id IN (SELECT id FROM classes WHERE school_id = my_school_id()));

-- ============================================
-- RECEIPTS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS receipts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    payment_id UUID REFERENCES fee_payments(id) ON DELETE SET NULL,
    receipt_number TEXT NOT NULL,
    amount NUMERIC(12,2) NOT NULL,
    issued_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(school_id, receipt_number)
);

CREATE SEQUENCE IF NOT EXISTS receipt_number_seq START 1;

CREATE OR REPLACE FUNCTION generate_receipt_number()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
  SELECT 'RCP-' || LPAD(nextval('receipt_number_seq')::TEXT, 6, '0')
$$;

-- Per-school atomic receipt numbering (preferred over the global sequence
-- above: auditors expect per-school sequential books, and INSERT ...
-- ON CONFLICT DO UPDATE serializes concurrent receipting devices).
-- Mirrors supabase/migrations/202609170001_receipt_counters.sql.
CREATE TABLE IF NOT EXISTS receipt_counters (
  school_id UUID PRIMARY KEY REFERENCES schools(id) ON DELETE CASCADE,
  last_number INTEGER NOT NULL DEFAULT 0
);
ALTER TABLE receipt_counters ENABLE ROW LEVEL SECURITY;
-- No permissive policies: only the SECURITY DEFINER function below touches it.

CREATE OR REPLACE FUNCTION next_receipt_number(p_school_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_num INTEGER;
BEGIN
  INSERT INTO receipt_counters AS rc (school_id, last_number)
  VALUES (p_school_id, 1)
  ON CONFLICT (school_id) DO UPDATE SET last_number = rc.last_number + 1
  RETURNING last_number INTO v_num;
  RETURN 'RCP-' || LPAD(v_num::TEXT, 6, '0');
END;
$$;

GRANT EXECUTE ON FUNCTION next_receipt_number(UUID) TO authenticated;

CREATE INDEX IF NOT EXISTS idx_receipts_school ON receipts(school_id);
CREATE INDEX IF NOT EXISTS idx_receipts_student ON receipts(student_id);
CREATE INDEX IF NOT EXISTS idx_receipts_payment ON receipts(payment_id);
ALTER TABLE receipts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users receipts all" ON receipts;
CREATE POLICY "School users receipts all" ON receipts FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- MODULE CATALOG TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS module_catalog (
  module_key TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  description TEXT,
  icon TEXT,
  annual_price_small NUMERIC(12,2) NOT NULL DEFAULT 0,
  annual_price_medium NUMERIC(12,2) NOT NULL DEFAULT 0,
  annual_price_large NUMERIC(12,2) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE module_catalog ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone authenticated can read module catalog" ON module_catalog FOR SELECT TO authenticated USING (true);

-- ============================================
-- SCHOOL MODULE ENTITLEMENTS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS school_module_entitlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  module_key TEXT NOT NULL REFERENCES module_catalog(module_key) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'trial', 'expired', 'canceled', 'pending')),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ NOT NULL,
  auto_renew BOOLEAN NOT NULL DEFAULT true,
  source TEXT NOT NULL DEFAULT 'purchase',
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (school_id, module_key)
);

CREATE INDEX IF NOT EXISTS idx_school_module_entitlements_school_status ON school_module_entitlements (school_id, status);
CREATE INDEX IF NOT EXISTS idx_school_module_entitlements_module ON school_module_entitlements (module_key);
ALTER TABLE school_module_entitlements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "School users read own entitlements" ON school_module_entitlements FOR SELECT TO authenticated USING (school_id = my_school_id() OR is_super_admin());

-- ============================================
-- SCHOOL MODULE PURCHASES TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS school_module_purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  module_key TEXT NOT NULL REFERENCES module_catalog(module_key) ON DELETE RESTRICT,
  amount_ugx NUMERIC(12,2) NOT NULL DEFAULT 0,
  billing_period TEXT NOT NULL DEFAULT 'annual' CHECK (billing_period IN ('annual')),
  purchase_status TEXT NOT NULL DEFAULT 'pending' CHECK (purchase_status IN ('pending', 'paid', 'failed', 'canceled', 'refunded')),
  payment_provider TEXT,
  payment_reference TEXT,
  purchased_by UUID REFERENCES users(id) ON DELETE SET NULL,
  purchased_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  valid_until TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_school_module_purchases_school_status ON school_module_purchases (school_id, purchase_status);
CREATE INDEX IF NOT EXISTS idx_school_module_purchases_module ON school_module_purchases (module_key);
ALTER TABLE school_module_purchases ENABLE ROW LEVEL SECURITY;
CREATE POLICY "School users read own purchases" ON school_module_purchases FOR SELECT TO authenticated USING (school_id = my_school_id() OR is_super_admin());

-- ============================================
-- SUPPORT TICKETS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS support_tickets (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('bug', 'feature_request', 'custom_package', 'onboarding', 'other')),
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  admin_notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE support_tickets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "School users read own tickets" ON support_tickets FOR SELECT TO authenticated USING (school_id = my_school_id() OR is_school_admin());
CREATE POLICY "School admins create tickets" ON support_tickets FOR INSERT TO authenticated WITH CHECK (school_id = my_school_id());

-- ============================================
-- MOMO DISBURSEMENTS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS momo_disbursements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID REFERENCES students(id) ON DELETE CASCADE,
  parent_phone TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('mtn', 'airtel')),
  amount INTEGER NOT NULL,
  reference TEXT NOT NULL,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  external_transaction_id TEXT,
  error_message TEXT,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_momo_disbursements_school ON momo_disbursements(school_id);
CREATE INDEX IF NOT EXISTS idx_momo_disbursements_status ON momo_disbursements(status);
ALTER TABLE momo_disbursements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "School admins manage disbursements" ON momo_disbursements FOR ALL TO authenticated USING (
  EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role IN ('school_admin', 'admin', 'headmaster', 'bursar'))
);

-- ============================================
-- MODULE HELPER FUNCTIONS
-- ============================================
CREATE OR REPLACE FUNCTION get_module_price_ugx(
  p_module_key TEXT,
  p_size_band TEXT
)
RETURNS NUMERIC
LANGUAGE sql
STABLE
AS $$
  SELECT CASE p_size_band
    WHEN 'large' THEN annual_price_large
    WHEN 'medium' THEN annual_price_medium
    ELSE annual_price_small
  END
  FROM module_catalog
  WHERE module_key = p_module_key
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION is_module_access_active(
  p_school_id UUID,
  p_module_key TEXT
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM school_module_entitlements e
    WHERE e.school_id = p_school_id
      AND e.module_key = p_module_key
      AND e.status IN ('active', 'trial')
      AND e.ends_at >= now()
  );
$$;


-- ============================================================================
-- DRIFT RECONCILIATION: tables defined in migrations/ but missing from this
-- schema file. Added so `supabase db reset` reproduces a complete database.
-- Sources: supabase/migrations/*.sql
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'refund_status') THEN
    CREATE TYPE public.refund_status AS ENUM ('pending', 'approved', 'rejected');
  END IF;
END $$;


CREATE TABLE IF NOT EXISTS public.otps (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  phone TEXT NOT NULL,
  code TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT now(),

  -- One active OTP per phone at a time
  CONSTRAINT otps_unique_phone UNIQUE (phone)
);


CREATE TABLE IF NOT EXISTS public.marketer_leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    marketer_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    school_id UUID REFERENCES public.schools(id) ON DELETE SET NULL,
    school_name TEXT NOT NULL,
    contact_name TEXT,
    contact_phone TEXT,
    contact_email TEXT,
    district TEXT,
    status TEXT NOT NULL DEFAULT 'new'
        CHECK (status IN ('new', 'contacted', 'interested', 'not_interested', 'converted', 'lost')),
    notes TEXT,
    next_follow_up TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);


CREATE TABLE IF NOT EXISTS public.marketer_outreach (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    marketer_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    lead_id UUID REFERENCES public.marketer_leads(id) ON DELETE SET NULL,
    school_id UUID REFERENCES public.schools(id) ON DELETE SET NULL,
    type TEXT NOT NULL CHECK (type IN ('email', 'sms', 'call', 'whatsapp', 'meeting')),
    recipient_name TEXT,
    recipient_contact TEXT,
    subject TEXT,
    content TEXT,
    status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'failed', 'scheduled')),
    sent_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW()
);


CREATE TABLE IF NOT EXISTS public.marketer_referral_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    marketer_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    code TEXT NOT NULL UNIQUE,
    label TEXT,
    clicks INTEGER NOT NULL DEFAULT 0,
    conversions INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW()
);


CREATE TABLE IF NOT EXISTS syllabus_timeline (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    syllabus_id UUID NOT NULL REFERENCES syllabus(id) ON DELETE CASCADE,
    term INTEGER NOT NULL CHECK (term IN (1, 2, 3)),
    academic_year TEXT NOT NULL,
    
    -- Timeline specifics
    week_number INTEGER NOT NULL,
    planned_start_date DATE NOT NULL,
    planned_end_date DATE NOT NULL,
    actual_start_date DATE,
    actual_end_date DATE,
    
    -- Progress tracking
    status TEXT CHECK (status IN ('not_started', 'in_progress', 'completed', 'postponed', 'accelerated')) DEFAULT 'not_started',
    completion_percentage INTEGER DEFAULT 0 CHECK (completion_percentage >= 0 AND completion_percentage <= 100),
    
    -- Teaching metrics
    lessons_planned INTEGER DEFAULT 0,
    lessons_completed INTEGER DEFAULT 0,
    student_comprehension_rating INTEGER CHECK (student_comprehension_rating >= 1 AND student_comprehension_rating <= 5),
    
    -- Notes
    teacher_notes TEXT,
    challenges TEXT,
    adaptations_made TEXT,
    
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    
    UNIQUE(school_id, class_id, subject_id, syllabus_id, term, academic_year, week_number)
);






CREATE TABLE IF NOT EXISTS auto_planner_config (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    
    -- Enable/disable features
    enable_ai_generation BOOLEAN DEFAULT true,
    enable_weekly_distribution BOOLEAN DEFAULT true,
    enable_smart_scheduling BOOLEAN DEFAULT true,
    
    -- Scheduling rules
    lessons_per_week_target INTEGER DEFAULT 2,
    account_for_holidays BOOLEAN DEFAULT true,
    account_for_exams BOOLEAN DEFAULT true,
    
    -- AI preferences
    ai_provider TEXT CHECK (ai_provider IN ('openai', 'claude', 'rules_based')) DEFAULT 'rules_based',
    ai_temperature DECIMAL(3, 2) DEFAULT 0.7, -- 0.0 to 1.0
    
    -- Default lesson structure
    default_lesson_duration INTEGER DEFAULT 40, -- minutes
    include_homework BOOLEAN DEFAULT true,
    include_assessment BOOLEAN DEFAULT true,
    
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    
    UNIQUE(school_id)
);


CREATE TABLE IF NOT EXISTS lesson_plan_generations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    teacher_id UUID REFERENCES users(id) ON DELETE SET NULL,
    syllabus_id UUID REFERENCES syllabus(id) ON DELETE SET NULL,
    
    subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
    class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    term INTEGER NOT NULL,
    academic_year TEXT NOT NULL,
    
    -- Generation details
    topic_count INTEGER DEFAULT 0,
    lessons_generated INTEGER DEFAULT 0,
    
    -- Metadata
    generation_source TEXT CHECK (generation_source IN ('auto', 'ai_enhanced', 'manual_with_suggestions')) DEFAULT 'auto',
    ai_used BOOLEAN DEFAULT false,
    ai_model_used TEXT,
    
    -- Generated lesson plan IDs (JSON array of UUIDs)
    generated_lesson_ids TEXT,
    
    -- Status
    status TEXT CHECK (status IN ('pending', 'completed', 'cancelled')) DEFAULT 'pending',
    error_message TEXT,
    
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);






CREATE TABLE IF NOT EXISTS bug_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    page_url TEXT,
    screenshot_url TEXT,
    browser_info TEXT,
    status TEXT CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')) DEFAULT 'open',
    created_at TIMESTAMPTZ DEFAULT NOW()
);


CREATE TABLE IF NOT EXISTS co_curricular_activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  activity_name TEXT NOT NULL,
  period TEXT, -- e.g., "2023 Q1"
  score NUMERIC,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);


CREATE TABLE IF NOT EXISTS error_logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  school_id UUID,
  user_id TEXT,
  user_role TEXT,
  error_message TEXT NOT NULL,
  error_stack TEXT,
  page_url TEXT,
  browser_info TEXT,
  severity TEXT NOT NULL DEFAULT 'error' CHECK (severity IN ('info', 'warning', 'error', 'critical')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);


CREATE TABLE IF NOT EXISTS feedbacks (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  school_id UUID REFERENCES schools(id) ON DELETE SET NULL,
  user_id TEXT,
  user_name TEXT NOT NULL,
  user_role TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('bug', 'feature_request', 'feedback', 'custom_package')),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  page_url TEXT,
  admin_response TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);


CREATE TABLE IF NOT EXISTS public.library_issues (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
    book_id UUID REFERENCES public.library_books(id) ON DELETE CASCADE,
    student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
    issued_date DATE NOT NULL DEFAULT CURRENT_DATE,
    due_date DATE,
    returned_date DATE,
    status TEXT NOT NULL CHECK (status IN ('issued', 'returned', 'overdue')) DEFAULT 'issued',
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);


CREATE TABLE IF NOT EXISTS plan_features (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plan TEXT NOT NULL CHECK (plan IN ('starter', 'growth', 'enterprise', 'lifetime')),
    feature_key TEXT NOT NULL,
    feature_name TEXT NOT NULL,
    included BOOLEAN DEFAULT TRUE,
    limit_value INTEGER,
    unit TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);


CREATE TABLE IF NOT EXISTS refund_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  fee_payment_id UUID NOT NULL REFERENCES fee_payments(id) ON DELETE CASCADE,
  requested_by UUID NOT NULL REFERENCES users(id) ON DELETE SET NULL,
  amount NUMERIC NOT NULL,
  reason TEXT,
  status refund_status NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);


CREATE TABLE IF NOT EXISTS report_templates (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  template_type TEXT NOT NULL DEFAULT 'report_card',
  config JSONB DEFAULT '{}',
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);


CREATE TABLE IF NOT EXISTS security_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id),
    event_type TEXT NOT NULL CHECK (event_type IN (
        'login_failed', 'login_success', 'logout', 
        'password_reset_requested', 'password_reset_completed',
        'account_locked', 'account_unlocked', 'password_reset_failed',
        'password_reset_reused', 'password_reset_failed_expired'
    )),
    ip_address TEXT,
    user_agent TEXT,
    details JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);


CREATE TABLE IF NOT EXISTS student_conduct (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  student_id UUID REFERENCES students(id) ON DELETE CASCADE,
  school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
  term INTEGER NOT NULL,
  academic_year TEXT NOT NULL,
  punctuality INTEGER DEFAULT 5 CHECK (punctuality BETWEEN 1 AND 5),
  neatness INTEGER DEFAULT 5 CHECK (neatness BETWEEN 1 AND 5),
  honesty INTEGER DEFAULT 5 CHECK (honesty BETWEEN 1 AND 5),
  discipline INTEGER DEFAULT 5 CHECK (discipline BETWEEN 1 AND 5),
  respect INTEGER DEFAULT 5 CHECK (respect BETWEEN 1 AND 5),
  leadership INTEGER DEFAULT 5 CHECK (leadership BETWEEN 1 AND 5),
  cooperation INTEGER DEFAULT 5 CHECK (cooperation BETWEEN 1 AND 5),
  class_teacher_remark TEXT,
  head_teacher_remark TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(student_id, term, academic_year)
);


CREATE TABLE IF NOT EXISTS subscription_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    plan TEXT NOT NULL CHECK (plan IN ('starter', 'growth', 'enterprise', 'lifetime')),
    amount_paid INTEGER NOT NULL,
    currency TEXT DEFAULT 'UGX',
    payment_method TEXT CHECK (payment_method IN ('momo', 'bank', 'cash', 'card', 'paypal')),
    transaction_id TEXT,
    payment_status TEXT CHECK (payment_status IN ('pending', 'completed', 'failed', 'refunded')),
    payment_for_term TEXT,
    student_count INTEGER,
    start_date TIMESTAMPTZ,
    end_date TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);


CREATE TABLE IF NOT EXISTS timetable_constraints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
    teacher_id UUID REFERENCES users(id) ON DELETE CASCADE,
    day_of_week INTEGER CHECK (day_of_week BETWEEN 1 AND 7),
    slot_id UUID REFERENCES timetable_slots(id) ON DELETE CASCADE,
    constraint_type TEXT CHECK (constraint_type IN ('unavailable', 'preferred')) NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);


CREATE INDEX IF NOT EXISTS idx_otps_phone ON public.otps (phone);
CREATE INDEX IF NOT EXISTS idx_otps_expires ON public.otps (expires_at);
CREATE INDEX IF NOT EXISTS idx_marketer_leads_marketer ON public.marketer_leads (marketer_id);
CREATE INDEX IF NOT EXISTS idx_marketer_leads_status ON public.marketer_leads (status);
CREATE INDEX IF NOT EXISTS idx_marketer_leads_created ON public.marketer_leads (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_marketer_outreach_marketer ON public.marketer_outreach (marketer_id);
CREATE INDEX IF NOT EXISTS idx_marketer_outreach_lead ON public.marketer_outreach (lead_id);
CREATE INDEX IF NOT EXISTS idx_marketer_outreach_sent ON public.marketer_outreach (sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_marketer_referral_codes_marketer ON public.marketer_referral_codes (marketer_id);

ALTER TABLE public.otps ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anyone can request OTP" ON public.otps;
CREATE POLICY "Anyone can request OTP" ON public.otps FOR INSERT WITH CHECK (true);
DROP POLICY IF EXISTS "Service role can manage OTPs" ON public.otps;
CREATE POLICY "Service role can manage OTPs" ON public.otps FOR ALL USING (auth.role() = 'service_role');

ALTER TABLE public.marketer_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketer_outreach ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketer_referral_codes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS marketer_leads_self ON public.marketer_leads;
CREATE POLICY marketer_leads_self ON public.marketer_leads FOR ALL USING (marketer_id IN (SELECT id FROM public.users WHERE auth_id = auth.uid() AND role = 'marketer'));
DROP POLICY IF EXISTS marketer_leads_admin ON public.marketer_leads;
CREATE POLICY marketer_leads_admin ON public.marketer_leads FOR ALL USING (EXISTS (SELECT 1 FROM public.users WHERE auth_id = auth.uid() AND role = 'super_admin'));
DROP POLICY IF EXISTS marketer_outreach_self ON public.marketer_outreach;
CREATE POLICY marketer_outreach_self ON public.marketer_outreach FOR ALL USING (marketer_id IN (SELECT id FROM public.users WHERE auth_id = auth.uid() AND role = 'marketer'));
DROP POLICY IF EXISTS marketer_outreach_admin ON public.marketer_outreach;
CREATE POLICY marketer_outreach_admin ON public.marketer_outreach FOR ALL USING (EXISTS (SELECT 1 FROM public.users WHERE auth_id = auth.uid() AND role = 'super_admin'));
DROP POLICY IF EXISTS marketer_referral_codes_self ON public.marketer_referral_codes;
CREATE POLICY marketer_referral_codes_self ON public.marketer_referral_codes FOR ALL USING (marketer_id IN (SELECT id FROM public.users WHERE auth_id = auth.uid() AND role = 'marketer'));
DROP POLICY IF EXISTS marketer_referral_codes_admin ON public.marketer_referral_codes;
CREATE POLICY marketer_referral_codes_admin ON public.marketer_referral_codes FOR ALL USING (EXISTS (SELECT 1 FROM public.users WHERE auth_id = auth.uid() AND role = 'super_admin'));

ALTER TABLE syllabus_timeline ENABLE ROW LEVEL SECURITY;
ALTER TABLE auto_planner_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE lesson_plan_generations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School staff manage syllabus_timeline" ON syllabus_timeline;
CREATE POLICY "School staff manage syllabus_timeline" ON syllabus_timeline FOR ALL USING (school_id IN (SELECT my_school_id()));
DROP POLICY IF EXISTS "School staff manage planner_config" ON auto_planner_config;
CREATE POLICY "School staff manage planner_config" ON auto_planner_config FOR ALL USING (school_id IN (SELECT my_school_id()));
DROP POLICY IF EXISTS "School staff manage generations" ON lesson_plan_generations;
CREATE POLICY "School staff manage generations" ON lesson_plan_generations FOR ALL USING (school_id IN (SELECT my_school_id()));

ALTER TABLE bug_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Bug reports insert" ON bug_reports;
CREATE POLICY "Bug reports insert" ON bug_reports FOR INSERT TO authenticated WITH CHECK (school_id = my_school_id());
DROP POLICY IF EXISTS "Bug reports select" ON bug_reports;
CREATE POLICY "Bug reports select" ON bug_reports FOR SELECT TO authenticated USING (school_id = my_school_id());
DROP POLICY IF EXISTS "Bug reports admin" ON bug_reports;
CREATE POLICY "Bug reports admin" ON bug_reports FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM users WHERE users.auth_id = auth.uid() AND users.role = 'super_admin'));

ALTER TABLE co_curricular_activities ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School users co_curricular all" ON co_curricular_activities;
CREATE POLICY "School users co_curricular all" ON co_curricular_activities FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());
ALTER TABLE error_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "error_logs_select" ON error_logs;
CREATE POLICY "error_logs_select" ON error_logs FOR SELECT TO authenticated USING (school_id = my_school_id());
ALTER TABLE feedbacks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "feedbacks_school" ON feedbacks;
CREATE POLICY "feedbacks_school" ON feedbacks FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());
ALTER TABLE public.library_issues ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "library_issues_all" ON public.library_issues;
CREATE POLICY "library_issues_all" ON public.library_issues FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());
ALTER TABLE plan_features ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Schools can view own plan features" ON plan_features;
CREATE POLICY "Schools can view own plan features" ON plan_features FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Schools can view own subscription history" ON subscription_history;
CREATE POLICY "Schools can view own subscription history" ON subscription_history FOR SELECT TO authenticated USING (school_id = my_school_id());
ALTER TABLE refund_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS refund_select ON refund_requests;
CREATE POLICY refund_select ON refund_requests FOR SELECT USING (school_id = my_school_id());
DROP POLICY IF EXISTS refund_insert ON refund_requests;
CREATE POLICY refund_insert ON refund_requests FOR INSERT WITH CHECK (school_id = my_school_id());
ALTER TABLE report_templates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "report_templates_school" ON report_templates;
CREATE POLICY "report_templates_school" ON report_templates FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());
ALTER TABLE security_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "security_events_all" ON security_events;
CREATE POLICY "security_events_all" ON security_events FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "security_events_insert" ON security_events;
CREATE POLICY "security_events_insert" ON security_events FOR INSERT TO authenticated WITH CHECK (true);
ALTER TABLE student_conduct ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "student_conduct_school" ON student_conduct;
CREATE POLICY "student_conduct_school" ON student_conduct FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());
ALTER TABLE timetable_constraints ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS timetable_constraints_school ON timetable_constraints;
CREATE POLICY timetable_constraints_school ON timetable_constraints FOR ALL TO authenticated USING (school_id = my_school_id()) WITH CHECK (school_id = my_school_id());

-- ============================================
-- FEE SUMMARY (dashboard aggregate)
-- ============================================
-- Sums a school's fee figures in one round trip so the Bursar dashboard is not
-- built from a paginated slice of the roster. Mirrors
-- supabase/migrations/20261208000000_fee_summary_applicability.sql — keep the
-- two in step. SECURITY INVOKER: RLS still decides which rows are visible.

DROP FUNCTION IF EXISTS public.fee_summary(UUID, INTEGER, TEXT);

CREATE OR REPLACE FUNCTION public.fee_summary(
  p_school_id UUID,
  p_term INTEGER DEFAULT NULL,
  p_academic_year TEXT DEFAULT NULL
)
RETURNS TABLE (
  students_count BIGINT,
  expected_total NUMERIC,
  collected_total NUMERIC,
  overdue_count BIGINT,
  high_risk_count BIGINT,
  this_month_total NUMERIC,
  last_month_total NUMERIC,
  overdue_balance NUMERIC,
  defaulters JSONB
)
LANGUAGE SQL
STABLE
SET search_path = public
AS $$
  WITH school_students AS (
    SELECT
      s.id,
      s.class_id,
      s.boarding_status,
      s.takes_meals,
      s.is_new_admission,
      COALESCE(s.opening_balance, 0)::NUMERIC AS opening_balance
    FROM public.students s
    WHERE s.school_id = p_school_id
  ),
  scope AS (
    SELECT
      (p_term IS NULL OR p_academic_year IS NULL) AS unscoped,
      EXISTS (
        SELECT 1
        FROM public.fee_structure t
        JOIN school_students ss ON (t.class_id IS NULL OR t.class_id = ss.class_id)
        WHERE t.school_id = p_school_id
          AND t.deleted_at IS NULL
          AND t.term = p_term
          AND t.academic_year = p_academic_year
      ) AS has_term,
      EXISTS (
        SELECT 1
        FROM public.fee_structure y
        JOIN school_students ss ON (y.class_id IS NULL OR y.class_id = ss.class_id)
        WHERE y.school_id = p_school_id
          AND y.deleted_at IS NULL
          AND y.academic_year = p_academic_year
      ) AS has_year
  ),
  tier AS (
    SELECT CASE
      WHEN unscoped THEN 'all'
      WHEN has_term THEN 'term'
      WHEN has_year THEN 'year'
      ELSE 'all'
    END AS name
    FROM scope
  ),
  fee_rows AS (
    SELECT f.id, f.class_id, f.amount, f.deleted_at, f.name, f.category, f.boarding_status
    FROM public.fee_structure f
    WHERE f.school_id = p_school_id
      AND (
        (SELECT name FROM tier) = 'all'
        OR ((SELECT name FROM tier) = 'term'
            AND f.term = p_term
            AND f.academic_year = p_academic_year)
        OR ((SELECT name FROM tier) = 'year'
            AND f.academic_year = p_academic_year)
      )
  ),
  expected_fees AS (
    SELECT fr.id, fr.class_id, fr.amount, fr.name, fr.category, fr.boarding_status
    FROM fee_rows fr
    WHERE fr.deleted_at IS NULL
  ),
  expected_per_student AS (
    SELECT
      ss.id,
      COALESCE(SUM(ef.amount), 0)::NUMERIC AS struct_total
    FROM school_students ss
    LEFT JOIN expected_fees ef
      ON (ef.class_id IS NULL OR ef.class_id = ss.class_id)
      AND (
        ef.boarding_status IS NULL
        OR ef.boarding_status = 'both'
        OR ef.boarding_status = COALESCE(ss.boarding_status, 'day')
      )
      AND (
        NOT (COALESCE(ef.category, '') || ' ' || COALESCE(ef.name, '')
             ~* '\m(meal|meals|lunch|breakfast|supper|canteen|food)\M')
        OR ss.takes_meals IS TRUE
      )
      AND (
        NOT (COALESCE(ef.category, '') || ' ' || COALESCE(ef.name, '')
             ~* '\m(registr\w*|admission|admit|enrol\w*|intake|joining|entry|uniform\w*)\M')
        OR ss.is_new_admission IS TRUE
      )
    GROUP BY ss.id
  ),
  scoped_payments AS (
    SELECT fp.student_id, fp.amount_paid, fp.payment_date
    FROM public.fee_payments fp
    INNER JOIN school_students ss ON ss.id = fp.student_id
    WHERE fp.deleted_at IS NULL
      AND (
        (SELECT name FROM tier) = 'all'
        OR fp.fee_id IS NULL
        OR fp.fee_id IN (SELECT id FROM fee_rows)
      )
  ),
  paid_per_student AS (
    SELECT
      sp.student_id,
      COALESCE(SUM(sp.amount_paid), 0)::NUMERIC AS paid
    FROM scoped_payments sp
    GROUP BY sp.student_id
  ),
  -- Credit adjustments reduce what is owed (bursary/discount/scholarship and
  -- manual_credit, which is also the stored form of write_off/amnesty). Must
  -- match CREDIT_ADJUSTMENTS in src/lib/operations.ts exactly.
  credits_per_student AS (
    SELECT
      fa.student_id,
      COALESCE(SUM(fa.amount), 0)::NUMERIC AS credits
    FROM public.fee_adjustments fa
    INNER JOIN school_students ss ON ss.id = fa.student_id
    WHERE fa.deleted_at IS NULL
      AND fa.adjustment_type IN ('discount', 'scholarship', 'manual_credit', 'write_off', 'bursary', 'amnesty')
    GROUP BY fa.student_id
  ),
  penalties_per_student AS (
    SELECT
      fa.student_id,
      COALESCE(SUM(fa.amount), 0)::NUMERIC AS penalties
    FROM public.fee_adjustments fa
    INNER JOIN school_students ss ON ss.id = fa.student_id
    WHERE fa.deleted_at IS NULL
      AND fa.adjustment_type = 'penalty'
    GROUP BY fa.student_id
  ),
  per_student AS (
    SELECT
      ep.id AS student_id,
      GREATEST(
        0,
        ep.struct_total
          + ss.opening_balance
          + COALESCE(pen.penalties, 0)
          - COALESCE(cr.credits, 0)
      ) AS expected,
      COALESCE(pp.paid, 0) AS paid
    FROM expected_per_student ep
    INNER JOIN school_students ss ON ss.id = ep.id
    LEFT JOIN paid_per_student pp ON pp.student_id = ep.id
    LEFT JOIN credits_per_student cr ON cr.student_id = ep.id
    LEFT JOIN penalties_per_student pen ON pen.student_id = ep.id
  ),
  debtors AS (
    SELECT
      ps.student_id,
      (ps.expected - ps.paid) AS balance,
      s.first_name,
      s.last_name,
      s.parent_name,
      s.parent_phone,
      c.name AS class_name
    FROM per_student ps
    INNER JOIN public.students s ON s.id = ps.student_id
    LEFT JOIN public.classes c ON c.id = s.class_id
    WHERE ps.expected > 0 AND ps.paid < ps.expected
  ),
  monthly AS (
    SELECT
      COALESCE(
        SUM(sp.amount_paid) FILTER (
          WHERE sp.payment_date >= DATE_TRUNC('month', CURRENT_DATE)::DATE
            AND sp.payment_date < (DATE_TRUNC('month', CURRENT_DATE) + INTERVAL '1 month')::DATE
        ),
        0
      )::NUMERIC AS this_month,
      COALESCE(
        SUM(sp.amount_paid) FILTER (
          WHERE sp.payment_date >= (DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '1 month')::DATE
            AND sp.payment_date < DATE_TRUNC('month', CURRENT_DATE)::DATE
        ),
        0
      )::NUMERIC AS last_month
    FROM scoped_payments sp
  )
  SELECT
    (SELECT COUNT(*) FROM school_students)::BIGINT,
    (SELECT COALESCE(SUM(expected), 0) FROM per_student),
    (SELECT COALESCE(SUM(paid), 0) FROM per_student),
    (SELECT COUNT(*) FROM per_student WHERE expected > 0 AND paid < expected)::BIGINT,
    (SELECT COUNT(*) FROM per_student WHERE GREATEST(0, expected - paid) >= 300000)::BIGINT,
    (SELECT this_month FROM monthly),
    (SELECT last_month FROM monthly),
    (SELECT COALESCE(SUM(balance), 0) FROM debtors),
    -- Head of the ranked list; overdue_count/overdue_balance cover the rest.
    -- The dashboard renders five rows, so 20 leaves room to widen the panel
    -- without another migration.
    COALESCE(
      (
        SELECT jsonb_agg(to_jsonb(d) ORDER BY d.balance DESC)
        FROM (
          SELECT student_id, first_name, last_name, parent_name, parent_phone, class_name, balance
          FROM debtors
          ORDER BY balance DESC
          LIMIT 20
        ) d
      ),
      '[]'::jsonb
    );
$$;

GRANT EXECUTE ON FUNCTION public.fee_summary(UUID, INTEGER, TEXT) TO authenticated;

-- One round trip for everything the dashboards show alongside the roster.
--
-- useDashboardExtraData used to fire eight parallel PostgREST requests on
-- every dashboard load (attendance today, grades this term, messages today,
-- payments since the term window, staff attendance, 14 days of attendance,
-- pending expenses, pending leave). On 3G that is eight TLS handshakes plus
-- eight queue round trips before the first widget paints, and two of them
-- (grades, 14-day attendance) silently cap at PostgREST's 1000-row maximum —
-- so a school past that limit computed dropout risk from a truncated sample.
--
-- This function does all eight in one SQL statement and returns aggregates
-- rather than rows: the browser never needs the raw attendance or grade rows,
-- only the numbers it was deriving from them. The row caps disappear with
-- them.
--
-- Date windows are passed in by the client as LOCAL dates (getLocalDateString)
-- and as a local-midnight timestamp for messages.created_at, because Uganda is
-- UTC+3 and a UTC-midnight boundary used to drop the first three hours of the
-- day. Every figure mirrors the client's current arithmetic exactly:
--   * class attendance prefers attendance.class_id, falling back to the
--     roster's class_id for legacy rows that predate it, and skips rows with
--     no class at all
--   * a class is "low attendance" when present/total < 0.7 and total > 0
--   * at-risk = two or more scores below 50 this term, top 5
--   * dropout risk = active students whose rows in the window are ALL absent
--     and number 14 or more
--   * fees split the same payment set into today / this week / this term
--   * overdue = a student whose payments in the term window are under 50% of
--     the fee_structure rows that apply to them (all non-deleted rows for the
--     school, class-scoped ones only for their own class) — the exact rule
--     useDashboardExtraData applies today, including that it sums every term's
--     fee rows together and only counts payments from the last 180 days
--   * fee_payments.deleted_at is deliberately NOT filtered here: the client
--     query it replaces does not filter it either (fee_summary does, and that
--     stays the source of truth for the headline money figures)
--
-- SECURITY INVOKER (the default): RLS still applies to every table, so a
-- caller can only ever aggregate their own school's rows — exactly what the
-- eight queries it replaces already did.

CREATE OR REPLACE FUNCTION public.dashboard_extra(
  p_school_id UUID,
  p_academic_year TEXT,
  p_term TEXT,
  p_today DATE,
  p_week_start DATE,
  p_term_start DATE,
  p_dropout_start DATE,
  p_today_ts TIMESTAMPTZ
)
RETURNS JSONB
LANGUAGE SQL
STABLE
SET search_path = public
AS $$
  WITH attendance_today AS (
    SELECT t.class_id, t.total, t.present
    FROM (
      SELECT
        COALESCE(a.class_id, s.class_id) AS class_id,
        COUNT(*)::INT AS total,
        COUNT(*) FILTER (WHERE a.status = 'present')::INT AS present
      FROM public.attendance a
      INNER JOIN public.students s ON s.id = a.student_id
      WHERE s.school_id = p_school_id
        AND a.date = p_today
      GROUP BY 1
    ) t
    WHERE t.class_id IS NOT NULL
  ),
  at_risk AS (
    SELECT
      g.student_id,
      COUNT(*) FILTER (WHERE g.score < 50) AS fails
    FROM public.grades g
    INNER JOIN public.students s ON s.id = g.student_id
    WHERE s.school_id = p_school_id
      AND g.academic_year = p_academic_year
      AND g.term = CASE
        WHEN p_term ~ '^[0-9]+$' THEN p_term::INT
        ELSE 1
      END
    GROUP BY g.student_id
    HAVING COUNT(*) FILTER (WHERE g.score < 50) >= 2
    ORDER BY fails DESC, g.student_id
    LIMIT 5
  ),
  fee_totals AS (
    SELECT
      COALESCE(SUM(fp.amount_paid) FILTER (WHERE fp.payment_date >= p_today), 0) AS today_total,
      COALESCE(SUM(fp.amount_paid) FILTER (WHERE fp.payment_date >= p_week_start), 0) AS week_total,
      COALESCE(SUM(fp.amount_paid), 0) AS term_total
    FROM public.fee_payments fp
    INNER JOIN public.students s ON s.id = fp.student_id
    WHERE s.school_id = p_school_id
      AND fp.payment_date >= p_term_start
  ),
  sms AS (
    SELECT
      COUNT(*)::INT AS sent,
      COUNT(*) FILTER (WHERE m.status = 'delivered')::INT AS delivered
    FROM public.messages m
    WHERE m.school_id = p_school_id
      AND m.created_at >= COALESCE(p_today_ts, p_today::TIMESTAMPTZ)
  ),
  student_expected AS (
    SELECT
      s.id,
      COALESCE(SUM(fs.amount), 0)::NUMERIC AS expected
    FROM public.students s
    LEFT JOIN public.fee_structure fs
      ON fs.school_id = p_school_id
     AND fs.deleted_at IS NULL
     AND (fs.class_id IS NULL OR fs.class_id = s.class_id)
    WHERE s.school_id = p_school_id
    GROUP BY s.id
  ),
  student_paid AS (
    SELECT
      fp.student_id,
      COALESCE(SUM(fp.amount_paid), 0)::NUMERIC AS paid
    FROM public.fee_payments fp
    INNER JOIN public.students s ON s.id = fp.student_id
    WHERE s.school_id = p_school_id
      AND fp.payment_date >= p_term_start
    GROUP BY fp.student_id
  ),
  overdue AS (
    SELECT COUNT(*)::INT AS n
    FROM student_expected se
    LEFT JOIN student_paid sp ON sp.student_id = se.id
    WHERE se.expected > 0
      AND COALESCE(sp.paid, 0) < se.expected * 0.5
  ),
  staff_on_duty AS (
    SELECT COUNT(*)::INT AS n
    FROM public.staff_attendance sa
    INNER JOIN public.users u ON u.id = sa.staff_id
    WHERE u.school_id = p_school_id
      AND sa.date = p_today
      AND sa.status IN ('present', 'late')
  ),
  dropout AS (
    SELECT COUNT(*)::INT AS n
    FROM (
      SELECT a.student_id
      FROM public.attendance a
      INNER JOIN public.students s ON s.id = a.student_id
      WHERE s.school_id = p_school_id
        AND s.status = 'active'
        AND a.date >= p_dropout_start
        AND a.date <= p_today
      GROUP BY a.student_id
      HAVING COUNT(*) FILTER (WHERE a.status = 'absent') >= 14
         AND COUNT(*) FILTER (WHERE a.status IS DISTINCT FROM 'absent') = 0
    ) d
  )
  SELECT jsonb_build_object(
    'class_attendance', COALESCE((
      SELECT jsonb_object_agg(
        a.class_id::TEXT,
        jsonb_build_object('present', a.present, 'total', a.total)
      )
      FROM attendance_today a
    ), '{}'::JSONB),
    'low_attendance_classes', (
      SELECT COUNT(*)
      FROM attendance_today a
      WHERE a.total > 0 AND a.present::FLOAT / a.total < 0.7
    ),
    'at_risk_students', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', s.id,
          'first_name', s.first_name,
          'last_name', s.last_name,
          'classes', CASE WHEN c.name IS NULL THEN NULL ELSE jsonb_build_object('name', c.name) END
        )
      )
      FROM at_risk r
      INNER JOIN public.students s ON s.id = r.student_id
      LEFT JOIN public.classes c ON c.id = s.class_id
    ), '[]'::JSONB),
    'sms_sent_today', (SELECT sms.sent FROM sms),
    'sms_delivered_today', (SELECT sms.delivered FROM sms),
    'fees_today', (SELECT fee_totals.today_total FROM fee_totals),
    'fees_week', (SELECT fee_totals.week_total FROM fee_totals),
    'fees_term', (SELECT fee_totals.term_total FROM fee_totals),
    'staff_on_duty', (SELECT staff_on_duty.n FROM staff_on_duty),
    'pending_expenses', (
      SELECT COUNT(*)
      FROM public.expenses e
      WHERE e.school_id = p_school_id AND e.status = 'pending'
    ),
    'pending_leave', (
      SELECT COUNT(*)
      FROM public.leave_requests lr
      WHERE lr.school_id = p_school_id AND lr.status = 'pending'
    ),
    'dropout_risk_count', (SELECT dropout.n FROM dropout),
    'overdue_count', (SELECT overdue.n FROM overdue)
  );
$$;

GRANT EXECUTE ON FUNCTION public.dashboard_extra(UUID, TEXT, TEXT, DATE, DATE, DATE, DATE, TIMESTAMPTZ) TO authenticated;

-- ============================================================================
-- TEACHER CLASS SCOPE (mirrors supabase/migrations/202611030001_teacher_class_scope.sql)
-- The policy definitions above are the school-wide originals; this section is
-- authoritative for the tables it covers. It runs last so a fresh install of
-- this file lands on exactly the state that migration leaves behind.
-- ============================================================================

-- Teacher accounts: scope class-level data to the classes the teacher actually
-- teaches.
--
-- Why: RLS gated every academic table on `school_id = my_school_id() AND
-- is_staff_role()`, and is_staff_role() is true for every role except
-- parent/student — so a teacher could read and write every student, mark,
-- register, homework assignment and report card in the school from the
-- browser. The only class-ownership columns in the schema
-- (classes.class_teacher_id, teacher_subjects) were referenced by no policy.
--
-- Blast radius: only roles 'teacher' and 'class_teacher' change. Every other
-- role keeps the predicate it has today, because in_teachers_scope() short-
-- circuits to TRUE for them. Parents/students keep the my_student_ids() branch.
--
-- Schema drift: these tables accumulated policies from a dozen files
-- ("Users can view grades" was USING (true), "School users access own school
-- grades" was an unrestricted FOR ALL, …) and permissive policies OR together,
-- so narrowing one policy changes nothing. Every policy name ever created on
-- the tables below is dropped first, then one canonical set is created.

-- ─── helpers ────────────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.my_user_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT id FROM public.users WHERE auth_id = auth.uid() LIMIT 1
$$;

-- Roles whose data access follows their class assignments instead of the
-- whole school.
CREATE OR REPLACE FUNCTION public.is_class_scoped_role()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE auth_id = auth.uid()
      AND role IN ('teacher', 'class_teacher')
  )
$$;

-- Classes the caller teaches: the class they lead plus every class linked to
-- them in teacher_subjects. SECURITY DEFINER so the lookup does not recurse
-- through the class policies this migration rewrites.
CREATE OR REPLACE FUNCTION public.my_assigned_class_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT id FROM public.classes WHERE class_teacher_id = my_user_id()
  UNION
  SELECT class_id FROM public.teacher_subjects
  WHERE teacher_id = my_user_id() AND class_id IS NOT NULL
$$;

-- The single predicate every class-level policy below uses.
--   * non-teachers (admin, dean, bursar, secretary, parent, student) -> TRUE,
--     i.e. exactly today's behaviour;
--   * teachers -> when the row carries a class_id it must be a class they
--     teach, and that column wins outright (WITH CHECK re-reads the row, so
--     falling back to the student's class would let a teacher move a student
--     into a class they do not teach). Only rows with no class_id are matched
--     through the student's current class.
CREATE OR REPLACE FUNCTION public.in_teachers_scope(
  p_class_id uuid,
  p_student_id uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT NOT is_class_scoped_role()
      OR (
        CASE
          WHEN p_class_id IS NOT NULL THEN
            p_class_id IN (SELECT my_assigned_class_ids())
          WHEN p_student_id IS NOT NULL THEN EXISTS (
            SELECT 1 FROM public.students s
            WHERE s.id = p_student_id
              AND s.class_id IN (SELECT my_assigned_class_ids())
          )
          ELSE false
        END
      )
$$;

REVOKE ALL ON FUNCTION public.my_user_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_class_scoped_role() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.my_assigned_class_ids() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.in_teachers_scope(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.my_user_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_class_scoped_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_assigned_class_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.in_teachers_scope(uuid, uuid) TO authenticated;

-- class_teacher_id was never indexed; every policy evaluation scans it.
CREATE INDEX IF NOT EXISTS idx_classes_class_teacher
  ON public.classes (class_teacher_id);

-- ─── drop every policy ever created on these tables ──────────────────────────────────────────────

-- attendance
DROP POLICY IF EXISTS "Demo attendance read anon" ON attendance;
DROP POLICY IF EXISTS "School data access" ON attendance;
DROP POLICY IF EXISTS "School users access own school attendance" ON attendance;
DROP POLICY IF EXISTS "School users attendance select" ON attendance;
DROP POLICY IF EXISTS "School users attendance write" ON attendance;
DROP POLICY IF EXISTS "attendance_insert" ON attendance;
DROP POLICY IF EXISTS "attendance_select" ON attendance;
DROP POLICY IF EXISTS "attendance_update" ON attendance;
DROP POLICY IF EXISTS "Allow all for authenticated" ON attendance;
DROP POLICY IF EXISTS "Allow all" ON attendance;

-- classes
DROP POLICY IF EXISTS "Admins can manage classes" ON classes;
DROP POLICY IF EXISTS "Demo classes read anon" ON classes;
DROP POLICY IF EXISTS "School data access" ON classes;
DROP POLICY IF EXISTS "School users access own school classes" ON classes;
DROP POLICY IF EXISTS "School users classes select" ON classes;
DROP POLICY IF EXISTS "School users classes write" ON classes;
DROP POLICY IF EXISTS "Users can view classes" ON classes;
DROP POLICY IF EXISTS "classes_delete" ON classes;
DROP POLICY IF EXISTS "classes_insert" ON classes;
DROP POLICY IF EXISTS "classes_select" ON classes;
DROP POLICY IF EXISTS "classes_update" ON classes;
DROP POLICY IF EXISTS "Allow all for authenticated" ON classes;
DROP POLICY IF EXISTS "Allow all" ON classes;

-- exam_scores
DROP POLICY IF EXISTS "School users exam_scores all" ON exam_scores;
DROP POLICY IF EXISTS "exam_scores_all" ON exam_scores;
DROP POLICY IF EXISTS "exam_scores_school" ON exam_scores;
DROP POLICY IF EXISTS "exam_scores_staff_write" ON exam_scores;
DROP POLICY IF EXISTS "Allow all for authenticated" ON exam_scores;
DROP POLICY IF EXISTS "Allow all" ON exam_scores;

-- exams
DROP POLICY IF EXISTS "School users exams all" ON exams;
DROP POLICY IF EXISTS "exams_all" ON exams;
DROP POLICY IF EXISTS "exams_school" ON exams;
DROP POLICY IF EXISTS "Allow all for authenticated" ON exams;
DROP POLICY IF EXISTS "Allow all" ON exams;

-- grades
DROP POLICY IF EXISTS "Demo grades read anon" ON grades;
DROP POLICY IF EXISTS "School data access" ON grades;
DROP POLICY IF EXISTS "School users access own school grades" ON grades;
DROP POLICY IF EXISTS "School users grades select" ON grades;
DROP POLICY IF EXISTS "School users grades write" ON grades;
DROP POLICY IF EXISTS "Teachers can manage grades" ON grades;
DROP POLICY IF EXISTS "Users can view grades" ON grades;
DROP POLICY IF EXISTS "grades_insert" ON grades;
DROP POLICY IF EXISTS "grades_school_all" ON grades;
DROP POLICY IF EXISTS "grades_select" ON grades;
DROP POLICY IF EXISTS "grades_update" ON grades;
DROP POLICY IF EXISTS "Allow all for authenticated" ON grades;
DROP POLICY IF EXISTS "Allow all" ON grades;

-- homework
DROP POLICY IF EXISTS "School staff homework write" ON homework;
DROP POLICY IF EXISTS "School users homework all" ON homework;
DROP POLICY IF EXISTS "School users homework select" ON homework;
DROP POLICY IF EXISTS "Allow all for authenticated" ON homework;
DROP POLICY IF EXISTS "Allow all" ON homework;

-- period_attendance
DROP POLICY IF EXISTS "School users period_attendance select" ON period_attendance;
DROP POLICY IF EXISTS "School users period_attendance write" ON period_attendance;
DROP POLICY IF EXISTS "Allow all for authenticated" ON period_attendance;
DROP POLICY IF EXISTS "Allow all" ON period_attendance;

-- report_cards
DROP POLICY IF EXISTS "Parents view own children report_cards" ON report_cards;
DROP POLICY IF EXISTS "School users report_cards all" ON report_cards;
DROP POLICY IF EXISTS "Allow all for authenticated" ON report_cards;
DROP POLICY IF EXISTS "Allow all" ON report_cards;

-- students
DROP POLICY IF EXISTS "Demo students read anon" ON students;
DROP POLICY IF EXISTS "School data access" ON students;
DROP POLICY IF EXISTS "School users access own school" ON students;
DROP POLICY IF EXISTS "School users students delete" ON students;
DROP POLICY IF EXISTS "School users students insert" ON students;
DROP POLICY IF EXISTS "School users students select" ON students;
DROP POLICY IF EXISTS "School users students update" ON students;
DROP POLICY IF EXISTS "students_delete" ON students;
DROP POLICY IF EXISTS "students_insert" ON students;
DROP POLICY IF EXISTS "students_select" ON students;
DROP POLICY IF EXISTS "students_update" ON students;
DROP POLICY IF EXISTS "Allow all for authenticated" ON students;
DROP POLICY IF EXISTS "Allow all" ON students;

-- subject_allocations
DROP POLICY IF EXISTS "School users subject_allocations all" ON subject_allocations;
DROP POLICY IF EXISTS "subject_allocations_school" ON subject_allocations;
DROP POLICY IF EXISTS "Allow all for authenticated" ON subject_allocations;
DROP POLICY IF EXISTS "Allow all" ON subject_allocations;

-- teacher_subjects
DROP POLICY IF EXISTS "School users teacher_subjects select" ON teacher_subjects;
DROP POLICY IF EXISTS "School users teacher_subjects write" ON teacher_subjects;
DROP POLICY IF EXISTS "teacher_subjects_school" ON teacher_subjects;
DROP POLICY IF EXISTS "Allow all for authenticated" ON teacher_subjects;
DROP POLICY IF EXISTS "Allow all" ON teacher_subjects;

-- ─── canonical policy set ───────────────────────────────────────────────────


-- STUDENTS --------------------------------------------------------------

CREATE POLICY "School users students select"
ON students
FOR SELECT
TO authenticated
USING (
  (school_id = my_school_id() AND is_staff_role() AND in_teachers_scope(class_id, id))
  OR id IN (SELECT my_student_ids())
)
;


CREATE POLICY "School users students insert"
ON students
FOR INSERT
TO authenticated
WITH CHECK (
  school_id = my_school_id() AND is_staff_role() AND in_teachers_scope(class_id, id)
)
;


CREATE POLICY "School users students update"
ON students
FOR UPDATE
TO authenticated
USING (
  school_id = my_school_id() AND is_staff_role() AND in_teachers_scope(class_id, id)
)
WITH CHECK (
  school_id = my_school_id() AND is_staff_role() AND in_teachers_scope(class_id, id)
)
;


-- Deleting a student is not a class-level task: a teacher's registry is
-- read-only, so DELETE stays with every other staff role.
CREATE POLICY "School users students delete"
ON students
FOR DELETE
TO authenticated
USING (
  school_id = my_school_id() AND is_staff_role() AND NOT is_class_scoped_role()
)
;



-- ATTENDANCE ------------------------------------------------------------

CREATE POLICY "School users attendance select"
ON attendance
FOR SELECT
TO authenticated
USING (
  (class_id IN (SELECT id FROM classes WHERE school_id = my_school_id()) AND is_staff_role() AND in_teachers_scope(class_id, student_id))
  OR student_id IN (SELECT my_student_ids())
)
;


CREATE POLICY "School users attendance write"
ON attendance
FOR ALL
TO authenticated
USING (
  class_id IN (SELECT id FROM classes WHERE school_id = my_school_id()) AND is_staff_role() AND in_teachers_scope(class_id, student_id)
)
WITH CHECK (
  class_id IN (SELECT id FROM classes WHERE school_id = my_school_id()) AND is_staff_role() AND in_teachers_scope(class_id, student_id)
)
;



-- GRADES ----------------------------------------------------------------

CREATE POLICY "School users grades select"
ON grades
FOR SELECT
TO authenticated
USING (
  (class_id IN (SELECT id FROM classes WHERE school_id = my_school_id()) AND is_staff_role() AND in_teachers_scope(class_id, student_id))
  OR student_id IN (SELECT my_student_ids())
)
;


CREATE POLICY "School users grades write"
ON grades
FOR ALL
TO authenticated
USING (
  class_id IN (SELECT id FROM classes WHERE school_id = my_school_id()) AND is_staff_role() AND in_teachers_scope(class_id, student_id)
)
WITH CHECK (
  class_id IN (SELECT id FROM classes WHERE school_id = my_school_id()) AND is_staff_role() AND in_teachers_scope(class_id, student_id)
)
;



-- CLASSES ---------------------------------------------------------------

-- A teacher lists only the classes they lead or teach; everyone else lists
-- the whole school as before.
CREATE POLICY "School users classes select"
ON classes
FOR SELECT
TO authenticated
USING (
  school_id = my_school_id()
  AND (NOT is_class_scoped_role() OR id IN (SELECT my_assigned_class_ids()))
)
;


-- Creating, renaming or reassigning a class is management work. Without this
-- a teacher could set class_teacher_id to themselves on any class in the school
-- (the column feeds my_assigned_class_ids()).
CREATE POLICY "School users classes write"
ON classes
FOR ALL
TO authenticated
USING (
  school_id = my_school_id() AND is_school_admin(my_school_id())
)
WITH CHECK (
  school_id = my_school_id() AND is_school_admin(my_school_id())
)
;



-- TEACHER_SUBJECTS ------------------------------------------------------

-- Read stays school-scoped (the subquery follows the caller's class
-- visibility). Assignment changes stay with management roles.
CREATE POLICY "School users teacher_subjects select"
ON teacher_subjects
FOR SELECT
TO authenticated
USING (
  class_id IN (SELECT id FROM classes WHERE school_id = my_school_id())
)
;


CREATE POLICY "School users teacher_subjects write"
ON teacher_subjects
FOR ALL
TO authenticated
USING (
  class_id IN (SELECT id FROM classes WHERE school_id = my_school_id()) AND NOT is_class_scoped_role()
)
WITH CHECK (
  class_id IN (SELECT id FROM classes WHERE school_id = my_school_id()) AND NOT is_class_scoped_role()
)
;



-- PERIOD ATTENDANCE -----------------------------------------------------

CREATE POLICY "School users period_attendance select"
ON period_attendance
FOR SELECT
TO authenticated
USING (
  (school_id = my_school_id() AND is_staff_role() AND in_teachers_scope(class_id, student_id))
  OR student_id IN (SELECT my_student_ids())
)
;


CREATE POLICY "School users period_attendance write"
ON period_attendance
FOR ALL
TO authenticated
USING (
  school_id = my_school_id() AND is_staff_role() AND in_teachers_scope(class_id, student_id)
)
WITH CHECK (
  school_id = my_school_id() AND is_staff_role() AND in_teachers_scope(class_id, student_id)
)
;



-- HOMEWORK --------------------------------------------------------------

CREATE POLICY "School users homework all"
ON homework
FOR ALL
TO authenticated
USING (
  (school_id = my_school_id() AND is_staff_role() AND in_teachers_scope(class_id))
  OR (school_id = my_school_id() AND class_id IS NULL)
  OR class_id IN (SELECT DISTINCT s.class_id FROM students s WHERE s.id IN (SELECT my_student_ids()) AND s.class_id IS NOT NULL)
)
WITH CHECK (
  school_id = my_school_id() AND is_staff_role() AND in_teachers_scope(class_id)
)
;



-- EXAMS -----------------------------------------------------------------

CREATE POLICY "School users exams all"
ON exams
FOR ALL
TO authenticated
USING (
  school_id = my_school_id() AND in_teachers_scope(class_id)
)
WITH CHECK (
  school_id = my_school_id() AND in_teachers_scope(class_id)
)
;

DROP POLICY IF EXISTS "Students view assigned practice papers" ON exams;
CREATE POLICY "Students view assigned practice papers"
ON exams FOR SELECT TO authenticated
USING (
  school_id = my_school_id()
  AND class_id IN (SELECT class_id FROM students WHERE id IN (SELECT my_student_ids()))
  AND EXISTS (SELECT 1 FROM users WHERE auth_id = auth.uid() AND role = 'student')
  AND paper_model #>> '{assignment,published}' = 'true'
);



-- EXAM SCORES -----------------------------------------------------------

CREATE POLICY "School users exam_scores all"
ON exam_scores
FOR ALL
TO authenticated
USING (
  student_id IN (SELECT id FROM students WHERE school_id = my_school_id()) AND in_teachers_scope(class_id, student_id)
)
WITH CHECK (
  student_id IN (SELECT id FROM students WHERE school_id = my_school_id()) AND in_teachers_scope(class_id, student_id)
)
;



-- REPORT CARDS ----------------------------------------------------------

CREATE POLICY "School users report_cards all"
ON report_cards
FOR ALL
TO authenticated
USING (
  school_id = my_school_id() AND is_staff_role() AND in_teachers_scope(class_id, student_id)
)
WITH CHECK (
  school_id = my_school_id() AND is_staff_role() AND in_teachers_scope(class_id, student_id)
)
;


-- Parents must keep read access to their own children's report cards.
CREATE POLICY "Parents view own children report_cards"
ON report_cards
FOR SELECT
TO authenticated
USING (
  student_id IN (
    SELECT ps.student_id
    FROM parent_students ps
    JOIN users u ON u.id = ps.parent_id
    WHERE u.auth_id = auth.uid()
  )
)
;



-- SUBJECT ALLOCATIONS ---------------------------------------------------

CREATE POLICY "School users subject_allocations all"
ON subject_allocations
FOR ALL
TO authenticated
USING (
  class_id IN (SELECT id FROM classes WHERE school_id = my_school_id()) AND in_teachers_scope(class_id)
)
WITH CHECK (
  class_id IN (SELECT id FROM classes WHERE school_id = my_school_id()) AND in_teachers_scope(class_id)
)
;



-- Demo mode reads the seeded demo school without a session. Restated here
-- because the drop block above removes it.
CREATE POLICY "Demo students read anon" ON students
  FOR SELECT TO anon USING (school_id = '00000000-0000-0000-0000-000000000001');
CREATE POLICY "Demo classes read anon" ON classes
  FOR SELECT TO anon USING (school_id = '00000000-0000-0000-0000-000000000001');
CREATE POLICY "Demo attendance read anon" ON attendance
  FOR SELECT TO anon
  USING (student_id IN (SELECT id FROM students WHERE school_id = '00000000-0000-0000-0000-000000000001'));
CREATE POLICY "Demo grades read anon" ON grades
  FOR SELECT TO anon
  USING (student_id IN (SELECT id FROM students WHERE school_id = '00000000-0000-0000-0000-000000000001'));

-- ============================================================
-- MIGRATION-CREATED TABLES (documented from live database shape)
-- These tables were created by migrations but never added here. Definitions
-- were generated from the live schema in production (column names, types,
-- nullability, defaults). Foreign keys and UNIQUE constraints live in the
-- migrations themselves; RLS policy state is managed by migrations — the
-- live database is the source of truth for policies.
-- ============================================================

CREATE TABLE IF NOT EXISTS exchange_rates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    from_currency TEXT NOT NULL,
    to_currency TEXT NOT NULL,
    rate NUMERIC NOT NULL,
    source TEXT DEFAULT 'manual'::text NOT NULL,
    valid_from TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    valid_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE TABLE IF NOT EXISTS fee_payment_claims (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL,
    student_id UUID NOT NULL,
    amount NUMERIC NOT NULL,
    claimed_method TEXT DEFAULT 'mobile_money'::text NOT NULL,
    reference TEXT,
    note TEXT,
    status TEXT DEFAULT 'pending'::text NOT NULL,
    submitted_by UUID,
    reviewed_by UUID,
    reviewed_at TIMESTAMPTZ,
    review_note TEXT,
    approved_payment_id UUID,
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE TABLE IF NOT EXISTS library_issues (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID,
    book_id UUID,
    student_id UUID,
    issued_date DATE DEFAULT CURRENT_DATE NOT NULL,
    due_date DATE,
    returned_date DATE,
    status TEXT DEFAULT 'issued'::text NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS marketer_leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    marketer_id UUID NOT NULL,
    school_id UUID,
    school_name TEXT NOT NULL,
    contact_name TEXT,
    contact_phone TEXT,
    contact_email TEXT,
    district TEXT,
    status TEXT DEFAULT 'new'::text NOT NULL,
    notes TEXT,
    next_follow_up TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS marketer_outreach (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    marketer_id UUID NOT NULL,
    lead_id UUID,
    school_id UUID,
    type TEXT NOT NULL,
    recipient_name TEXT,
    recipient_contact TEXT,
    subject TEXT,
    content TEXT,
    status TEXT DEFAULT 'sent'::text NOT NULL,
    sent_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS marketer_referral_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    marketer_id UUID NOT NULL,
    code TEXT NOT NULL,
    label TEXT,
    clicks INTEGER DEFAULT 0 NOT NULL,
    conversions INTEGER DEFAULT 0 NOT NULL,
    is_active BOOLEAN DEFAULT true NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS otps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    phone TEXT NOT NULL,
    code TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rate_limit_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ip_address TEXT,
    user_id UUID,
    endpoint TEXT NOT NULL,
    threshold INTEGER NOT NULL,
    actual_count INTEGER NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE TABLE IF NOT EXISTS webhook_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider TEXT NOT NULL,
    event_type TEXT NOT NULL,
    event_id TEXT,
    raw_body JSONB,
    status TEXT DEFAULT 'received'::text NOT NULL,
    error_message TEXT,
    processed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- Compatibility declarations for objects already present in deployed
-- databases and used by current application modules.
CREATE TABLE IF NOT EXISTS promo_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    description TEXT,
    percent_off INTEGER NOT NULL,
    applies_to_plan TEXT,
    max_redemptions INTEGER,
    times_redeemed INTEGER NOT NULL DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    valid_from TIMESTAMPTZ,
    valid_until TIMESTAMPTZ,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_behaviour_ratings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    class_id UUID REFERENCES classes(id) ON DELETE SET NULL,
    academic_year TEXT NOT NULL,
    term SMALLINT NOT NULL,
    skill TEXT NOT NULL,
    rating SMALLINT NOT NULL,
    recorded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT student_behaviour_ratings_unique UNIQUE (student_id, academic_year, term, skill)
);

CREATE TABLE IF NOT EXISTS user_roles (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    is_primary BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, role)
);

ALTER TABLE report_cards ADD COLUMN IF NOT EXISTS remark_status TEXT;
ALTER TABLE report_cards ADD COLUMN IF NOT EXISTS remark_submitted_at TIMESTAMPTZ;
ALTER TABLE report_cards ADD COLUMN IF NOT EXISTS remark_submitted_by UUID;
ALTER TABLE report_cards ADD COLUMN IF NOT EXISTS remark_approved_at TIMESTAMPTZ;
ALTER TABLE report_cards ADD COLUMN IF NOT EXISTS remark_approved_by UUID;
ALTER TABLE report_cards ADD COLUMN IF NOT EXISTS remark_published_at TIMESTAMPTZ;
ALTER TABLE report_cards ADD COLUMN IF NOT EXISTS remark_published_by UUID;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS scheduled_plan TEXT;
ALTER TABLE schools ADD COLUMN IF NOT EXISTS scheduled_plan_change_at TIMESTAMPTZ;
ALTER TABLE students ADD COLUMN IF NOT EXISTS takes_meals BOOLEAN;
ALTER TABLE students ADD COLUMN IF NOT EXISTS is_new_admission BOOLEAN;
ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS intent JSONB;
ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS line_items JSONB;
-- Parent mobile-money collections. Provider credentials are encrypted by the
-- application and these records are only read/written through service-role APIs.

CREATE TABLE IF NOT EXISTS public.school_payment_provider_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('mtn', 'airtel')),
  environment TEXT NOT NULL CHECK (environment IN ('sandbox', 'production')) DEFAULT 'sandbox',
  credentials_ciphertext TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT false,
  verified_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, provider)
);

ALTER TABLE public.school_payment_provider_configs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.school_payment_provider_configs FROM anon, authenticated;
GRANT ALL ON public.school_payment_provider_configs TO service_role;

CREATE TABLE IF NOT EXISTS public.parent_mobile_money_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  parent_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  purpose TEXT NOT NULL CHECK (purpose IN ('wallet_topup', 'fee_payment')),
  provider TEXT NOT NULL CHECK (provider IN ('mtn', 'airtel')),
  amount NUMERIC(12,2) NOT NULL CHECK (amount >= 500 AND amount <= 100000000),
  currency TEXT NOT NULL DEFAULT 'UGX' CHECK (currency = 'UGX'),
  phone_last4 TEXT NOT NULL CHECK (phone_last4 ~ '^[0-9]{4}$'),
  status TEXT NOT NULL DEFAULT 'initiating' CHECK (
    status IN ('initiating', 'pending', 'initiation_unknown', 'completed', 'failed')
  ),
  provider_reference TEXT NOT NULL,
  provider_transaction_id TEXT,
  provider_status TEXT,
  failure_code TEXT,
  wallet_transaction_id UUID,
  fee_payment_id UUID REFERENCES public.fee_payments(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  UNIQUE (provider, provider_reference)
);

CREATE INDEX IF NOT EXISTS idx_parent_mobile_money_parent_recent
  ON public.parent_mobile_money_payments(parent_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_parent_mobile_money_school_recent
  ON public.parent_mobile_money_payments(school_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_parent_mobile_money_provider_pending
  ON public.parent_mobile_money_payments(provider, status, updated_at)
  WHERE status IN ('initiating', 'pending', 'initiation_unknown');

CREATE UNIQUE INDEX IF NOT EXISTS idx_parent_mobile_money_one_active_per_child_purpose
  ON public.parent_mobile_money_payments(parent_id, student_id, purpose)
  WHERE status IN ('initiating', 'pending', 'initiation_unknown');

ALTER TABLE public.parent_mobile_money_payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.parent_mobile_money_payments FROM anon, authenticated;
GRANT ALL ON public.parent_mobile_money_payments TO service_role;

ALTER TABLE public.wallet_transactions
  ADD COLUMN IF NOT EXISTS parent_mobile_money_payment_id UUID
    REFERENCES public.parent_mobile_money_payments(id) ON DELETE RESTRICT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_transactions_parent_mobile_money_payment
  ON public.wallet_transactions(parent_mobile_money_payment_id)
  WHERE parent_mobile_money_payment_id IS NOT NULL;

-- This function is only executable by the server's service-role key, after the
-- provider status endpoint has confirmed the exact amount and UGX currency.
-- The intent row lock plus unique wallet transaction link make retries safe.
CREATE OR REPLACE FUNCTION public.settle_parent_mobile_money_payment(
  p_payment_id UUID,
  p_provider_transaction_id TEXT,
  p_verified_amount NUMERIC,
  p_verified_currency TEXT,
  p_provider_status TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_payment public.parent_mobile_money_payments%ROWTYPE;
  v_wallet_id UUID;
  v_wallet_balance NUMERIC(12,2);
  v_fee_payment_id UUID;
  v_fee_reference TEXT;
BEGIN
  SELECT * INTO v_payment
  FROM public.parent_mobile_money_payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'payment_not_found';
  END IF;

  IF v_payment.status = 'completed' THEN
    SELECT balance INTO v_wallet_balance
    FROM public.student_wallets
    WHERE student_id = v_payment.student_id;
    RETURN jsonb_build_object(
      'payment_id', v_payment.id,
      'status', 'completed',
      'already_processed', TRUE,
      'wallet_balance', v_wallet_balance,
      'fee_payment_id', v_payment.fee_payment_id
    );
  END IF;

  IF v_payment.status NOT IN ('initiating', 'pending', 'initiation_unknown') THEN
    RETURN jsonb_build_object('payment_id', v_payment.id, 'status', v_payment.status);
  END IF;

  IF ROUND(p_verified_amount, 2) <> v_payment.amount
     OR UPPER(COALESCE(p_verified_currency, '')) <> 'UGX'
     OR UPPER(COALESCE(p_provider_status, '')) NOT IN ('SUCCESSFUL', 'SUCCESS', 'COMPLETED', 'TS') THEN
    RAISE EXCEPTION 'provider_verification_mismatch';
  END IF;

  IF v_payment.purpose = 'wallet_topup' THEN
    INSERT INTO public.student_wallets AS existing_wallet (student_id, school_id, balance, last_topup_at, updated_at)
    VALUES (v_payment.student_id, v_payment.school_id, v_payment.amount, NOW(), NOW())
    ON CONFLICT (student_id) DO UPDATE
      SET balance = COALESCE(existing_wallet.balance, 0) + EXCLUDED.balance,
          last_topup_at = NOW(),
          updated_at = NOW()
    RETURNING id, balance INTO v_wallet_id, v_wallet_balance;

    INSERT INTO public.wallet_transactions (
      school_id, wallet_id, student_id, amount, transaction_type,
      description, reference_id, reference, recorded_by,
      parent_mobile_money_payment_id
    ) VALUES (
      v_payment.school_id, v_wallet_id, v_payment.student_id, v_payment.amount, 'topup',
      'Parent mobile-money wallet top-up', v_payment.id::TEXT,
      'SKM-' || UPPER(LEFT(REPLACE(v_payment.id::TEXT, '-', ''), 12)),
      v_payment.parent_id, v_payment.id
    );
  ELSE
    v_fee_reference := 'SKM-MOMO-' || UPPER(REPLACE(v_payment.id::TEXT, '-', ''));
    INSERT INTO public.fee_payments (
      school_id, student_id, amount_paid, payment_method,
      payment_reference, paid_by, notes, payment_date, recorded_by
    ) VALUES (
      v_payment.school_id, v_payment.student_id, v_payment.amount, 'mobile_money',
      v_fee_reference, 'Parent (SkoolMate mobile money)',
      'Provider-confirmed ' || UPPER(v_payment.provider) || ' payment. Intent ' || v_payment.id::TEXT,
      CURRENT_DATE, v_payment.parent_id
    ) RETURNING id INTO v_fee_payment_id;
  END IF;

  UPDATE public.parent_mobile_money_payments
  SET status = 'completed',
      provider_transaction_id = COALESCE(p_provider_transaction_id, provider_transaction_id),
      provider_status = UPPER(p_provider_status),
      failure_code = NULL,
      wallet_transaction_id = CASE WHEN v_payment.purpose = 'wallet_topup'
        THEN (SELECT id FROM public.wallet_transactions WHERE parent_mobile_money_payment_id = v_payment.id)
        ELSE NULL END,
      fee_payment_id = v_fee_payment_id,
      completed_at = NOW(),
      updated_at = NOW()
  WHERE id = v_payment.id;

  RETURN jsonb_build_object(
    'payment_id', v_payment.id,
    'status', 'completed',
    'wallet_balance', v_wallet_balance,
    'fee_payment_id', v_fee_payment_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.fail_parent_mobile_money_payment(
  p_payment_id UUID,
  p_provider_status TEXT,
  p_failure_code TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_payment public.parent_mobile_money_payments%ROWTYPE;
BEGIN
  SELECT * INTO v_payment
  FROM public.parent_mobile_money_payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'payment_not_found';
  END IF;

  IF v_payment.status = 'completed' THEN
    RETURN jsonb_build_object('payment_id', v_payment.id, 'status', 'completed');
  END IF;

  UPDATE public.parent_mobile_money_payments
  SET status = 'failed',
      provider_status = LEFT(UPPER(COALESCE(p_provider_status, 'FAILED')), 40),
      failure_code = LEFT(COALESCE(p_failure_code, 'provider_failed'), 80),
      updated_at = NOW()
  WHERE id = v_payment.id
    AND status IN ('initiating', 'pending', 'initiation_unknown');

  RETURN jsonb_build_object('payment_id', v_payment.id, 'status', 'failed');
END;
$$;

REVOKE ALL ON FUNCTION public.settle_parent_mobile_money_payment(UUID, TEXT, NUMERIC, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fail_parent_mobile_money_payment(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_parent_mobile_money_payment(UUID, TEXT, NUMERIC, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.fail_parent_mobile_money_payment(UUID, TEXT, TEXT) TO service_role;

COMMENT ON TABLE public.school_payment_provider_configs IS
  'School-scoped mobile-money collection credentials encrypted by the application; never returned to browsers.';
COMMENT ON TABLE public.parent_mobile_money_payments IS
  'Parent mobile-money payment intents. Pending intents do not credit a wallet or reduce a fee balance.';

-- From migration 20261231000004_close_app_database_gaps.
-- Payment webhooks claim an event by marking it 'processing'.
alter table public.webhook_events drop constraint if exists webhook_events_status_check;
alter table public.webhook_events
  add constraint webhook_events_status_check
  check (status in ('received', 'processing', 'processed', 'failed'));

-- student_enrollments could be written but never read back.
drop policy if exists student_enrollments_select on public.student_enrollments;
create policy student_enrollments_select on public.student_enrollments
  for select to authenticated
  using (
    (
      public.is_staff_role()
      and student_id in (select id from public.students where school_id = public.my_school_id())
    )
    or student_id in (select public.my_student_ids())
    or public.is_super_admin()
  );

-- Pictures on notices. Public like the other picture buckets, because parents
-- and pupils open them by address. Staff add them under their school's folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('notices', 'notices', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

drop policy if exists "School staff add notice pictures" on storage.objects;
create policy "School staff add notice pictures" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'notices'
    and (
      (public.is_staff_role() and (storage.foldername(name))[1] = public.my_school_id()::text)
      or public.is_super_admin()
    )
  );

drop policy if exists "School staff remove notice pictures" on storage.objects;
create policy "School staff remove notice pictures" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'notices'
    and (
      (public.is_staff_role() and (storage.foldername(name))[1] = public.my_school_id()::text)
      or public.is_super_admin()
    )
  );
-- Parent and pupil logins could add, change and delete school records (fees,
-- payments, marks, salaries...) because many policies only checked the school.
-- A restrictive policy is ANDed with the existing ones, so staff are unaffected
-- and reading does not change. Parents and pupils keep writing what the app
-- needs: messages, canteen orders, paper answers, feedback and reports.

create or replace function public.is_family_only()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (
    select 1 from public.users u
    where u.auth_id = auth.uid()
      and u.role in ('parent', 'student')
      and not exists (
        select 1 from public.user_roles ur
        where ur.user_id = u.id and ur.role::text not in ('parent', 'student')
      )
  );
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'assessment_sittings', 'asset_assignments', 'assets', 'auto_planner_config',
    'automated_message_logs', 'behavior_logs', 'budget_items', 'bursaries',
    'canteen_items', 'clearance_records', 'co_curricular_activities',
    'dropout_interventions', 'exam_scores', 'exams', 'expense_approvals',
    'fee_adjustments', 'fee_payments', 'fee_structure', 'health_visits',
    'homework_submissions', 'inventory_alerts', 'leave_approvals',
    'leave_requests', 'lesson_plan_generations', 'lesson_plans', 'library_books',
    'library_checkouts', 'library_issues', 'meal_scan_logs', 'other_income',
    'payment_history', 'payment_plan_installments', 'payment_plans', 'payments',
    'payroll_deductions', 'payroll_history', 'payroll_records',
    'payroll_summaries', 'promotion_history', 'receipts', 'report_templates',
    'requirement_items', 'salary_payments', 'scan_event_logs', 'scheme_of_work',
    'sms_automations', 'sms_logs', 'sms_quota', 'sms_templates', 'sms_triggers',
    'sms_usage', 'staff', 'staff_attendance', 'staff_reviews', 'student_conduct',
    'student_enrollments', 'student_fees', 'student_promotions',
    'student_requirements', 'student_transfers', 'subject_allocations',
    'syllabus', 'syllabus_timeline', 'teacher_substitutions',
    'teacher_timetable', 'timetable_constraints', 'timetable_slots',
    'transport_routes', 'transport_students', 'uneb_candidates',
    'uneb_remittances'
  ]
  loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    execute format('drop policy if exists family_no_insert on public.%I', t);
    execute format('drop policy if exists family_no_update on public.%I', t);
    execute format('drop policy if exists family_no_delete on public.%I', t);
    execute format(
      'create policy family_no_insert on public.%I as restrictive for insert to authenticated with check (not public.is_family_only())', t);
    execute format(
      'create policy family_no_update on public.%I as restrictive for update to authenticated using (not public.is_family_only())', t);
    execute format(
      'create policy family_no_delete on public.%I as restrictive for delete to authenticated using (not public.is_family_only())', t);
  end loop;
end $$;
-- Any login in a school, parents and pupils included, could read payroll,
-- salaries, staff records and the school's money. A restrictive policy is ANDed
-- with the existing ones, so staff are unaffected. The parent and pupil screens
-- read none of these tables.

do $$
declare
  t text;
begin
  foreach t in array array[
    'asset_assignments', 'assets', 'audit_log', 'automated_message_logs',
    'budget_items', 'budgets', 'bursaries', 'expense_approvals', 'expenses',
    'inventory_alerts', 'inventory_transactions', 'leave_approvals',
    'leave_requests', 'meal_scan_logs', 'momo_disbursements', 'other_income',
    'payment_history', 'payment_plan_installments', 'payment_plans', 'payments',
    'payroll_deductions', 'payroll_history', 'payroll_records',
    'payroll_summaries', 'refund_requests', 'salary_payments',
    'scan_event_logs', 'sms_automations', 'sms_logs', 'sms_quota',
    'sms_templates', 'sms_triggers', 'sms_usage', 'staff', 'staff_attendance',
    'staff_reviews', 'staff_salaries', 'subscription_history',
    'subscription_payments'
  ]
  loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    execute format('drop policy if exists family_no_select on public.%I', t);
    execute format(
      'create policy family_no_select on public.%I as restrictive for select to authenticated using (not public.is_family_only())', t);
  end loop;
end $$;
-- A parent or pupil login could read other children's health, discipline, exam
-- and fee balance records, because many policies only checked the school. On
-- every table that names a pupil, family logins now see their own children
-- only. A restrictive policy is ANDed with the existing ones, so staff are
-- unaffected.

do $$
declare
  t text;
  unaddressed text;
begin
  for t in
    select c.table_name from information_schema.columns c
    join information_schema.tables x using (table_schema, table_name)
    where c.table_schema = 'public' and x.table_type = 'BASE TABLE' and c.column_name = 'student_id'
  loop
    -- Messages and notices to a parent need not be about one child.
    unaddressed := case when t in ('parent_messages', 'parent_notifications') then 'student_id is null or ' else '' end;
    execute format('drop policy if exists family_own_children on public.%I', t);
    execute format(
      'create policy family_own_children on public.%I as restrictive for select to authenticated using (not public.is_family_only() or %s student_id in (select public.my_student_ids()))',
      t, unaddressed);
  end loop;
end $$;

-- The school's outgoing message log carries other families' phone numbers.
-- The parent screens use parent_messages, not this table.
drop policy if exists family_no_select on public.messages;
create policy family_no_select on public.messages
  as restrictive for select to authenticated using (not public.is_family_only());

-- Every signed-in login, in any school, could list all active promo codes and
-- use one at checkout. Codes are checked on the server with the service role,
-- which ignores these rules, so no login needs to read the table.
alter table public.promo_codes enable row level security;
drop policy if exists "Active promo codes readable" on public.promo_codes;
