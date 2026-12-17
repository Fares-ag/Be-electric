-- PPM inspections: service contracts, sites, versioned checklist templates,
-- visits, per-check results and readings, evidence, test instruments and
-- client sign-off. Extends pm_schedules / pm_task_occurrences (Option A).
--
-- Re-runnable: every object is created with IF NOT EXISTS / OR REPLACE and
-- every policy is dropped before it is created.

-- ─────────────────────────────────────────────────────────────────────────────
-- Helpers
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.pm_try_uuid(p text)
RETURNS uuid
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  RETURN p::uuid;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Sites and asset location
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "companyId" text NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  address text,
  latitude double precision,
  longitude double precision,
  metadata jsonb,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sites_company_name_unique UNIQUE ("companyId", name)
);

ALTER TABLE public.assets
  ADD COLUMN IF NOT EXISTS "siteId" uuid REFERENCES public.sites(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cluster text,
  ADD COLUMN IF NOT EXISTS "level" text,
  ADD COLUMN IF NOT EXISTS zone text,
  ADD COLUMN IF NOT EXISTS "clientAssetTag" text,
  ADD COLUMN IF NOT EXISTS "partNumber" text;

CREATE INDEX IF NOT EXISTS assets_site_idx ON public.assets ("siteId");

-- ─────────────────────────────────────────────────────────────────────────────
-- Service contracts (AMC). clientCompanyId is who we contract with (e.g. an FM
-- contractor); endClientCompanyId owns the chargers. When they differ, the FM
-- contractor reviews a visit before the end client accepts it.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.service_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL,
  title text NOT NULL,
  "clientCompanyId" text REFERENCES public.companies(id) ON DELETE SET NULL,
  "endClientCompanyId" text NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  "siteId" uuid REFERENCES public.sites(id) ON DELETE SET NULL,
  "startDate" date,
  "endDate" date,
  "visitFrequency" text NOT NULL DEFAULT 'quarterly',
  "visitsPerYear" integer NOT NULL DEFAULT 4,
  status text NOT NULL DEFAULT 'active',
  "scopeNotes" text,
  metadata jsonb,
  "createdById" text REFERENCES public.users(id) ON DELETE SET NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT service_contracts_reference_unique UNIQUE (reference),
  CONSTRAINT service_contracts_status_check
    CHECK (status IN ('draft', 'active', 'expired', 'terminated')),
  CONSTRAINT service_contracts_frequency_check
    CHECK ("visitFrequency" IN ('monthly', 'quarterly', 'semiAnnually', 'annually')),
  CONSTRAINT service_contracts_visits_check CHECK ("visitsPerYear" BETWEEN 1 AND 52),
  CONSTRAINT service_contracts_dates_check
    CHECK ("endDate" IS NULL OR "startDate" IS NULL OR "endDate" >= "startDate")
);

CREATE INDEX IF NOT EXISTS service_contracts_end_client_idx ON public.service_contracts ("endClientCompanyId");
CREATE INDEX IF NOT EXISTS service_contracts_client_idx ON public.service_contracts ("clientCompanyId");

-- ─────────────────────────────────────────────────────────────────────────────
-- Checklist templates. A template version is frozen once an occurrence uses
-- it: wording changes go into a new version (pm_clone_checklist_template).
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.pm_checklist_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  name text NOT NULL,
  manufacturer text,
  model text,
  "partNumber" text,
  "appliesToAssetTypes" text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'active',
  introduction text,
  "requireNameplatePhoto" boolean NOT NULL DEFAULT true,
  "createdById" text REFERENCES public.users(id) ON DELETE SET NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pm_checklist_templates_code_version_unique UNIQUE (code, version),
  CONSTRAINT pm_checklist_templates_status_check CHECK (status IN ('draft', 'active', 'retired')),
  CONSTRAINT pm_checklist_templates_version_check CHECK (version >= 1)
);

CREATE TABLE IF NOT EXISTS public.pm_checklist_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "templateId" uuid NOT NULL REFERENCES public.pm_checklist_templates(id) ON DELETE CASCADE,
  position integer NOT NULL,
  kind text NOT NULL DEFAULT 'check',
  "sectionNo" integer NOT NULL,
  "itemCode" text NOT NULL,
  prompt text NOT NULL,
  "allowedResults" text[] NOT NULL DEFAULT ARRAY['pass', 'fail', 'na'],
  unit text,
  "minValue" numeric,
  "maxValue" numeric,
  "isRequired" boolean NOT NULL DEFAULT true,
  "isSafetyCritical" boolean NOT NULL DEFAULT false,
  "photoRequired" boolean NOT NULL DEFAULT false,
  "photoOnFail" boolean NOT NULL DEFAULT true,
  "noteLabel" text,
  "noteRequired" boolean NOT NULL DEFAULT false,
  "tracksParts" boolean NOT NULL DEFAULT false,
  guidance text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pm_checklist_items_position_unique UNIQUE ("templateId", position),
  CONSTRAINT pm_checklist_items_code_unique UNIQUE ("templateId", "itemCode"),
  CONSTRAINT pm_checklist_items_kind_check CHECK (kind IN ('check', 'reading')),
  CONSTRAINT pm_checklist_items_results_check
    CHECK (cardinality("allowedResults") >= 1 AND "allowedResults" <@ ARRAY['pass', 'fail', 'na']),
  CONSTRAINT pm_checklist_items_limits_check
    CHECK ("minValue" IS NULL OR "maxValue" IS NULL OR "maxValue" >= "minValue"),
  CONSTRAINT pm_checklist_items_reading_unit_check CHECK (kind <> 'reading' OR unit IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS pm_checklist_items_template_idx
  ON public.pm_checklist_items ("templateId", "sectionNo", position);

-- ─────────────────────────────────────────────────────────────────────────────
-- Visits: one round of a contract (e.g. "Visit 1, 22–29 Nov 2026").
-- planned → in_progress → submitted → fm_reviewed → client_accepted
-- submitted / fm_reviewed → returned → submitted …
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.pm_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "contractId" uuid NOT NULL REFERENCES public.service_contracts(id) ON DELETE RESTRICT,
  "scheduleId" uuid REFERENCES public.pm_schedules(id) ON DELETE SET NULL,
  "visitNumber" integer NOT NULL,
  title text NOT NULL,
  "plannedStart" date NOT NULL,
  "plannedEnd" date NOT NULL,
  status text NOT NULL DEFAULT 'planned',
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  "submittedAt" timestamptz,
  "submittedById" text REFERENCES public.users(id) ON DELETE SET NULL,
  "fmReviewedAt" timestamptz,
  "clientAcceptedAt" timestamptz,
  "returnedAt" timestamptz,
  "returnReason" text,
  "createdById" text REFERENCES public.users(id) ON DELETE SET NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pm_visits_number_unique UNIQUE ("contractId", "visitNumber"),
  CONSTRAINT pm_visits_status_check CHECK (
    status IN ('planned', 'in_progress', 'submitted', 'fm_reviewed', 'client_accepted', 'returned', 'cancelled')
  ),
  CONSTRAINT pm_visits_dates_check CHECK ("plannedEnd" >= "plannedStart")
);

CREATE INDEX IF NOT EXISTS pm_visits_contract_idx ON public.pm_visits ("contractId");
CREATE INDEX IF NOT EXISTS pm_visits_status_idx ON public.pm_visits (status);

-- ─────────────────────────────────────────────────────────────────────────────
-- Occurrence additions
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.pm_task_occurrences
  ADD COLUMN IF NOT EXISTS "visitId" uuid REFERENCES public.pm_visits(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "checklistTemplateId" uuid REFERENCES public.pm_checklist_templates(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS "startedAt" timestamptz,
  ADD COLUMN IF NOT EXISTS "technicianSignature" text,
  ADD COLUMN IF NOT EXISTS "technicianSignedName" text,
  ADD COLUMN IF NOT EXISTS outcome text,
  ADD COLUMN IF NOT EXISTS "inspectionSource" text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'pm_task_occurrences_outcome_check'
  ) THEN
    ALTER TABLE public.pm_task_occurrences
      ADD CONSTRAINT pm_task_occurrences_outcome_check CHECK (outcome IS NULL OR outcome IN ('pass', 'fail'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'pm_task_occurrences_source_check'
  ) THEN
    ALTER TABLE public.pm_task_occurrences
      ADD CONSTRAINT pm_task_occurrences_source_check
      CHECK ("inspectionSource" IS NULL OR "inspectionSource" IN ('app', 'admin', 'import'));
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS pm_task_occurrences_visit_idx ON public.pm_task_occurrences ("visitId");

-- ─────────────────────────────────────────────────────────────────────────────
-- Test instruments (calibration register)
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.test_instruments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  kind text NOT NULL DEFAULT 'other',
  manufacturer text,
  model text,
  "serialNumber" text NOT NULL,
  "rangeText" text,
  "certificateNumber" text,
  "calibrationLab" text,
  "calibratedOn" date,
  "calibrationDue" date,
  "certificatePath" text,
  "isActive" boolean NOT NULL DEFAULT true,
  notes text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT test_instruments_serial_unique UNIQUE ("serialNumber"),
  CONSTRAINT test_instruments_kind_check
    CHECK (kind IN ('multimeter', 'insulation_tester', 'torque_wrench', 'earth_tester', 'rcd_tester', 'ev_tester', 'other')),
  CONSTRAINT test_instruments_dates_check
    CHECK ("calibrationDue" IS NULL OR "calibratedOn" IS NULL OR "calibrationDue" >= "calibratedOn")
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Results, evidence, instruments used, sign-offs
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.pm_check_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "occurrenceId" uuid NOT NULL REFERENCES public.pm_task_occurrences(id) ON DELETE CASCADE,
  "itemId" uuid NOT NULL REFERENCES public.pm_checklist_items(id) ON DELETE RESTRICT,
  result text,
  "numericValue" numeric,
  "textValue" text,
  comment text,
  "minValue" numeric,
  "maxValue" numeric,
  "partInventoryItemId" text REFERENCES public.inventory_items(id) ON DELETE SET NULL,
  "partQuantity" numeric,
  "stockDeductedAt" timestamptz,
  "workOrderId" text REFERENCES public.work_orders(id) ON DELETE SET NULL,
  "recordedById" text REFERENCES public.users(id) ON DELETE SET NULL,
  "recordedAt" timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL DEFAULT 'app',
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pm_check_results_unique UNIQUE ("occurrenceId", "itemId"),
  CONSTRAINT pm_check_results_result_check CHECK (result IS NULL OR result IN ('pass', 'fail', 'na')),
  CONSTRAINT pm_check_results_source_check CHECK (source IN ('app', 'admin', 'import')),
  CONSTRAINT pm_check_results_quantity_check CHECK ("partQuantity" IS NULL OR "partQuantity" >= 0)
);

CREATE INDEX IF NOT EXISTS pm_check_results_item_idx ON public.pm_check_results ("itemId");

CREATE TABLE IF NOT EXISTS public.pm_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "visitId" uuid NOT NULL REFERENCES public.pm_visits(id) ON DELETE CASCADE,
  "occurrenceId" uuid REFERENCES public.pm_task_occurrences(id) ON DELETE CASCADE,
  "itemId" uuid REFERENCES public.pm_checklist_items(id) ON DELETE SET NULL,
  kind text NOT NULL DEFAULT 'general',
  "storagePath" text NOT NULL,
  "fileName" text,
  "mimeType" text,
  caption text,
  "takenAt" timestamptz,
  "takenById" text REFERENCES public.users(id) ON DELETE SET NULL,
  latitude double precision,
  longitude double precision,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pm_evidence_kind_check
    CHECK (kind IN ('nameplate', 'before', 'after', 'defect', 'torque_mark', 'general', 'document')),
  CONSTRAINT pm_evidence_path_unique UNIQUE ("storagePath")
);

CREATE INDEX IF NOT EXISTS pm_evidence_visit_idx ON public.pm_evidence ("visitId");
CREATE INDEX IF NOT EXISTS pm_evidence_occurrence_idx ON public.pm_evidence ("occurrenceId");

CREATE TABLE IF NOT EXISTS public.pm_occurrence_instruments (
  "occurrenceId" uuid NOT NULL REFERENCES public.pm_task_occurrences(id) ON DELETE CASCADE,
  "instrumentId" uuid NOT NULL REFERENCES public.test_instruments(id) ON DELETE RESTRICT,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("occurrenceId", "instrumentId")
);

CREATE TABLE IF NOT EXISTS public.pm_signoffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "visitId" uuid NOT NULL REFERENCES public.pm_visits(id) ON DELETE CASCADE,
  role text NOT NULL,
  decision text NOT NULL,
  "signerUserId" text REFERENCES public.users(id) ON DELETE SET NULL,
  "signerName" text NOT NULL,
  "signerTitle" text,
  "companyId" text REFERENCES public.companies(id) ON DELETE SET NULL,
  signature text,
  comment text,
  "signedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pm_signoffs_role_check CHECK (role IN ('provider', 'fm_contractor', 'client')),
  CONSTRAINT pm_signoffs_decision_check CHECK (decision IN ('approved', 'returned')),
  CONSTRAINT pm_signoffs_signature_check CHECK (decision <> 'approved' OR signature IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS pm_signoffs_visit_idx ON public.pm_signoffs ("visitId", "signedAt");

-- ─────────────────────────────────────────────────────────────────────────────
-- updatedAt triggers
-- ─────────────────────────────────────────────────────────────────────────────

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['sites', 'service_contracts', 'pm_checklist_templates', 'pm_visits',
                           'test_instruments', 'pm_check_results']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', 'update_' || t || '_updated_at', t);
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column()',
      'update_' || t || '_updated_at', t
    );
  END LOOP;
END;
$$;

-- Freeze the wording of a template version once an occurrence uses it.
CREATE OR REPLACE FUNCTION public.pm_checklist_items_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_template uuid := COALESCE(NEW."templateId", OLD."templateId");
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.pm_task_occurrences o WHERE o."checklistTemplateId" = v_template
  ) THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  -- Re-running the seed must not fail: skip an insert of an item that is already there.
  IF TG_OP = 'INSERT' AND EXISTS (
    SELECT 1 FROM public.pm_checklist_items i
    WHERE i."templateId" = NEW."templateId" AND i."itemCode" = NEW."itemCode"
  ) THEN
    RETURN NULL;
  END IF;

  IF TG_OP IN ('INSERT', 'DELETE') THEN
    RAISE EXCEPTION 'This checklist version is in use. Create a new version to add or remove items.';
  END IF;

  IF NEW.prompt IS DISTINCT FROM OLD.prompt
     OR NEW.kind IS DISTINCT FROM OLD.kind
     OR NEW."itemCode" IS DISTINCT FROM OLD."itemCode"
     OR NEW."sectionNo" IS DISTINCT FROM OLD."sectionNo"
     OR NEW.position IS DISTINCT FROM OLD.position
     OR NEW."allowedResults" IS DISTINCT FROM OLD."allowedResults"
     OR NEW.unit IS DISTINCT FROM OLD.unit
     OR NEW."templateId" IS DISTINCT FROM OLD."templateId" THEN
    RAISE EXCEPTION 'This checklist version is in use. Only limits, guidance and photo rules can change; create a new version to change wording.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS pm_checklist_items_guard ON public.pm_checklist_items;
CREATE TRIGGER pm_checklist_items_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.pm_checklist_items
  FOR EACH ROW EXECUTE FUNCTION public.pm_checklist_items_guard();

-- ─────────────────────────────────────────────────────────────────────────────
-- Access helpers
-- ─────────────────────────────────────────────────────────────────────────────

-- Admins and managers see every visit. Technicians see visits they have work
-- in. Client users (requestors) see a visit once it is submitted, when their
-- company is a party to the contract.
CREATE OR REPLACE FUNCTION public.pm_can_view_visit(p_visit_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text;
  v_company text;
BEGIN
  IF p_visit_id IS NULL OR auth.uid() IS NULL THEN
    RETURN false;
  END IF;
  v_role := public.get_my_role();
  IF v_role IN ('admin', 'manager') THEN
    RETURN true;
  END IF;
  IF v_role = 'technician' THEN
    RETURN EXISTS (
      SELECT 1 FROM public.pm_task_occurrences o
      WHERE o."visitId" = p_visit_id AND auth.uid()::text = ANY (o."assignedTechnicianIds")
    );
  END IF;
  IF v_role = 'requestor' THEN
    v_company := public.get_current_user_company_id();
    IF v_company IS NULL OR btrim(v_company) = '' THEN
      RETURN false;
    END IF;
    RETURN EXISTS (
      SELECT 1
      FROM public.pm_visits v
      JOIN public.service_contracts c ON c.id = v."contractId"
      WHERE v.id = p_visit_id
        AND v.status IN ('submitted', 'fm_reviewed', 'client_accepted', 'returned')
        AND v_company IN (c."clientCompanyId", c."endClientCompanyId")
    );
  END IF;
  RETURN false;
END;
$$;

-- Technicians may add evidence while the visit is still open.
CREATE OR REPLACE FUNCTION public.pm_can_capture_visit(p_visit_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_visit_id IS NULL OR auth.uid() IS NULL THEN
    RETURN false;
  END IF;
  IF public.get_my_role() IN ('admin', 'manager') THEN
    RETURN true;
  END IF;
  IF public.get_my_role() <> 'technician' THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1
    FROM public.pm_task_occurrences o
    JOIN public.pm_visits v ON v.id = o."visitId"
    WHERE o."visitId" = p_visit_id
      AND auth.uid()::text = ANY (o."assignedTechnicianIds")
      AND v.status IN ('planned', 'in_progress', 'returned')
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.pm_can_capture_occurrence(p_occurrence_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_occurrence_id IS NULL OR auth.uid() IS NULL THEN
    RETURN false;
  END IF;
  IF public.get_my_role() IN ('admin', 'manager') THEN
    RETURN true;
  END IF;
  IF public.get_my_role() <> 'technician' THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1
    FROM public.pm_task_occurrences o
    LEFT JOIN public.pm_visits v ON v.id = o."visitId"
    WHERE o.id = p_occurrence_id
      AND auth.uid()::text = ANY (o."assignedTechnicianIds")
      AND o.status <> 'cancelled'
      AND (v.id IS NULL OR v.status IN ('planned', 'in_progress', 'returned'))
  );
END;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Row level security
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pm_checklist_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pm_checklist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pm_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_instruments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pm_check_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pm_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pm_occurrence_instruments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pm_signoffs ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.sites,
  public.service_contracts,
  public.pm_checklist_templates,
  public.pm_checklist_items,
  public.pm_visits,
  public.test_instruments,
  public.pm_check_results,
  public.pm_evidence,
  public.pm_occurrence_instruments,
  public.pm_signoffs
TO authenticated;

-- sites
DROP POLICY IF EXISTS "Admins manage sites" ON public.sites;
CREATE POLICY "Admins manage sites" ON public.sites FOR ALL TO authenticated
  USING (public.get_my_role() IN ('admin', 'manager'))
  WITH CHECK (public.get_my_role() IN ('admin', 'manager'));

DROP POLICY IF EXISTS "Staff read sites" ON public.sites;
CREATE POLICY "Staff read sites" ON public.sites FOR SELECT TO authenticated
  USING (public.get_my_role() = 'technician');

DROP POLICY IF EXISTS "Requestors read company sites" ON public.sites;
CREATE POLICY "Requestors read company sites" ON public.sites FOR SELECT TO authenticated
  USING (
    public.get_my_role() = 'requestor'
    AND "companyId" = public.get_current_user_company_id()
  );

-- service_contracts
DROP POLICY IF EXISTS "Admins manage service_contracts" ON public.service_contracts;
CREATE POLICY "Admins manage service_contracts" ON public.service_contracts FOR ALL TO authenticated
  USING (public.get_my_role() IN ('admin', 'manager'))
  WITH CHECK (public.get_my_role() IN ('admin', 'manager'));

DROP POLICY IF EXISTS "Technicians read service_contracts" ON public.service_contracts;
CREATE POLICY "Technicians read service_contracts" ON public.service_contracts FOR SELECT TO authenticated
  USING (public.get_my_role() = 'technician');

DROP POLICY IF EXISTS "Contract parties read service_contracts" ON public.service_contracts;
CREATE POLICY "Contract parties read service_contracts" ON public.service_contracts FOR SELECT TO authenticated
  USING (
    public.get_my_role() = 'requestor'
    AND public.get_current_user_company_id() IN ("clientCompanyId", "endClientCompanyId")
  );

-- checklist templates and items: readable by every signed-in user
DROP POLICY IF EXISTS "Admins manage pm_checklist_templates" ON public.pm_checklist_templates;
CREATE POLICY "Admins manage pm_checklist_templates" ON public.pm_checklist_templates FOR ALL TO authenticated
  USING (public.get_my_role() IN ('admin', 'manager'))
  WITH CHECK (public.get_my_role() IN ('admin', 'manager'));

DROP POLICY IF EXISTS "Signed-in users read pm_checklist_templates" ON public.pm_checklist_templates;
CREATE POLICY "Signed-in users read pm_checklist_templates" ON public.pm_checklist_templates FOR SELECT TO authenticated
  USING (public.get_my_role() IS NOT NULL);

DROP POLICY IF EXISTS "Admins manage pm_checklist_items" ON public.pm_checklist_items;
CREATE POLICY "Admins manage pm_checklist_items" ON public.pm_checklist_items FOR ALL TO authenticated
  USING (public.get_my_role() IN ('admin', 'manager'))
  WITH CHECK (public.get_my_role() IN ('admin', 'manager'));

DROP POLICY IF EXISTS "Signed-in users read pm_checklist_items" ON public.pm_checklist_items;
CREATE POLICY "Signed-in users read pm_checklist_items" ON public.pm_checklist_items FOR SELECT TO authenticated
  USING (public.get_my_role() IS NOT NULL);

-- visits: read through pm_can_view_visit; status changes go through functions
DROP POLICY IF EXISTS "Admins manage pm_visits" ON public.pm_visits;
CREATE POLICY "Admins manage pm_visits" ON public.pm_visits FOR ALL TO authenticated
  USING (public.get_my_role() IN ('admin', 'manager'))
  WITH CHECK (public.get_my_role() IN ('admin', 'manager'));

DROP POLICY IF EXISTS "Visit parties read pm_visits" ON public.pm_visits;
CREATE POLICY "Visit parties read pm_visits" ON public.pm_visits FOR SELECT TO authenticated
  USING (public.pm_can_view_visit(id));

-- occurrences: let contract parties (e.g. the FM contractor) read visit work
DROP POLICY IF EXISTS "Contract parties read visit occurrences" ON public.pm_task_occurrences;
CREATE POLICY "Contract parties read visit occurrences" ON public.pm_task_occurrences FOR SELECT TO authenticated
  USING (
    "visitId" IS NOT NULL
    AND public.get_my_role() = 'requestor'
    AND public.pm_can_view_visit("visitId")
  );

-- test instruments
DROP POLICY IF EXISTS "Admins manage test_instruments" ON public.test_instruments;
CREATE POLICY "Admins manage test_instruments" ON public.test_instruments FOR ALL TO authenticated
  USING (public.get_my_role() IN ('admin', 'manager'))
  WITH CHECK (public.get_my_role() IN ('admin', 'manager'));

DROP POLICY IF EXISTS "Signed-in users read test_instruments" ON public.test_instruments;
CREATE POLICY "Signed-in users read test_instruments" ON public.test_instruments FOR SELECT TO authenticated
  USING (public.get_my_role() IS NOT NULL);

-- results: written by pm_submit_inspection (or admins); read with the visit
DROP POLICY IF EXISTS "Admins manage pm_check_results" ON public.pm_check_results;
CREATE POLICY "Admins manage pm_check_results" ON public.pm_check_results FOR ALL TO authenticated
  USING (public.get_my_role() IN ('admin', 'manager'))
  WITH CHECK (public.get_my_role() IN ('admin', 'manager'));

DROP POLICY IF EXISTS "Visit parties read pm_check_results" ON public.pm_check_results;
CREATE POLICY "Visit parties read pm_check_results" ON public.pm_check_results FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.pm_task_occurrences o
      WHERE o.id = "occurrenceId"
        AND (
          auth.uid()::text = ANY (o."assignedTechnicianIds")
          OR public.pm_can_view_visit(o."visitId")
        )
    )
  );

-- evidence
DROP POLICY IF EXISTS "Admins manage pm_evidence" ON public.pm_evidence;
CREATE POLICY "Admins manage pm_evidence" ON public.pm_evidence FOR ALL TO authenticated
  USING (public.get_my_role() IN ('admin', 'manager'))
  WITH CHECK (public.get_my_role() IN ('admin', 'manager'));

DROP POLICY IF EXISTS "Visit parties read pm_evidence" ON public.pm_evidence;
CREATE POLICY "Visit parties read pm_evidence" ON public.pm_evidence FOR SELECT TO authenticated
  USING (public.pm_can_view_visit("visitId"));

DROP POLICY IF EXISTS "Technicians add pm_evidence" ON public.pm_evidence;
CREATE POLICY "Technicians add pm_evidence" ON public.pm_evidence FOR INSERT TO authenticated
  WITH CHECK (
    public.get_my_role() = 'technician'
    AND "takenById" = auth.uid()::text
    AND "occurrenceId" IS NOT NULL
    AND public.pm_can_capture_occurrence("occurrenceId")
    AND EXISTS (
      SELECT 1 FROM public.pm_task_occurrences o
      WHERE o.id = "occurrenceId" AND o."visitId" = pm_evidence."visitId"
    )
  );

DROP POLICY IF EXISTS "Technicians remove own pm_evidence" ON public.pm_evidence;
CREATE POLICY "Technicians remove own pm_evidence" ON public.pm_evidence FOR DELETE TO authenticated
  USING (
    public.get_my_role() = 'technician'
    AND "takenById" = auth.uid()::text
    AND public.pm_can_capture_occurrence("occurrenceId")
  );

-- instruments used per occurrence
DROP POLICY IF EXISTS "Admins manage pm_occurrence_instruments" ON public.pm_occurrence_instruments;
CREATE POLICY "Admins manage pm_occurrence_instruments" ON public.pm_occurrence_instruments FOR ALL TO authenticated
  USING (public.get_my_role() IN ('admin', 'manager'))
  WITH CHECK (public.get_my_role() IN ('admin', 'manager'));

DROP POLICY IF EXISTS "Visit parties read pm_occurrence_instruments" ON public.pm_occurrence_instruments;
CREATE POLICY "Visit parties read pm_occurrence_instruments" ON public.pm_occurrence_instruments FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.pm_task_occurrences o
      WHERE o.id = "occurrenceId"
        AND (
          auth.uid()::text = ANY (o."assignedTechnicianIds")
          OR public.pm_can_view_visit(o."visitId")
        )
    )
  );

-- sign-offs: read with the visit; written only by the functions below
DROP POLICY IF EXISTS "Visit parties read pm_signoffs" ON public.pm_signoffs;
CREATE POLICY "Visit parties read pm_signoffs" ON public.pm_signoffs FOR SELECT TO authenticated
  USING (public.pm_can_view_visit("visitId"));

-- ─────────────────────────────────────────────────────────────────────────────
-- Evidence storage: private bucket, paths start with the visit id
--   <visitId>/<occurrenceId>/<file>   photos
--   <visitId>/documents/<file>        visit documents
--   instruments/<instrumentId>/<file> calibration certificates
-- ─────────────────────────────────────────────────────────────────────────────

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'pm-evidence',
  'pm-evidence',
  false,
  26214400,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET public = false;

DROP POLICY IF EXISTS "PM evidence read" ON storage.objects;
CREATE POLICY "PM evidence read" ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'pm-evidence'
    AND (
      ((storage.foldername(name))[1] = 'instruments' AND public.get_my_role() IS NOT NULL)
      OR public.pm_can_view_visit(public.pm_try_uuid((storage.foldername(name))[1]))
    )
  );

DROP POLICY IF EXISTS "PM evidence upload" ON storage.objects;
CREATE POLICY "PM evidence upload" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'pm-evidence'
    AND (
      public.get_my_role() IN ('admin', 'manager')
      OR public.pm_can_capture_visit(public.pm_try_uuid((storage.foldername(name))[1]))
    )
  );

DROP POLICY IF EXISTS "PM evidence admin delete" ON storage.objects;
CREATE POLICY "PM evidence admin delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'pm-evidence' AND public.get_my_role() IN ('admin', 'manager'));

-- ─────────────────────────────────────────────────────────────────────────────
-- Notifications helper (in-app)
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.pm_notify_users(
  p_user_ids text[],
  p_title text,
  p_message text,
  p_visit_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_user_ids IS NULL OR cardinality(p_user_ids) = 0 THEN
    RETURN;
  END IF;
  INSERT INTO public.notifications ("userId", title, message, type, channel, priority, "relatedId", "relatedType")
  SELECT DISTINCT u, p_title, p_message, 'pm_visit', 'in_app', 'normal', p_visit_id::text, 'pm_visit'
  FROM unnest(p_user_ids) AS u
  WHERE u IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.pm_notify_users(text[], text, text, uuid) FROM PUBLIC;

-- ─────────────────────────────────────────────────────────────────────────────
-- Template versioning
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.pm_clone_checklist_template(p_template_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_src public.pm_checklist_templates%ROWTYPE;
  v_new uuid;
BEGIN
  IF public.get_my_role() NOT IN ('admin', 'manager') THEN
    RAISE EXCEPTION 'Only admins can edit checklist templates' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_src FROM public.pm_checklist_templates WHERE id = p_template_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Checklist template not found';
  END IF;

  INSERT INTO public.pm_checklist_templates (
    code, version, name, manufacturer, model, "partNumber", "appliesToAssetTypes",
    status, introduction, "requireNameplatePhoto", "createdById"
  )
  SELECT v_src.code,
         (SELECT max(version) + 1 FROM public.pm_checklist_templates WHERE code = v_src.code),
         v_src.name, v_src.manufacturer, v_src.model, v_src."partNumber", v_src."appliesToAssetTypes",
         'draft', v_src.introduction, v_src."requireNameplatePhoto", auth.uid()::text
  RETURNING id INTO v_new;

  INSERT INTO public.pm_checklist_items (
    "templateId", position, kind, "sectionNo", "itemCode", prompt, "allowedResults", unit,
    "minValue", "maxValue", "isRequired", "isSafetyCritical", "photoRequired", "photoOnFail",
    "noteLabel", "noteRequired", "tracksParts", guidance
  )
  SELECT v_new, position, kind, "sectionNo", "itemCode", prompt, "allowedResults", unit,
         "minValue", "maxValue", "isRequired", "isSafetyCritical", "photoRequired", "photoOnFail",
         "noteLabel", "noteRequired", "tracksParts", guidance
  FROM public.pm_checklist_items
  WHERE "templateId" = p_template_id;

  RETURN v_new;
END;
$$;

CREATE OR REPLACE FUNCTION public.pm_activate_checklist_template(p_template_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code text;
BEGIN
  IF public.get_my_role() NOT IN ('admin', 'manager') THEN
    RAISE EXCEPTION 'Only admins can edit checklist templates' USING ERRCODE = '42501';
  END IF;
  SELECT code INTO v_code FROM public.pm_checklist_templates WHERE id = p_template_id;
  IF v_code IS NULL THEN
    RAISE EXCEPTION 'Checklist template not found';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.pm_checklist_items WHERE "templateId" = p_template_id AND kind = 'check') THEN
    RAISE EXCEPTION 'A checklist needs at least one check before it can be used';
  END IF;
  UPDATE public.pm_checklist_templates SET status = 'retired'
  WHERE code = v_code AND id <> p_template_id AND status = 'active';
  UPDATE public.pm_checklist_templates SET status = 'active' WHERE id = p_template_id;
END;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Create a visit with one occurrence per charger
-- payload: { contractId, title?, visitNumber?, plannedStart, plannedEnd,
--            assetIds[], technicianIds[], templateIds?{assetId: templateId},
--            dueDates?{assetId: date} }
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.pm_create_visit(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_contract public.service_contracts%ROWTYPE;
  v_schedule_id uuid;
  v_visit_id uuid;
  v_number integer;
  v_start date := (p_payload->>'plannedStart')::date;
  v_end date := (p_payload->>'plannedEnd')::date;
  v_techs text[];
  v_asset record;
  v_template uuid;
  v_due date;
  v_count integer := 0;
  v_missing text[] := '{}';
  v_asset_ids text[];
BEGIN
  IF public.get_my_role() NOT IN ('admin', 'manager') THEN
    RAISE EXCEPTION 'Only admins can plan visits' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_contract FROM public.service_contracts WHERE id = (p_payload->>'contractId')::uuid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contract not found';
  END IF;
  IF v_contract.status NOT IN ('active', 'draft') THEN
    RAISE EXCEPTION 'Contract % is %', v_contract.reference, v_contract.status;
  END IF;
  IF v_start IS NULL OR v_end IS NULL OR v_end < v_start THEN
    RAISE EXCEPTION 'Planned start and end dates are required, and the end cannot be before the start';
  END IF;

  v_asset_ids := ARRAY(SELECT DISTINCT jsonb_array_elements_text(COALESCE(p_payload->'assetIds', '[]'::jsonb)));
  IF cardinality(v_asset_ids) = 0 THEN
    RAISE EXCEPTION 'Choose at least one charger';
  END IF;
  v_techs := ARRAY(SELECT DISTINCT jsonb_array_elements_text(COALESCE(p_payload->'technicianIds', '[]'::jsonb)));
  IF cardinality(v_techs) = 0 THEN
    RAISE EXCEPTION 'Assign at least one technician';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(v_techs) t
    WHERE NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = t AND u.role = 'technician' AND COALESCE(u."isActive", true))
  ) THEN
    RAISE EXCEPTION 'Every assignee must be an active technician';
  END IF;

  -- One pm_schedules row per contract carries the occurrences.
  SELECT id INTO v_schedule_id FROM public.pm_schedules
  WHERE metadata->>'contractId' = v_contract.id::text
  ORDER BY "createdAt" LIMIT 1;

  IF v_schedule_id IS NULL THEN
    INSERT INTO public.pm_schedules (
      "taskName", description, frequency, "frequencyValue", "scheduleStartDate", "scheduleEndDate",
      "companyId", "assignedTechnicianIds", "createdById", metadata
    ) VALUES (
      v_contract.title,
      'PPM visits for contract ' || v_contract.reference,
      v_contract."visitFrequency",
      0,
      LEAST(COALESCE(v_contract."startDate", v_start), v_start),
      GREATEST(COALESCE(v_contract."endDate", v_end + 365), v_end),
      v_contract."endClientCompanyId",
      v_techs,
      auth.uid()::text,
      jsonb_build_object('contractId', v_contract.id, 'source', 'ppm_visit')
    )
    RETURNING id INTO v_schedule_id;
  ELSE
    UPDATE public.pm_schedules
    SET "scheduleStartDate" = LEAST("scheduleStartDate", v_start),
        "scheduleEndDate" = GREATEST("scheduleEndDate", v_end),
        "updatedAt" = now()
    WHERE id = v_schedule_id;
  END IF;

  v_number := COALESCE(
    (p_payload->>'visitNumber')::integer,
    (SELECT COALESCE(max("visitNumber"), 0) + 1 FROM public.pm_visits WHERE "contractId" = v_contract.id)
  );

  INSERT INTO public.pm_visits (
    "contractId", "scheduleId", "visitNumber", title, "plannedStart", "plannedEnd", status, "createdById"
  ) VALUES (
    v_contract.id,
    v_schedule_id,
    v_number,
    COALESCE(nullif(btrim(p_payload->>'title'), ''), 'Visit ' || v_number),
    v_start,
    v_end,
    'planned',
    auth.uid()::text
  )
  RETURNING id INTO v_visit_id;

  FOR v_asset IN
    SELECT a.* FROM public.assets a WHERE a.id = ANY (v_asset_ids)
  LOOP
    IF v_asset."companyId" IS DISTINCT FROM v_contract."endClientCompanyId" THEN
      RAISE EXCEPTION 'Charger % does not belong to the contract''s client', v_asset.name;
    END IF;

    v_template := (p_payload->'templateIds'->>v_asset.id)::uuid;
    IF v_template IS NULL THEN
      SELECT t.id INTO v_template
      FROM public.pm_checklist_templates t
      WHERE t.status = 'active'
        AND v_asset."assetType" = ANY (t."appliesToAssetTypes")
        AND (v_asset.manufacturer IS NULL OR t.manufacturer IS NULL OR lower(v_asset.manufacturer) = lower(t.manufacturer))
      ORDER BY t.version DESC
      LIMIT 1;
    END IF;
    IF v_template IS NULL THEN
      v_missing := v_missing || v_asset.name;
      CONTINUE;
    END IF;

    v_due := COALESCE((p_payload->'dueDates'->>v_asset.id)::date, v_start);
    IF v_due < v_start OR v_due > v_end THEN
      RAISE EXCEPTION 'Due date for % is outside the visit dates', v_asset.name;
    END IF;

    INSERT INTO public.pm_task_occurrences (
      "scheduleId", "assetId", "dueDate", status, "assignedTechnicianIds", "visitId", "checklistTemplateId", metadata
    ) VALUES (
      v_schedule_id, v_asset.id, v_due, 'pending', v_techs, v_visit_id, v_template,
      jsonb_build_object('source', 'ppm_visit')
    );
    v_count := v_count + 1;
  END LOOP;

  IF cardinality(v_missing) > 0 THEN
    RAISE EXCEPTION 'No active checklist matches: %', array_to_string(v_missing, ', ');
  END IF;
  IF v_count <> cardinality(v_asset_ids) THEN
    RAISE EXCEPTION 'Some chargers were not found';
  END IF;

  RETURN jsonb_build_object('visitId', v_visit_id, 'scheduleId', v_schedule_id, 'occurrenceCount', v_count);
END;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Submit one charger's inspection (technician app, also replayed offline)
-- payload: { clientSubmissionId?, startedAt?, completedAt?, notes?,
--            technicianSignature (data URL), technicianName?,
--            instrumentIds[], results: [{ itemId, result?, numericValue?,
--            textValue?, comment?, partInventoryItemId?, partQuantity? }] }
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.pm_submit_inspection(p_occurrence_id uuid, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid text := auth.uid()::text;
  v_role text := public.get_my_role();
  v_occ public.pm_task_occurrences%ROWTYPE;
  v_visit public.pm_visits%ROWTYPE;
  v_tpl public.pm_checklist_templates%ROWTYPE;
  v_item public.pm_checklist_items%ROWTYPE;
  v_res jsonb;
  v_result text;
  v_num numeric;
  v_text text;
  v_comment text;
  v_qty numeric;
  v_part text;
  v_completed timestamptz;
  v_started timestamptz;
  v_submission text := nullif(btrim(p_payload->>'clientSubmissionId'), '');
  v_signature text := nullif(btrim(p_payload->>'technicianSignature'), '');
  v_errors text[] := '{}';
  v_fail integer := 0;
  v_has_reading boolean := false;
  v_instruments uuid[];
  v_bad_instrument text;
  v_source text;
  v_frequency text;
  v_rows jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_occ FROM public.pm_task_occurrences WHERE id = p_occurrence_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PM occurrence not found';
  END IF;
  IF NOT (v_role IN ('admin', 'manager') OR (v_role = 'technician' AND v_uid = ANY (v_occ."assignedTechnicianIds"))) THEN
    RAISE EXCEPTION 'Only an assigned technician can submit this inspection' USING ERRCODE = '42501';
  END IF;
  v_source := CASE WHEN v_role IN ('admin', 'manager') THEN 'admin' ELSE 'app' END;

  -- A replay of the same submission from the offline queue is a no-op.
  IF v_occ.status = 'completed' AND v_submission IS NOT NULL
     AND v_occ.metadata->>'clientSubmissionId' = v_submission THEN
    RETURN jsonb_build_object('occurrenceId', v_occ.id, 'outcome', v_occ.outcome, 'replayed', true);
  END IF;

  IF v_occ."checklistTemplateId" IS NULL THEN
    RAISE EXCEPTION 'This PM has no checklist';
  END IF;
  IF v_occ.status = 'cancelled' THEN
    RAISE EXCEPTION 'This PM was cancelled';
  END IF;
  IF v_occ."visitId" IS NOT NULL THEN
    SELECT * INTO v_visit FROM public.pm_visits WHERE id = v_occ."visitId";
    IF v_visit.status NOT IN ('planned', 'in_progress', 'returned') THEN
      RAISE EXCEPTION 'This visit has been submitted for review and can no longer be changed';
    END IF;
    SELECT "visitFrequency" INTO v_frequency FROM public.service_contracts WHERE id = v_visit."contractId";
  END IF;

  SELECT * INTO v_tpl FROM public.pm_checklist_templates WHERE id = v_occ."checklistTemplateId";

  v_completed := LEAST(COALESCE((p_payload->>'completedAt')::timestamptz, now()), now());
  v_started := LEAST(COALESCE((p_payload->>'startedAt')::timestamptz, v_completed), v_completed);

  IF v_signature IS NULL OR v_signature NOT LIKE 'data:image/%' THEN
    v_errors := v_errors || 'Technician signature is required'::text;
  END IF;
  IF v_tpl."requireNameplatePhoto" AND NOT EXISTS (
    SELECT 1 FROM public.pm_evidence e WHERE e."occurrenceId" = v_occ.id AND e.kind = 'nameplate'
  ) THEN
    v_errors := v_errors || 'Nameplate photo is required'::text;
  END IF;

  FOR v_item IN
    SELECT * FROM public.pm_checklist_items WHERE "templateId" = v_tpl.id ORDER BY "sectionNo", position
  LOOP
    SELECT r INTO v_res
    FROM jsonb_array_elements(COALESCE(p_payload->'results', '[]'::jsonb)) r
    WHERE r->>'itemId' = v_item.id::text
    LIMIT 1;

    v_result := nullif(btrim(v_res->>'result'), '');
    v_num := nullif(btrim(v_res->>'numericValue'), '')::numeric;
    v_text := nullif(btrim(v_res->>'textValue'), '');
    v_comment := nullif(btrim(v_res->>'comment'), '');
    v_qty := nullif(btrim(v_res->>'partQuantity'), '')::numeric;
    v_part := nullif(btrim(v_res->>'partInventoryItemId'), '');

    IF v_item.kind = 'reading' THEN
      IF v_result = 'na' THEN
        v_num := NULL;
      ELSIF v_num IS NOT NULL THEN
        v_has_reading := true;
        v_result := CASE
          WHEN (v_item."minValue" IS NOT NULL AND v_num < v_item."minValue")
            OR (v_item."maxValue" IS NOT NULL AND v_num > v_item."maxValue") THEN 'fail'
          ELSE 'pass'
        END;
      ELSE
        v_result := NULL;
      END IF;
    END IF;

    IF v_result IS NULL THEN
      IF v_item."isRequired" THEN
        v_errors := v_errors || (v_item."itemCode" || ': answer required');
      END IF;
      CONTINUE;
    END IF;

    IF NOT (v_result = ANY (v_item."allowedResults")) THEN
      v_errors := v_errors || (v_item."itemCode" || ': ' || v_result || ' is not allowed');
      CONTINUE;
    END IF;
    IF v_result = 'fail' AND v_comment IS NULL THEN
      v_errors := v_errors || (v_item."itemCode" || ': describe the defect');
    END IF;
    IF v_result = 'na' AND v_comment IS NULL THEN
      v_errors := v_errors || (v_item."itemCode" || ': give a reason for N/A');
    END IF;
    IF v_result <> 'na' AND v_item."noteRequired" AND v_text IS NULL THEN
      v_errors := v_errors || (v_item."itemCode" || ': ' || COALESCE(v_item."noteLabel", 'note') || ' required');
    END IF;
    IF v_result <> 'na' AND v_item."photoRequired" AND NOT EXISTS (
      SELECT 1 FROM public.pm_evidence e WHERE e."occurrenceId" = v_occ.id AND e."itemId" = v_item.id
    ) THEN
      v_errors := v_errors || (v_item."itemCode" || ': photo required');
    END IF;
    IF v_result = 'fail' AND v_item."photoOnFail" AND NOT EXISTS (
      SELECT 1 FROM public.pm_evidence e WHERE e."occurrenceId" = v_occ.id AND e."itemId" = v_item.id
    ) THEN
      v_errors := v_errors || (v_item."itemCode" || ': photo of the defect required');
    END IF;
    IF v_qty IS NOT NULL AND v_qty < 0 THEN
      v_errors := v_errors || (v_item."itemCode" || ': quantity cannot be negative');
    END IF;
    IF v_part IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.inventory_items WHERE id = v_part) THEN
      v_errors := v_errors || (v_item."itemCode" || ': unknown part');
    END IF;

    IF v_result = 'fail' THEN
      v_fail := v_fail + 1;
    END IF;

    v_rows := v_rows || jsonb_build_object(
      'itemId', v_item.id,
      'result', v_result,
      'numericValue', v_num,
      'textValue', v_text,
      'comment', v_comment,
      'minValue', v_item."minValue",
      'maxValue', v_item."maxValue",
      'partInventoryItemId', CASE WHEN v_item."tracksParts" THEN v_part END,
      'partQuantity', CASE WHEN v_item."tracksParts" THEN v_qty END
    );
  END LOOP;

  v_instruments := ARRAY(
    SELECT DISTINCT public.pm_try_uuid(x)
    FROM jsonb_array_elements_text(COALESCE(p_payload->'instrumentIds', '[]'::jsonb)) x
    WHERE public.pm_try_uuid(x) IS NOT NULL
  );
  IF v_has_reading AND cardinality(v_instruments) = 0 THEN
    v_errors := v_errors || 'Select the instrument used for the readings'::text;
  END IF;
  SELECT string_agg(
           COALESCE(i.name, 'Unknown instrument') || CASE
             WHEN i.id IS NULL THEN ' was not found'
             WHEN NOT i."isActive" THEN ' is not in use'
             ELSE ' is out of calibration (due ' || to_char(i."calibrationDue", 'DD Mon YYYY') || ')'
           END, '; ')
  INTO v_bad_instrument
  FROM unnest(v_instruments) AS x(id)
  LEFT JOIN public.test_instruments i ON i.id = x.id
  WHERE i.id IS NULL
     OR NOT i."isActive"
     OR (i."calibrationDue" IS NOT NULL AND i."calibrationDue" < v_completed::date);
  IF v_bad_instrument IS NOT NULL THEN
    v_errors := v_errors || v_bad_instrument;
  END IF;

  IF cardinality(v_errors) > 0 THEN
    RAISE EXCEPTION 'Inspection incomplete: %', array_to_string(v_errors, '; ')
      USING ERRCODE = '22023';
  END IF;

  -- Replace results (stock already deducted on an earlier submission stays deducted).
  DELETE FROM public.pm_check_results r
  WHERE r."occurrenceId" = v_occ.id
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_rows) x WHERE (x->>'itemId')::uuid = r."itemId");

  INSERT INTO public.pm_check_results (
    "occurrenceId", "itemId", result, "numericValue", "textValue", comment, "minValue", "maxValue",
    "partInventoryItemId", "partQuantity", "recordedById", "recordedAt", source
  )
  SELECT v_occ.id, (x->>'itemId')::uuid, x->>'result', (x->>'numericValue')::numeric, x->>'textValue',
         x->>'comment', (x->>'minValue')::numeric, (x->>'maxValue')::numeric,
         x->>'partInventoryItemId', (x->>'partQuantity')::numeric, v_uid, v_completed, v_source
  FROM jsonb_array_elements(v_rows) x
  ON CONFLICT ("occurrenceId", "itemId") DO UPDATE SET
    result = EXCLUDED.result,
    "numericValue" = EXCLUDED."numericValue",
    "textValue" = EXCLUDED."textValue",
    comment = EXCLUDED.comment,
    "minValue" = EXCLUDED."minValue",
    "maxValue" = EXCLUDED."maxValue",
    "partInventoryItemId" = EXCLUDED."partInventoryItemId",
    "partQuantity" = EXCLUDED."partQuantity",
    "recordedById" = EXCLUDED."recordedById",
    "recordedAt" = EXCLUDED."recordedAt",
    source = EXCLUDED.source;

  -- Parts used come out of stock once.
  WITH used AS (
    UPDATE public.pm_check_results r
    SET "stockDeductedAt" = now()
    WHERE r."occurrenceId" = v_occ.id
      AND r."stockDeductedAt" IS NULL
      AND r."partInventoryItemId" IS NOT NULL
      AND COALESCE(r."partQuantity", 0) > 0
    RETURNING r."partInventoryItemId" AS item, r."partQuantity" AS qty
  )
  UPDATE public.inventory_items i
  SET "currentStock" = GREATEST(COALESCE(i."currentStock", 0) - CEIL(u.total)::integer, 0),
      "updatedAt" = now()
  FROM (SELECT item, sum(qty) AS total FROM used GROUP BY item) u
  WHERE i.id = u.item;

  DELETE FROM public.pm_occurrence_instruments WHERE "occurrenceId" = v_occ.id;
  INSERT INTO public.pm_occurrence_instruments ("occurrenceId", "instrumentId")
  SELECT v_occ.id, x FROM unnest(v_instruments) x;

  UPDATE public.pm_task_occurrences
  SET status = 'completed',
      "completedAt" = v_completed,
      "completedById" = v_uid,
      "startedAt" = v_started,
      "completionNotes" = nullif(btrim(p_payload->>'notes'), ''),
      "technicianSignature" = v_signature,
      "technicianSignedName" = COALESCE(
        nullif(btrim(p_payload->>'technicianName'), ''),
        (SELECT name FROM public.users WHERE id = v_uid)
      ),
      outcome = CASE WHEN v_fail > 0 THEN 'fail' ELSE 'pass' END,
      "inspectionSource" = v_source,
      metadata = COALESCE(metadata, '{}'::jsonb)
        || jsonb_build_object('clientSubmissionId', v_submission, 'submittedAt', now()),
      "updatedAt" = now()
  WHERE id = v_occ.id;

  UPDATE public.assets
  SET "lastMaintenanceDate" = v_completed,
      "nextMaintenanceDate" = CASE COALESCE(v_frequency, '')
        WHEN 'monthly' THEN v_completed + interval '1 month'
        WHEN 'quarterly' THEN v_completed + interval '3 months'
        WHEN 'semiAnnually' THEN v_completed + interval '6 months'
        WHEN 'annually' THEN v_completed + interval '12 months'
        ELSE "nextMaintenanceDate"
      END
  WHERE id = v_occ."assetId";

  IF v_occ."visitId" IS NOT NULL THEN
    UPDATE public.pm_visits SET status = 'in_progress' WHERE id = v_occ."visitId" AND status = 'planned';
  END IF;

  RETURN jsonb_build_object(
    'occurrenceId', v_occ.id,
    'outcome', CASE WHEN v_fail > 0 THEN 'fail' ELSE 'pass' END,
    'failCount', v_fail,
    'replayed', false
  );
END;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Provider (Be Electric) submits a finished visit for client review
-- payload: { signerName, signerTitle?, signature (data URL), summary? }
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.pm_visit_submit(p_visit_id uuid, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_visit public.pm_visits%ROWTYPE;
  v_contract public.service_contracts%ROWTYPE;
  v_open integer;
  v_signature text := nullif(btrim(p_payload->>'signature'), '');
  v_name text := nullif(btrim(p_payload->>'signerName'), '');
  v_reviewer_company text;
  v_reviewers text[];
BEGIN
  IF public.get_my_role() NOT IN ('admin', 'manager') THEN
    RAISE EXCEPTION 'Only admins can submit a visit' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_visit FROM public.pm_visits WHERE id = p_visit_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Visit not found';
  END IF;
  IF v_visit.status NOT IN ('planned', 'in_progress', 'returned') THEN
    RAISE EXCEPTION 'This visit is already %', replace(v_visit.status, '_', ' ');
  END IF;
  SELECT * INTO v_contract FROM public.service_contracts WHERE id = v_visit."contractId";

  SELECT count(*) INTO v_open FROM public.pm_task_occurrences
  WHERE "visitId" = p_visit_id AND status NOT IN ('completed', 'cancelled');
  IF v_open > 0 THEN
    RAISE EXCEPTION '% charger(s) are not finished. Complete them or carry them forward first.', v_open;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.pm_task_occurrences WHERE "visitId" = p_visit_id AND status = 'completed') THEN
    RAISE EXCEPTION 'No charger has been inspected on this visit';
  END IF;
  IF v_name IS NULL OR v_signature IS NULL OR v_signature NOT LIKE 'data:image/%' THEN
    RAISE EXCEPTION 'Your name and signature are required';
  END IF;

  INSERT INTO public.pm_signoffs ("visitId", role, decision, "signerUserId", "signerName", "signerTitle", signature, comment)
  VALUES (
    p_visit_id, 'provider', 'approved', auth.uid()::text, v_name,
    nullif(btrim(p_payload->>'signerTitle'), ''), v_signature, nullif(btrim(p_payload->>'comment'), '')
  );

  UPDATE public.pm_visits
  SET status = 'submitted',
      "submittedAt" = now(),
      "submittedById" = auth.uid()::text,
      summary = CASE WHEN jsonb_typeof(p_payload->'summary') = 'object' THEN p_payload->'summary' ELSE summary END,
      "returnReason" = NULL
  WHERE id = p_visit_id;

  v_reviewer_company := CASE
    WHEN v_contract."clientCompanyId" IS NOT NULL AND v_contract."clientCompanyId" <> v_contract."endClientCompanyId"
      THEN v_contract."clientCompanyId"
    ELSE v_contract."endClientCompanyId"
  END;
  v_reviewers := ARRAY(
    SELECT id FROM public.users
    WHERE "companyId" = v_reviewer_company AND role = 'requestor' AND COALESCE("isActive", true)
  );
  PERFORM public.pm_notify_users(
    v_reviewers,
    'PPM report ready for review',
    v_contract.title || ' — ' || v_visit.title || ' is ready for your review and signature.',
    p_visit_id
  );

  RETURN jsonb_build_object('visitId', p_visit_id, 'status', 'submitted', 'notified', cardinality(v_reviewers));
END;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Client side review: the FM contractor reviews, then the end client accepts.
-- p_decision: 'approved' | 'returned'
-- payload: { signerName, signerTitle?, signature (approved), comment (returned) }
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.pm_visit_review(p_visit_id uuid, p_decision text, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_visit public.pm_visits%ROWTYPE;
  v_contract public.service_contracts%ROWTYPE;
  v_company text := public.get_current_user_company_id();
  v_needs_fm boolean;
  v_stage text;
  v_expected_company text;
  v_next text;
  v_signature text := nullif(btrim(p_payload->>'signature'), '');
  v_name text := nullif(btrim(p_payload->>'signerName'), '');
  v_comment text := nullif(btrim(p_payload->>'comment'), '');
  v_notify text[];
  v_expected_name text;
BEGIN
  IF auth.uid() IS NULL OR public.get_my_role() <> 'requestor' THEN
    RAISE EXCEPTION 'Only client reviewers can sign a visit' USING ERRCODE = '42501';
  END IF;
  IF p_decision NOT IN ('approved', 'returned') THEN
    RAISE EXCEPTION 'Decision must be approved or returned';
  END IF;

  SELECT * INTO v_visit FROM public.pm_visits WHERE id = p_visit_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Visit not found';
  END IF;
  SELECT * INTO v_contract FROM public.service_contracts WHERE id = v_visit."contractId";

  v_needs_fm := v_contract."clientCompanyId" IS NOT NULL
    AND v_contract."clientCompanyId" <> v_contract."endClientCompanyId";

  IF v_visit.status = 'submitted' AND v_needs_fm THEN
    v_stage := 'fm_contractor';
    v_expected_company := v_contract."clientCompanyId";
    v_next := 'fm_reviewed';
  ELSIF (v_visit.status = 'submitted' AND NOT v_needs_fm) OR v_visit.status = 'fm_reviewed' THEN
    v_stage := 'client';
    v_expected_company := v_contract."endClientCompanyId";
    v_next := 'client_accepted';
  ELSE
    RAISE EXCEPTION 'This visit is not waiting for a signature';
  END IF;

  IF v_company IS NULL OR v_company <> v_expected_company THEN
    SELECT name INTO v_expected_name FROM public.companies WHERE id = v_expected_company;
    RAISE EXCEPTION 'This visit is waiting for % to sign', COALESCE(v_expected_name, 'another company')
      USING ERRCODE = '42501';
  END IF;
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'Your name is required';
  END IF;
  IF p_decision = 'approved' AND (v_signature IS NULL OR v_signature NOT LIKE 'data:image/%') THEN
    RAISE EXCEPTION 'Your signature is required';
  END IF;
  IF p_decision = 'returned' AND v_comment IS NULL THEN
    RAISE EXCEPTION 'Say what needs to change before the report is returned';
  END IF;

  INSERT INTO public.pm_signoffs (
    "visitId", role, decision, "signerUserId", "signerName", "signerTitle", "companyId", signature, comment
  ) VALUES (
    p_visit_id, v_stage, p_decision, auth.uid()::text, v_name, nullif(btrim(p_payload->>'signerTitle'), ''),
    v_company, CASE WHEN p_decision = 'approved' THEN v_signature END, v_comment
  );

  IF p_decision = 'approved' THEN
    UPDATE public.pm_visits
    SET status = v_next,
        "fmReviewedAt" = CASE WHEN v_stage = 'fm_contractor' THEN now() ELSE "fmReviewedAt" END,
        "clientAcceptedAt" = CASE WHEN v_stage = 'client' THEN now() ELSE "clientAcceptedAt" END
    WHERE id = p_visit_id;
  ELSE
    UPDATE public.pm_visits
    SET status = 'returned', "returnedAt" = now(), "returnReason" = v_comment
    WHERE id = p_visit_id;
  END IF;

  -- Tell the next party (or Be Electric's admins when returned / accepted).
  IF p_decision = 'approved' AND v_stage = 'fm_contractor' THEN
    v_notify := ARRAY(
      SELECT id FROM public.users
      WHERE "companyId" = v_contract."endClientCompanyId" AND role = 'requestor' AND COALESCE("isActive", true)
    );
    PERFORM public.pm_notify_users(
      v_notify, 'PPM report ready for acceptance',
      v_contract.title || ' — ' || v_visit.title || ' was reviewed and is ready for your acceptance.', p_visit_id
    );
  END IF;
  v_notify := ARRAY(
    SELECT id FROM public.users WHERE role IN ('admin', 'manager') AND COALESCE("isActive", true)
  );
  PERFORM public.pm_notify_users(
    v_notify,
    CASE
      WHEN p_decision = 'returned' THEN 'PPM report returned'
      WHEN v_stage = 'client' THEN 'PPM report accepted'
      ELSE 'PPM report reviewed'
    END,
    v_contract.title || ' — ' || v_visit.title || ': ' ||
      CASE WHEN p_decision = 'returned' THEN 'returned by ' ELSE 'signed by ' END || v_name ||
      CASE WHEN v_comment IS NOT NULL THEN ' — ' || v_comment ELSE '' END,
    p_visit_id
  );

  RETURN jsonb_build_object('visitId', p_visit_id, 'status', CASE WHEN p_decision = 'approved' THEN v_next ELSE 'returned' END);
END;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Everything a report needs, in one permission-checked call
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.pm_visit_bundle(p_visit_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_out jsonb;
BEGIN
  IF NOT public.pm_can_view_visit(p_visit_id) THEN
    RAISE EXCEPTION 'You do not have access to this visit' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'visit', to_jsonb(vis),
    'contract', to_jsonb(con) || jsonb_build_object(
      'clientCompanyName', cc.name,
      'endClientCompanyName', ec.name
    ),
    'site', to_jsonb(st),
    'templates', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(t) || jsonb_build_object('items', COALESCE((
          SELECT jsonb_agg(to_jsonb(i) ORDER BY i."sectionNo", i.position)
          FROM public.pm_checklist_items i WHERE i."templateId" = t.id
        ), '[]'::jsonb))
        ORDER BY t.name
      )
      FROM public.pm_checklist_templates t
      WHERE t.id IN (SELECT o."checklistTemplateId" FROM public.pm_task_occurrences o WHERE o."visitId" = vis.id)
    ), '[]'::jsonb),
    'occurrences', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', o.id,
          'assetId', o."assetId",
          'dueDate', o."dueDate",
          'status', o.status,
          'outcome', o.outcome,
          'startedAt', o."startedAt",
          'completedAt', o."completedAt",
          'completedById', o."completedById",
          'completedByName', (SELECT u.name FROM public.users u WHERE u.id = o."completedById"),
          'completionNotes', o."completionNotes",
          'cancelReason', o."cancelReason",
          'checklistTemplateId', o."checklistTemplateId",
          'technicianSignature', o."technicianSignature",
          'technicianSignedName', o."technicianSignedName",
          'inspectionSource', o."inspectionSource",
          'metadata', o.metadata,
          'assignedTechnicianNames', (
            SELECT COALESCE(jsonb_agg(u.name ORDER BY u.name), '[]'::jsonb)
            FROM public.users u WHERE u.id = ANY (o."assignedTechnicianIds")
          ),
          'asset', (
            SELECT jsonb_build_object(
              'id', a.id, 'name', a.name, 'assetType', a."assetType", 'location', a.location,
              'manufacturer', a.manufacturer, 'model', a.model, 'serialNumber', a."serialNumber",
              'partNumber', a."partNumber", 'clientAssetTag', COALESCE(a."clientAssetTag", a.metadata->>'clientTag'),
              'cluster', a.cluster, 'level', a."level", 'zone', a.zone
            )
            FROM public.assets a WHERE a.id = o."assetId"
          ),
          'results', COALESCE((
            SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
              'itemId', r."itemId", 'result', r.result, 'numericValue', r."numericValue",
              'textValue', r."textValue", 'comment', r.comment, 'minValue', r."minValue",
              'maxValue', r."maxValue", 'partQuantity', r."partQuantity",
              'partInventoryItemId', r."partInventoryItemId", 'workOrderId', r."workOrderId"
            )))
            FROM public.pm_check_results r WHERE r."occurrenceId" = o.id
          ), '[]'::jsonb),
          'instrumentIds', COALESCE((
            SELECT jsonb_agg(oi."instrumentId") FROM public.pm_occurrence_instruments oi WHERE oi."occurrenceId" = o.id
          ), '[]'::jsonb)
        )
        ORDER BY o."dueDate", (SELECT a.name FROM public.assets a WHERE a.id = o."assetId")
      )
      FROM public.pm_task_occurrences o
      WHERE o."visitId" = vis.id
    ), '[]'::jsonb),
    'instruments', COALESCE((
      SELECT jsonb_agg(to_jsonb(i) ORDER BY i.name)
      FROM public.test_instruments i
      WHERE i.id IN (
        SELECT oi."instrumentId" FROM public.pm_occurrence_instruments oi
        JOIN public.pm_task_occurrences o ON o.id = oi."occurrenceId"
        WHERE o."visitId" = vis.id
      )
    ), '[]'::jsonb),
    'evidence', COALESCE((
      SELECT jsonb_agg(to_jsonb(e) ORDER BY e."createdAt")
      FROM public.pm_evidence e WHERE e."visitId" = vis.id
    ), '[]'::jsonb),
    'signoffs', COALESCE((
      SELECT jsonb_agg(to_jsonb(s) || jsonb_build_object(
        'companyName', (SELECT c.name FROM public.companies c WHERE c.id = s."companyId")
      ) ORDER BY s."signedAt")
      FROM public.pm_signoffs s WHERE s."visitId" = vis.id
    ), '[]'::jsonb),
    'parts', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', ii.id, 'name', ii.name, 'sku', ii.sku, 'unit', ii.unit))
      FROM public.inventory_items ii
      WHERE ii.id IN (
        SELECT r."partInventoryItemId" FROM public.pm_check_results r
        JOIN public.pm_task_occurrences o ON o.id = r."occurrenceId"
        WHERE o."visitId" = vis.id AND r."partInventoryItemId" IS NOT NULL
      )
    ), '[]'::jsonb)
  )
  INTO v_out
  FROM public.pm_visits vis
  JOIN public.service_contracts con ON con.id = vis."contractId"
  LEFT JOIN public.companies cc ON cc.id = con."clientCompanyId"
  LEFT JOIN public.companies ec ON ec.id = con."endClientCompanyId"
  LEFT JOIN public.sites st ON st.id = con."siteId"
  WHERE vis.id = p_visit_id;

  RETURN v_out;
END;
$$;

-- Visit list with progress, for portals (filtered by pm_can_view_visit).
CREATE OR REPLACE FUNCTION public.pm_visit_list()
RETURNS TABLE (
  id uuid,
  "contractId" uuid,
  "contractReference" text,
  "contractTitle" text,
  "clientCompanyName" text,
  "endClientCompanyName" text,
  "visitNumber" integer,
  title text,
  "plannedStart" date,
  "plannedEnd" date,
  status text,
  "submittedAt" timestamptz,
  "clientAcceptedAt" timestamptz,
  total integer,
  completed integer,
  cancelled integer,
  failed integer,
  "lastActivityAt" timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT v.id, c.id, c.reference, c.title, cc.name, ec.name, v."visitNumber", v.title,
         v."plannedStart", v."plannedEnd", v.status, v."submittedAt", v."clientAcceptedAt",
         count(o.id)::integer,
         count(o.id) FILTER (WHERE o.status = 'completed')::integer,
         count(o.id) FILTER (WHERE o.status = 'cancelled')::integer,
         count(o.id) FILTER (WHERE o.outcome = 'fail')::integer,
         GREATEST(v."updatedAt", max(o."completedAt"))
  FROM public.pm_visits v
  JOIN public.service_contracts c ON c.id = v."contractId"
  LEFT JOIN public.companies cc ON cc.id = c."clientCompanyId"
  LEFT JOIN public.companies ec ON ec.id = c."endClientCompanyId"
  LEFT JOIN public.pm_task_occurrences o ON o."visitId" = v.id
  WHERE public.pm_can_view_visit(v.id)
  GROUP BY v.id, c.id, cc.name, ec.name
  ORDER BY v."plannedStart" DESC, v."visitNumber" DESC;
$$;

REVOKE ALL ON FUNCTION public.pm_can_view_visit(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pm_can_capture_visit(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pm_can_capture_occurrence(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pm_clone_checklist_template(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pm_activate_checklist_template(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pm_create_visit(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pm_submit_inspection(uuid, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pm_visit_submit(uuid, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pm_visit_review(uuid, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pm_visit_bundle(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pm_visit_list() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.pm_try_uuid(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pm_can_view_visit(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pm_can_capture_visit(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pm_can_capture_occurrence(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pm_clone_checklist_template(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pm_activate_checklist_template(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pm_create_visit(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pm_submit_inspection(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pm_visit_submit(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pm_visit_review(uuid, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pm_visit_bundle(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pm_visit_list() TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- Seed: Siemens SICHARGE checklists, word for word from the OEM PPM forms.
-- 45 checks each, plus voltage
-- readings under item 12. Default limits are 230/400 V ±10% (IEC 60038);
-- adjust them per contract in the template editor.
-- ─────────────────────────────────────────────────────────────────────────────

INSERT INTO public.pm_checklist_templates (
  id, code, version, name, manufacturer, model, "partNumber", "appliesToAssetTypes", status, introduction
) VALUES
(
  'c0a1a0c0-5e1c-4a22-8000-000000000a22', 'SIEMENS-SICHARGE-CC-AC22', 1,
  'Siemens SICHARGE CC AC 22 kW — preventive maintenance', 'Siemens', 'SICHARGE CC AC 22kW', NULL,
  ARRAY['22kW AC', '22kWAC'], 'active',
  E'The condition of the system and any defects found must be documented with suitable photos.\n'
  'If an inspection point is marked "FAIL (F)", a more detailed description of the defect must be given.\n'
  'Criteria that cannot be checked, e.g. because they are not present, are to be marked with "N/A".\n'
  'The list must be filled in completely.\n'
  'Defects that have been directly eliminated are to be entered in the defect list and marked as completed.\n'
  'Carry out the PPM after commissioning at 3/4 months and 6/12 months, then the tests after the first year. '
  'Perform the checks at shorter intervals if the environmental conditions of the charging station require it.'
),
(
  'c0a1a0c0-5e1c-4a22-8000-0000000dc180', 'SIEMENS-SICHARGE-D', 1,
  'Siemens SICHARGE D — preventive maintenance', 'Siemens', 'SICHARGE D', '8EM5907-0AA00-7AA3.02',
  ARRAY['180kW.DC'], 'active',
  E'The condition of the system and any defects found must be documented with suitable photos.\n'
  'If an inspection point is marked "FAIL (F)", a more detailed description of the defect must be given.\n'
  'Criteria that cannot be checked, e.g. because they are not present, are to be marked with "N/A".\n'
  'The list must be filled in completely.\n'
  'Defects that have been directly eliminated are to be entered in the defect list and marked as completed.\n'
  'Carry out the PPM after commissioning at 3/4 months and 6/12 months, then the tests after the first year. '
  'Perform the checks at shorter intervals if the environmental conditions of the charging station SICHARGE D require it.'
)
ON CONFLICT (code, version) DO NOTHING;

-- AC 22 kW: 45 checks
INSERT INTO public.pm_checklist_items (
  "templateId", position, kind, "sectionNo", "itemCode", prompt, "allowedResults",
  "isSafetyCritical", "photoRequired", "noteLabel", "noteRequired", "tracksParts"
)
SELECT 'c0a1a0c0-5e1c-4a22-8000-000000000a22'::uuid, x.pos, 'check', x.sec, x.code, x.prompt,
       ARRAY['pass', 'fail', 'na'], x.safety, false, NULL, false, x.parts
FROM (VALUES
  (1, 1, '1.1', 'Ensure power is safely isolated and locked-out before opening enclosure', true, false),
  (2, 1, '1.2', 'Confirm work area is safe (public area rules)', true, false),
  (3, 1, '1.3', 'Check enclosure for signs of water ingress or condensation before any electrical work', true, false),
  (4, 1, '1.4', 'Inspect enclosure exterior for physical damage, dents, rust, deformation', false, false),
  (5, 1, '1.5', 'Check charging cable for cuts, abrasion, deformation (risk of fire if damaged)', false, false),
  (6, 1, '1.6', 'Check the Shade/Canopy to protect the unit against Direct Sunlight', false, false),
  (7, 1, '1.7', 'EV Charger powered on without any error/fault', false, false),
  (8, 1, '1.8', 'Functional Test for door/locking mechanism', false, false),
  (9, 1, '1.9', 'Inspect charging socket (Type 2) for burnt pins, looseness, debris', false, false),
  (10, 2, '2.1', 'Clean surfaces using damp cloth only (no steam or jet water allowed)', false, false),
  (11, 2, '2.2', 'Verify no moisture or condensation inside enclosure', false, false),
  (12, 2, '2.3', 'Check MCCB / RCCB for mechanical operation & signs of overheating', false, false),
  (13, 3, '3.1', 'Inspect fuses and terminals for tightness & discoloration', false, false),
  (14, 3, '3.2', 'Verify LED status indicators for both connectors to make sure that it is healthy and Ready to use.', false, false),
  (15, 3, '3.3', 'Inspect contactors for chattering, carbon marks, coil noise', false, false),
  (16, 3, '3.4', 'Verify cable lock/unlock mechanism', false, false),
  (17, 3, '3.5', 'Inspect earthing & bonding continuity', false, false),
  (18, 3, '3.6', 'Check internal wiring routing & cable strain relief', false, false),
  (19, 3, '3.7', 'Clean the grilles of fans and air intakes.', false, false),
  (20, 3, '3.8', 'Replacement of 2sided air filter mats', false, true),
  (21, 3, '3.9', 'Check the internal fans and clean them if necessary.', false, false),
  (22, 3, '3.10', 'Perform charging simulation using test vehicle or load', false, false),
  (23, 4, '4.1', 'Check the function of cabinet door (lubricate hinges if necessary).', false, false),
  (24, 4, '4.2', 'Check the door locks and hinges for ease of movement.', false, false),
  (25, 5, '5.1', 'Inspect the inside charger ceiling, doors, grating, and cable bushings.', false, false),
  (26, 6, '6.1', 'Make a visual inspection for any damages of all components.', false, false),
  (27, 7, '7.1', 'Clean the interior.', false, false),
  (28, 8, '8.1', 'Charging Process via Charging Point-1 (Type2): Connect the charging plug to the EV.', false, false),
  (29, 8, '8.2', 'Charging Process via Charging Point-1 (Type2): Charging Process auto starts/through HMI.', false, false),
  (30, 8, '8.3', 'Charging Process via Charging Point-1 (Type2): Stop the charging process via the Display Buttons (HMI) or Via the Electric Vehicle (EV)', false, false),
  (31, 9, '9.1', 'Charging Process via Charging Point-2 (Type2): Connect the charging plug to the EV.', false, false),
  (32, 9, '9.2', 'Charging Process via Charging Point-2 (Type2): Charging Process auto starts/through HMI.', false, false),
  (33, 9, '9.3', 'Charging Process via Charging Point-2 (Type2): Stop the charging process via HMI Display/EV', false, false),
  (34, 10, '10.1', 'Verify condition of critical spares (fuses, connectors, etc.) to minimize downtime during emergencies', false, false),
  (35, 11, '11.1', 'Confirm load breaker switch mechanism', false, false),
  (36, 11, '11.2', 'Check charger stability (bolts, anchor rods, tilting risk)', false, false),
  (37, 11, '11.3', 'Check ground area for drainage, flooding risk', false, false),
  (38, 12, '12.1', 'Measure voltage at terminals L1/L2/L3/N', false, false),
  (39, 13, '13.1', 'Structural & Mechanical Integrity: Verify cabinet door alignment and lock operation.', false, false),
  (40, 14, '14.1', 'EV Charger Top Light: Green = Ready to charge; Blue = Active charging', false, false),
  (41, 15, '15.1', 'Ensure charger is not exposed to direct heat sources', false, false),
  (42, 16, '16.1', 'Log in via WebUI (RJ45 service port)', false, false),
  (43, 16, '16.2', 'Clear fault logs from controller if necessary', false, false),
  (44, 16, '16.3', 'Check OCPP communication to backend / server', false, false),
  (45, 17, '17.1', 'Verify charger returns to READY state', false, false)
) AS x(pos, sec, code, prompt, safety, parts)
ON CONFLICT ("templateId", "itemCode") DO NOTHING;

-- SICHARGE D: 45 checks
INSERT INTO public.pm_checklist_items (
  "templateId", position, kind, "sectionNo", "itemCode", prompt, "allowedResults",
  "isSafetyCritical", "photoRequired", "noteLabel", "noteRequired", "tracksParts"
)
SELECT 'c0a1a0c0-5e1c-4a22-8000-0000000dc180'::uuid, x.pos, 'check', x.sec, x.code, x.prompt,
       ARRAY['pass', 'fail', 'na'], x.safety, x.photo, x.note_label, x.note_required, x.parts
FROM (VALUES
  (1, 1, '1.1', 'Check the exterior of the cabinet for visible damage, stickers or graffiti.', false, false, NULL::text, false, false),
  (2, 1, '1.2', 'Check the control panel (HMI) for visible damage.', false, false, NULL, false, false),
  (3, 1, '1.3', 'Check the charging cable and plug for moisture, dust, corrosion, demolition or wear.', false, false, NULL, false, false),
  (4, 1, '1.4', 'Check the AC charging socket for damage.', false, false, NULL, false, false),
  (5, 1, '1.5', 'Check the position of the charging plug in the plug holder.', false, false, NULL, false, false),
  (6, 1, '1.6', 'Check for material deposits, such as snow or accumulations of dirt, and remove if necessary.', false, false, NULL, false, false),
  (7, 1, '1.7', 'Check the display windows of meters.', false, false, NULL, false, false),
  (8, 1, '1.8', 'Check and note the colors of the LEDs in service mode.', false, false, 'LED colours in service mode', true, false),
  (9, 1, '1.9', 'Check the heating system.', false, false, NULL, false, false),
  (10, 2, '2.1', 'Check the emergency Stop button (NOT during charging process).', true, false, NULL, false, false),
  (11, 2, '2.2', 'Check whether an error message appears on the HMI and LED turn red after pressing the button.', false, false, NULL, false, false),
  (12, 2, '2.3', 'Observe if charger comes back to default state after button is released (LED white, then green).', false, false, NULL, false, false),
  (13, 3, '3.1', 'Open the door and check if any error message appears at HMI and LEDs are red.', false, false, NULL, false, false),
  (14, 3, '3.2', 'Check that the RCD trips by pushing the test button (RCD for AC charging needs the door contact switch to be closed to be energized and being able to trip).', false, false, NULL, false, false),
  (15, 3, '3.3', 'Press "Shutdown" on HMI and wait for the charging station to shut down.', false, false, NULL, false, false),
  (16, 3, '3.4', 'Establish the power-free state.', true, false, NULL, false, false),
  (17, 3, '3.5', 'Check the fans for any damages.', false, false, NULL, false, false),
  (18, 3, '3.6', 'Check the ventilation openings.', false, false, NULL, false, false),
  (19, 3, '3.7', 'Clean the grilles of fans and air intakes.', false, false, NULL, false, false),
  (20, 3, '3.8', 'Check all the filter mats and replace if dirty.', false, false, NULL, false, true),
  (21, 3, '3.9', 'Check the internal fans and clean them if necessary.', false, false, NULL, false, false),
  (22, 3, '3.10', 'Check the insulation of the fan cables for visible damage.', false, false, NULL, false, false),
  (23, 4, '4.1', 'Check the function of cabinet door (lubricate hinges if necessary).', false, false, NULL, false, false),
  (24, 4, '4.2', 'Check the door locks and hinges for ease of movement.', false, false, NULL, false, false),
  (25, 5, '5.1', 'Inspect the inside charger ceiling, doors, grating, and cable bushings.', false, false, NULL, false, false),
  (26, 6, '6.1', 'Make a visual inspection for any damages of all components.', false, false, NULL, false, false),
  (27, 7, '7.1', 'Clean the interior if necessary.', false, false, NULL, false, false),
  (28, 8, '8.1', 'Checking the safety signs.', false, false, NULL, false, false),
  (29, 8, '8.2', 'Are country-specific additional signs available?', false, false, NULL, false, false),
  (30, 8, '8.3', 'Is system documentation (circuit diagrams, product documentation, OEM documentation) available?', false, false, NULL, false, false),
  (31, 9, '9.1', 'Check the tightening torques (40 Nm) or mark on nut of the L1, L2, L3, N connections.', false, true, NULL, false, false),
  (32, 9, '9.2', 'Check the tightening torque (40 Nm) or mark on nut of the PE ground connections.', false, true, NULL, false, false),
  (33, 9, '9.3', 'Check the tightening torques (40 Nm) or mark on nut of the DC+ and DC- connections.', false, true, NULL, false, false),
  (34, 10, '10.1', 'Check the earthing straps on completeness, damage and tightness.', false, false, NULL, false, false),
  (35, 11, '11.1', 'Check the fill level of coolant', false, false, NULL, false, false),
  (36, 11, '11.2', 'Check for any leaks in the coolant circuit.', false, false, NULL, false, false),
  (37, 11, '11.3', 'Check tubes and connectors of the cooling unit.', false, false, NULL, false, false),
  (38, 12, '12.1', 'Perform and document the electrical safety measurements of electrical protective devices and earth resistance according to local regulations and standards.', false, false, NULL, false, false),
  (39, 13, '13.1', 'Check whether the cylinder fuses of the SPDs at the dispenser outlets are still intact.', false, false, NULL, false, false),
  (40, 14, '14.1', 'Check if LOGO! updates are available. Only install if customer has agreed in written form (unfortunately, this cannot be done via the general FW update path). For this purpose, a micro-SD card is needed.', false, false, 'Written approval reference, if an update was installed', false, false),
  (41, 15, '15.1', 'Check for smooth running of the AC locking motor (red lever) (-XD102).', false, false, NULL, false, false),
  (42, 16, '16.1', 'Close the door.', false, false, NULL, false, false),
  (43, 16, '16.2', 'Supply power to the charging station.', false, false, NULL, false, false),
  (44, 16, '16.3', 'Wait until charging station is ready (LEDs green).', false, false, NULL, false, false),
  (45, 17, '17.1', 'Check if FW updates are available in SCB. Only install if customer has agreed in written form.', false, false, 'Written approval reference, if an update was installed', false, false)
) AS x(pos, sec, code, prompt, safety, photo, note_label, note_required, parts)
ON CONFLICT ("templateId", "itemCode") DO NOTHING;

-- Voltage readings (both templates), recorded under item 12.
INSERT INTO public.pm_checklist_items (
  "templateId", position, kind, "sectionNo", "itemCode", prompt, "allowedResults",
  unit, "minValue", "maxValue", "isRequired", "photoOnFail", guidance
)
SELECT t.id, 100 + x.pos, 'reading', 12, x.code, x.prompt, ARRAY['pass', 'fail', 'na'],
       'V', x.min_v, x.max_v, x.required, false, x.guidance
FROM (VALUES
  ('c0a1a0c0-5e1c-4a22-8000-000000000a22'::uuid),
  ('c0a1a0c0-5e1c-4a22-8000-0000000dc180'::uuid)
) AS t(id)
CROSS JOIN (VALUES
  (1, '12.V1', 'Voltage L1–L2', 360::numeric, 440::numeric, true, 'Phase to phase. Default limits 400 V ±10%.'),
  (2, '12.V2', 'Voltage L2–L3', 360, 440, true, 'Phase to phase. Default limits 400 V ±10%.'),
  (3, '12.V3', 'Voltage L1–L3', 360, 440, true, 'Phase to phase. Default limits 400 V ±10%.'),
  (4, '12.V4', 'Voltage L1–N', 207, 253, true, 'Phase to neutral. Default limits 230 V ±10%.'),
  (5, '12.V5', 'Voltage L2–N', 207, 253, true, 'Phase to neutral. Default limits 230 V ±10%.'),
  (6, '12.V6', 'Voltage L3–N', 207, 253, true, 'Phase to neutral. Default limits 230 V ±10%.'),
  (7, '12.V7', 'Voltage N–PE', NULL, NULL, false, 'Neutral to earth. Optional; set a limit if the contract specifies one.')
) AS x(pos, code, prompt, min_v, max_v, required, guidance)
ON CONFLICT ("templateId", "itemCode") DO NOTHING;

NOTIFY pgrst, 'reload schema';
