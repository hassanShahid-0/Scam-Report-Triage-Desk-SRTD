--
-- PostgreSQL database dump
--

\restrict XzIhSJEiqeXCaO2pg1lBMgm8Gs8sLkh3DTXy4bwDSEG1knyjEgGDMjA3DhV5yBK

-- Dumped from database version 19.0
-- Dumped by pg_dump version 19.0

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: pg_trgm; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;


--
-- Name: EXTENSION pg_trgm; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pg_trgm IS 'text similarity measurement and index searching based on trigrams';


--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;


--
-- Name: EXTENSION pgcrypto; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pgcrypto IS 'cryptographic functions';


--
-- Name: action_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.action_status_enum AS ENUM (
    'PENDING',
    'DONE'
);


--
-- Name: action_type_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.action_type_enum AS ENUM (
    'ACCOUNT_FREEZE_REQUESTED',
    'ESCALATED_TO_POLICE',
    'ESCALATED_TO_BANK',
    'PLATFORM_TAKEDOWN_REQUESTED',
    'VICTIM_CONTACTED',
    'ADVISORY_ISSUED'
);


--
-- Name: assignment_type_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.assignment_type_enum AS ENUM (
    'AUTOMATIC',
    'MANUAL',
    'REASSIGNMENT'
);


--
-- Name: audit_action_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.audit_action_enum AS ENUM (
    'CREATE',
    'UPDATE',
    'DELETE'
);


--
-- Name: case_severity_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.case_severity_enum AS ENUM (
    'LOW',
    'MEDIUM',
    'HIGH',
    'CRITICAL'
);


--
-- Name: case_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.case_status_enum AS ENUM (
    'OPEN',
    'INVESTIGATING',
    'ESCALATED',
    'RESOLVED',
    'CLOSED'
);


--
-- Name: contact_method_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.contact_method_enum AS ENUM (
    'CALL',
    'SMS',
    'WHATSAPP',
    'EMAIL',
    'SOCIAL',
    'WEBSITE',
    'OTHER'
);


--
-- Name: indicator_type_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.indicator_type_enum AS ENUM (
    'PHONE',
    'BANK_ACCOUNT',
    'WALLET',
    'URL',
    'EMAIL',
    'SOCIAL_HANDLE'
);


--
-- Name: match_level_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.match_level_enum AS ENUM (
    'HIGH',
    'MEDIUM',
    'NONE'
);


--
-- Name: membership_role_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.membership_role_enum AS ENUM (
    'OFFICER',
    'HEAD'
);


--
-- Name: report_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.report_status_enum AS ENUM (
    'SUBMITTED',
    'UNDER_REVIEW',
    'LINKED',
    'CLOSED',
    'REJECTED'
);


--
-- Name: risk_level_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.risk_level_enum AS ENUM (
    'LOW',
    'MEDIUM',
    'HIGH'
);


--
-- Name: user_role_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.user_role_enum AS ENUM (
    'REPORTER',
    'OFFICER',
    'HEAD',
    'ADMIN'
);


--
-- Name: audit_logs_append_only(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.audit_logs_append_only() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
      BEGIN
        IF TG_OP = 'UPDATE'
           AND NEW."actorId" IS NULL AND OLD."actorId" IS NOT NULL
           AND (to_jsonb(NEW) - 'actorId') = (to_jsonb(OLD) - 'actorId') THEN
          RETURN NEW;
        END IF;
        RAISE EXCEPTION 'audit_logs is append-only (% is not allowed)', TG_OP;
      END;
      $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: actions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.actions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "caseId" uuid NOT NULL,
    type public.action_type_enum NOT NULL,
    status public.action_status_enum DEFAULT 'PENDING'::public.action_status_enum NOT NULL,
    note text NOT NULL,
    "visibleToReporter" boolean DEFAULT false NOT NULL,
    "performedById" uuid NOT NULL,
    "completedAt" timestamp with time zone
);


--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "actorId" uuid,
    "actorRole" character varying(20),
    action public.audit_action_enum NOT NULL,
    "entityType" character varying(40) NOT NULL,
    "entityId" uuid NOT NULL,
    summary text NOT NULL,
    changes jsonb,
    "createdAt" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    "departmentId" uuid
);


--
-- Name: case_ref_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.case_ref_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: case_status_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.case_status_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "caseId" uuid NOT NULL,
    "previousStatus" public.case_status_enum,
    "newStatus" public.case_status_enum NOT NULL,
    "changedById" uuid,
    "createdAt" timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: cases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cases (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "caseNumber" character varying(20) NOT NULL,
    title character varying(150) NOT NULL,
    summary text,
    severity public.case_severity_enum DEFAULT 'MEDIUM'::public.case_severity_enum NOT NULL,
    status public.case_status_enum DEFAULT 'OPEN'::public.case_status_enum NOT NULL,
    "assignedOfficerId" uuid NOT NULL,
    "createdById" uuid NOT NULL,
    "departmentId" uuid NOT NULL,
    "resolvedAt" timestamp with time zone,
    "closedAt" timestamp with time zone
);


--
-- Name: department_memberships; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.department_memberships (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "userId" uuid NOT NULL,
    "departmentId" uuid NOT NULL,
    "membershipRole" public.membership_role_enum NOT NULL,
    "isActive" boolean DEFAULT true NOT NULL
);


--
-- Name: departments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.departments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    name character varying(100) NOT NULL,
    description text,
    "isActive" boolean DEFAULT true NOT NULL,
    "isDefault" boolean DEFAULT false NOT NULL,
    "isOther" boolean DEFAULT false NOT NULL,
    CONSTRAINT "CHK_departments_default_or_other" CHECK ((NOT ("isDefault" AND "isOther")))
);


--
-- Name: evidence; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.evidence (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "reportId" uuid NOT NULL,
    "uploadedById" uuid NOT NULL,
    "originalName" character varying(255) NOT NULL,
    "storedName" character varying(255) NOT NULL,
    url character varying(500),
    "mimeType" character varying(100) NOT NULL,
    "sizeBytes" integer NOT NULL
);


--
-- Name: indicators; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.indicators (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    type public.indicator_type_enum NOT NULL,
    "normalizedValue" character varying(255) NOT NULL,
    "maskedValue" character varying(255) NOT NULL,
    "riskLevel" public.risk_level_enum
);


--
-- Name: internal_notes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.internal_notes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "reportId" uuid,
    "caseId" uuid,
    "authorId" uuid,
    body text NOT NULL,
    "createdAt" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT "CHK_internal_notes_owner" CHECK ((("reportId" IS NULL) <> ("caseId" IS NULL)))
);


--
-- Name: migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.migrations (
    id integer NOT NULL,
    "timestamp" bigint NOT NULL,
    name character varying NOT NULL
);


--
-- Name: migrations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.migrations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: migrations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.migrations_id_seq OWNED BY public.migrations.id;


--
-- Name: report_assignments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.report_assignments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "reportId" uuid NOT NULL,
    "assignedOfficerId" uuid NOT NULL,
    "departmentId" uuid NOT NULL,
    "assignedById" uuid,
    "assignmentType" public.assignment_type_enum NOT NULL,
    "assignmentReason" text,
    "assignedAt" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    "endedAt" timestamp with time zone,
    CONSTRAINT "CHK_report_assignments_period" CHECK ((("endedAt" IS NULL) OR ("endedAt" >= "assignedAt")))
);


--
-- Name: report_indicators; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.report_indicators (
    "reportId" uuid NOT NULL,
    "indicatorId" uuid NOT NULL
);


--
-- Name: report_ref_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.report_ref_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: report_status_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.report_status_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "reportId" uuid NOT NULL,
    "previousStatus" public.report_status_enum,
    "newStatus" public.report_status_enum NOT NULL,
    "changedById" uuid,
    reason text,
    "createdAt" timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "referenceNo" character varying(20) NOT NULL,
    "reporterId" uuid NOT NULL,
    "scamTypeId" uuid NOT NULL,
    title character varying(120) NOT NULL,
    description text NOT NULL,
    "incidentDate" date NOT NULL,
    "contactMethod" public.contact_method_enum NOT NULL,
    "amountLost" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    status public.report_status_enum DEFAULT 'SUBMITTED'::public.report_status_enum NOT NULL,
    flagged boolean DEFAULT false NOT NULL,
    "matchScore" integer DEFAULT 0 NOT NULL,
    "suggestedCaseId" uuid,
    "caseId" uuid,
    "statusReason" text,
    "deletedAt" timestamp with time zone,
    "departmentId" uuid NOT NULL,
    "assignedOfficerId" uuid,
    "assignedAt" timestamp with time zone,
    "resolvedAt" timestamp with time zone,
    "matchLevel" public.match_level_enum DEFAULT 'NONE'::public.match_level_enum NOT NULL,
    "staffRouted" boolean DEFAULT false NOT NULL,
    "escalatedAt" timestamp with time zone,
    "escalationReason" text,
    "headReviewAt" timestamp with time zone,
    "headReviewReason" text,
    CONSTRAINT "CHK_reports_amount_lost" CHECK (("amountLost" >= (0)::numeric)),
    CONSTRAINT "CHK_reports_assignment" CHECK ((("assignedOfficerId" IS NULL) = ("assignedAt" IS NULL))),
    CONSTRAINT "CHK_reports_escalation" CHECK ((("escalatedAt" IS NULL) = ("escalationReason" IS NULL))),
    CONSTRAINT "CHK_reports_head_review" CHECK ((("headReviewAt" IS NULL) = ("headReviewReason" IS NULL))),
    CONSTRAINT "CHK_reports_match_score" CHECK ((("matchScore" >= 0) AND ("matchScore" <= 100)))
);


--
-- Name: scam_types; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.scam_types (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    name character varying(80) NOT NULL,
    description text,
    "riskLevel" public.risk_level_enum DEFAULT 'MEDIUM'::public.risk_level_enum NOT NULL,
    "isActive" boolean DEFAULT true NOT NULL,
    "departmentId" uuid
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "fullName" character varying(100) NOT NULL,
    email character varying(160) NOT NULL,
    "passwordHash" character varying NOT NULL,
    role public.user_role_enum DEFAULT 'REPORTER'::public.user_role_enum NOT NULL,
    "tokenVersion" integer DEFAULT 0 NOT NULL,
    "isActive" boolean DEFAULT true NOT NULL
);


--
-- Name: migrations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.migrations ALTER COLUMN id SET DEFAULT nextval('public.migrations_id_seq'::regclass);


--
-- Name: audit_logs PK_1bb179d048bbc581caa3b013439; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT "PK_1bb179d048bbc581caa3b013439" PRIMARY KEY (id);


--
-- Name: cases PK_264acb3048c240fb89aa34626db; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cases
    ADD CONSTRAINT "PK_264acb3048c240fb89aa34626db" PRIMARY KEY (id);


--
-- Name: report_indicators PK_6cc927ddd8a6b6d18c4f8c0b71e; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_indicators
    ADD CONSTRAINT "PK_6cc927ddd8a6b6d18c4f8c0b71e" PRIMARY KEY ("reportId", "indicatorId");


--
-- Name: department_memberships PK_6d48f9fc83ce3fccdfb04c1b5de; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.department_memberships
    ADD CONSTRAINT "PK_6d48f9fc83ce3fccdfb04c1b5de" PRIMARY KEY (id);


--
-- Name: indicators PK_6e24383c110600564187e92042e; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.indicators
    ADD CONSTRAINT "PK_6e24383c110600564187e92042e" PRIMARY KEY (id);


--
-- Name: actions PK_7bfb822f56be449c0b8adbf83cf; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.actions
    ADD CONSTRAINT "PK_7bfb822f56be449c0b8adbf83cf" PRIMARY KEY (id);


--
-- Name: departments PK_839517a681a86bb84cbcc6a1e9d; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT "PK_839517a681a86bb84cbcc6a1e9d" PRIMARY KEY (id);


--
-- Name: scam_types PK_84b089ef4a2793e9f631edb76c4; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scam_types
    ADD CONSTRAINT "PK_84b089ef4a2793e9f631edb76c4" PRIMARY KEY (id);


--
-- Name: migrations PK_8c82d7f526340ab734260ea46be; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.migrations
    ADD CONSTRAINT "PK_8c82d7f526340ab734260ea46be" PRIMARY KEY (id);


--
-- Name: users PK_a3ffb1c0c8416b9fc6f907b7433; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY (id);


--
-- Name: evidence PK_b864cb5d49854f89917fc0b44b9; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evidence
    ADD CONSTRAINT "PK_b864cb5d49854f89917fc0b44b9" PRIMARY KEY (id);


--
-- Name: case_status_history PK_c24330886e348483361ab1edf3a; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.case_status_history
    ADD CONSTRAINT "PK_c24330886e348483361ab1edf3a" PRIMARY KEY (id);


--
-- Name: report_assignments PK_c4b7c8c7584df72048dd794ddbe; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_assignments
    ADD CONSTRAINT "PK_c4b7c8c7584df72048dd794ddbe" PRIMARY KEY (id);


--
-- Name: reports PK_d9013193989303580053c0b5ef6; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reports
    ADD CONSTRAINT "PK_d9013193989303580053c0b5ef6" PRIMARY KEY (id);


--
-- Name: report_status_history PK_e9ad2befdc991a63bc35bfe0390; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_status_history
    ADD CONSTRAINT "PK_e9ad2befdc991a63bc35bfe0390" PRIMARY KEY (id);


--
-- Name: internal_notes PK_internal_notes; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.internal_notes
    ADD CONSTRAINT "PK_internal_notes" PRIMARY KEY (id);


--
-- Name: department_memberships UQ_department_memberships_user_department; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.department_memberships
    ADD CONSTRAINT "UQ_department_memberships_user_department" UNIQUE ("userId", "departmentId");


--
-- Name: indicators UQ_indicators_type_value; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.indicators
    ADD CONSTRAINT "UQ_indicators_type_value" UNIQUE (type, "normalizedValue");


--
-- Name: IDX_4170db452a1b72713977a8211a; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_4170db452a1b72713977a8211a" ON public.report_indicators USING btree ("indicatorId");


--
-- Name: IDX_8203a42c927ee406e0f4767178; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_8203a42c927ee406e0f4767178" ON public.report_indicators USING btree ("reportId");


--
-- Name: IDX_actions_case_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_actions_case_id" ON public.actions USING btree ("caseId");


--
-- Name: IDX_audit_logs_actor_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_audit_logs_actor_id" ON public.audit_logs USING btree ("actorId");


--
-- Name: IDX_audit_logs_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_audit_logs_created_at" ON public.audit_logs USING btree ("createdAt");


--
-- Name: IDX_audit_logs_department; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_audit_logs_department" ON public.audit_logs USING btree ("departmentId", "createdAt");


--
-- Name: IDX_audit_logs_entity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_audit_logs_entity" ON public.audit_logs USING btree ("entityType", "entityId");


--
-- Name: IDX_case_status_history_case; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_case_status_history_case" ON public.case_status_history USING btree ("caseId", "createdAt");


--
-- Name: IDX_cases_assigned_officer_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_cases_assigned_officer_id" ON public.cases USING btree ("assignedOfficerId");


--
-- Name: IDX_cases_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_cases_created_at" ON public.cases USING btree ("createdAt");


--
-- Name: IDX_cases_department_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_cases_department_status" ON public.cases USING btree ("departmentId", status);


--
-- Name: IDX_cases_resolved_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_cases_resolved_at" ON public.cases USING btree ("resolvedAt");


--
-- Name: IDX_cases_severity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_cases_severity" ON public.cases USING btree (severity);


--
-- Name: IDX_cases_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_cases_status" ON public.cases USING btree (status);


--
-- Name: IDX_department_memberships_department_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_department_memberships_department_id" ON public.department_memberships USING btree ("departmentId");


--
-- Name: IDX_evidence_report_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_evidence_report_id" ON public.evidence USING btree ("reportId");


--
-- Name: IDX_indicators_normalized_value; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_indicators_normalized_value" ON public.indicators USING btree ("normalizedValue");


--
-- Name: IDX_internal_notes_case; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_internal_notes_case" ON public.internal_notes USING btree ("caseId", "createdAt");


--
-- Name: IDX_internal_notes_report; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_internal_notes_report" ON public.internal_notes USING btree ("reportId", "createdAt");


--
-- Name: IDX_report_assignments_officer_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_report_assignments_officer_id" ON public.report_assignments USING btree ("assignedOfficerId");


--
-- Name: IDX_report_assignments_report; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_report_assignments_report" ON public.report_assignments USING btree ("reportId", "assignedAt");


--
-- Name: IDX_report_status_history_report; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_report_status_history_report" ON public.report_status_history USING btree ("reportId", "createdAt");


--
-- Name: IDX_reports_assigned_officer_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_reports_assigned_officer_id" ON public.reports USING btree ("assignedOfficerId");


--
-- Name: IDX_reports_case_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_reports_case_id" ON public.reports USING btree ("caseId");


--
-- Name: IDX_reports_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_reports_created_at" ON public.reports USING btree ("createdAt");


--
-- Name: IDX_reports_department_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_reports_department_status" ON public.reports USING btree ("departmentId", status);


--
-- Name: IDX_reports_reporter_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_reports_reporter_id" ON public.reports USING btree ("reporterId");


--
-- Name: IDX_reports_resolved_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_reports_resolved_at" ON public.reports USING btree ("resolvedAt");


--
-- Name: IDX_reports_scam_type_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_reports_scam_type_id" ON public.reports USING btree ("scamTypeId");


--
-- Name: IDX_reports_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_reports_status" ON public.reports USING btree (status);


--
-- Name: IDX_users_role; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_users_role" ON public.users USING btree (role);


--
-- Name: UQ_cases_case_number; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_cases_case_number" ON public.cases USING btree ("caseNumber");


--
-- Name: UQ_departments_default; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_departments_default" ON public.departments USING btree ("isDefault") WHERE "isDefault";


--
-- Name: UQ_departments_name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_departments_name" ON public.departments USING btree (name);


--
-- Name: UQ_departments_other; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_departments_other" ON public.departments USING btree ("isOther") WHERE "isOther";


--
-- Name: UQ_report_assignments_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_report_assignments_active" ON public.report_assignments USING btree ("reportId") WHERE ("endedAt" IS NULL);


--
-- Name: UQ_reports_reference_no; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_reports_reference_no" ON public.reports USING btree ("referenceNo");


--
-- Name: UQ_scam_types_name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_scam_types_name" ON public.scam_types USING btree (name);


--
-- Name: UQ_users_email; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_users_email" ON public.users USING btree (email);


--
-- Name: audit_logs trg_audit_logs_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_audit_logs_append_only BEFORE DELETE OR UPDATE ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION public.audit_logs_append_only();


--
-- Name: case_status_history FK_0611326bfec5009fc5110ca44a7; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.case_status_history
    ADD CONSTRAINT "FK_0611326bfec5009fc5110ca44a7" FOREIGN KEY ("changedById") REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: cases FK_0d1c615bbc30ed0e0e5dadc3eb9; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cases
    ADD CONSTRAINT "FK_0d1c615bbc30ed0e0e5dadc3eb9" FOREIGN KEY ("departmentId") REFERENCES public.departments(id) ON DELETE RESTRICT;


--
-- Name: report_status_history FK_0dba42eeacad2b86c99fd7ce78d; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_status_history
    ADD CONSTRAINT "FK_0dba42eeacad2b86c99fd7ce78d" FOREIGN KEY ("changedById") REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: actions FK_10a55e4fa2eb7d7fd0baad0e7ac; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.actions
    ADD CONSTRAINT "FK_10a55e4fa2eb7d7fd0baad0e7ac" FOREIGN KEY ("performedById") REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: actions FK_1384688ce94e4402fad74db7dd1; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.actions
    ADD CONSTRAINT "FK_1384688ce94e4402fad74db7dd1" FOREIGN KEY ("caseId") REFERENCES public.cases(id) ON DELETE RESTRICT;


--
-- Name: case_status_history FK_1ac0f4518c04bb24c7603ab64d4; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.case_status_history
    ADD CONSTRAINT "FK_1ac0f4518c04bb24c7603ab64d4" FOREIGN KEY ("caseId") REFERENCES public.cases(id) ON DELETE CASCADE;


--
-- Name: report_assignments FK_229a77b083e3c81599e6077f9a4; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_assignments
    ADD CONSTRAINT "FK_229a77b083e3c81599e6077f9a4" FOREIGN KEY ("reportId") REFERENCES public.reports(id) ON DELETE CASCADE;


--
-- Name: report_assignments FK_2d9c3dfa913c167e06e003698c2; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_assignments
    ADD CONSTRAINT "FK_2d9c3dfa913c167e06e003698c2" FOREIGN KEY ("assignedOfficerId") REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: audit_logs FK_2dc33f7f3c22e2e7badafca1d12; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT "FK_2dc33f7f3c22e2e7badafca1d12" FOREIGN KEY ("actorId") REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: reports FK_3aa1410a5971a51d0cfdb00544b; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reports
    ADD CONSTRAINT "FK_3aa1410a5971a51d0cfdb00544b" FOREIGN KEY ("assignedOfficerId") REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: department_memberships FK_3fd98b2cebe8f1e9405f5368571; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.department_memberships
    ADD CONSTRAINT "FK_3fd98b2cebe8f1e9405f5368571" FOREIGN KEY ("userId") REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: report_indicators FK_4170db452a1b72713977a8211a5; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_indicators
    ADD CONSTRAINT "FK_4170db452a1b72713977a8211a5" FOREIGN KEY ("indicatorId") REFERENCES public.indicators(id);


--
-- Name: reports FK_4353be8309ce86650def2f8572d; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reports
    ADD CONSTRAINT "FK_4353be8309ce86650def2f8572d" FOREIGN KEY ("reporterId") REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: cases FK_5983985ad937d07488a0445cf04; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cases
    ADD CONSTRAINT "FK_5983985ad937d07488a0445cf04" FOREIGN KEY ("createdById") REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: cases FK_5a218071835a066f9262b77212d; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cases
    ADD CONSTRAINT "FK_5a218071835a066f9262b77212d" FOREIGN KEY ("assignedOfficerId") REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: evidence FK_6d74345ffc9c4a862415fb8b386; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evidence
    ADD CONSTRAINT "FK_6d74345ffc9c4a862415fb8b386" FOREIGN KEY ("reportId") REFERENCES public.reports(id) ON DELETE CASCADE;


--
-- Name: scam_types FK_75b2f46f6cedddfb401959cb5b2; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scam_types
    ADD CONSTRAINT "FK_75b2f46f6cedddfb401959cb5b2" FOREIGN KEY ("departmentId") REFERENCES public.departments(id) ON DELETE RESTRICT;


--
-- Name: report_indicators FK_8203a42c927ee406e0f47671785; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_indicators
    ADD CONSTRAINT "FK_8203a42c927ee406e0f47671785" FOREIGN KEY ("reportId") REFERENCES public.reports(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: department_memberships FK_8f71c810b66c1a1455c391bf802; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.department_memberships
    ADD CONSTRAINT "FK_8f71c810b66c1a1455c391bf802" FOREIGN KEY ("departmentId") REFERENCES public.departments(id) ON DELETE RESTRICT;


--
-- Name: report_assignments FK_afc84f03f44e79300e3612784e3; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_assignments
    ADD CONSTRAINT "FK_afc84f03f44e79300e3612784e3" FOREIGN KEY ("departmentId") REFERENCES public.departments(id) ON DELETE RESTRICT;


--
-- Name: reports FK_c51afc98fddeffa6e08f963d8d4; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reports
    ADD CONSTRAINT "FK_c51afc98fddeffa6e08f963d8d4" FOREIGN KEY ("suggestedCaseId") REFERENCES public.cases(id) ON DELETE SET NULL;


--
-- Name: reports FK_c968136539d00a79a03b9a49f2d; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reports
    ADD CONSTRAINT "FK_c968136539d00a79a03b9a49f2d" FOREIGN KEY ("departmentId") REFERENCES public.departments(id) ON DELETE RESTRICT;


--
-- Name: reports FK_d40a9940d43edfc25300dd70f01; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reports
    ADD CONSTRAINT "FK_d40a9940d43edfc25300dd70f01" FOREIGN KEY ("scamTypeId") REFERENCES public.scam_types(id) ON DELETE RESTRICT;


--
-- Name: evidence FK_d4e8f68b3d968ae779f99df7b58; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evidence
    ADD CONSTRAINT "FK_d4e8f68b3d968ae779f99df7b58" FOREIGN KEY ("uploadedById") REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: report_assignments FK_d53fdfefae83f86a7e830c06d37; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_assignments
    ADD CONSTRAINT "FK_d53fdfefae83f86a7e830c06d37" FOREIGN KEY ("assignedById") REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: reports FK_e5e37e02fed27b7b0821af71681; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reports
    ADD CONSTRAINT "FK_e5e37e02fed27b7b0821af71681" FOREIGN KEY ("caseId") REFERENCES public.cases(id) ON DELETE SET NULL;


--
-- Name: report_status_history FK_e8935eeddc85478a185ae255c27; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_status_history
    ADD CONSTRAINT "FK_e8935eeddc85478a185ae255c27" FOREIGN KEY ("reportId") REFERENCES public.reports(id) ON DELETE CASCADE;


--
-- Name: internal_notes FK_internal_notes_author; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.internal_notes
    ADD CONSTRAINT "FK_internal_notes_author" FOREIGN KEY ("authorId") REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: internal_notes FK_internal_notes_case; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.internal_notes
    ADD CONSTRAINT "FK_internal_notes_case" FOREIGN KEY ("caseId") REFERENCES public.cases(id) ON DELETE CASCADE;


--
-- Name: internal_notes FK_internal_notes_report; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.internal_notes
    ADD CONSTRAINT "FK_internal_notes_report" FOREIGN KEY ("reportId") REFERENCES public.reports(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict XzIhSJEiqeXCaO2pg1lBMgm8Gs8sLkh3DTXy4bwDSEG1knyjEgGDMjA3DhV5yBK

