
-- Initial database schema for Auto Matter
-- Creates the base tables before subsequent migrations.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Lessons table
CREATE TABLE IF NOT EXISTS public.lessons (
    id TEXT PRIMARY KEY,
    number INTEGER NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    series TEXT DEFAULT '',
    summary TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft',
    original_docx_url TEXT,
    original_file_name TEXT,
    file_size_bytes INTEGER DEFAULT 0,
    formatted_docx_url TEXT,
    pdf_url TEXT,
    format_status TEXT NOT NULL DEFAULT 'needs_transfer'
        CHECK (format_status IN ('formatted', 'needs_transfer')),
    latest_run_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Transfer runs table
CREATE TABLE IF NOT EXISTS public.transfer_runs (
    id TEXT PRIMARY KEY,
    lesson_id TEXT REFERENCES public.lessons(id) ON DELETE SET NULL,
    target_file TEXT NOT NULL,
    reference_template_id TEXT NOT NULL,
    reference_file_name TEXT,
    classifier TEXT NOT NULL DEFAULT 'gemini',
    status TEXT NOT NULL DEFAULT 'complete',
    stats JSONB NOT NULL DEFAULT '{}',
    warnings JSONB NOT NULL DEFAULT '[]',
    role_map JSONB NOT NULL DEFAULT '[]',
    duration_ms INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row Level Security
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transfer_runs ENABLE ROW LEVEL SECURITY;

-- Create policies only if they do not already exist.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'lessons'
          AND policyname = 'authenticated_all'
    ) THEN
        CREATE POLICY "authenticated_all"
        ON public.lessons
        FOR ALL TO authenticated
        USING (true)
        WITH CHECK (true);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'transfer_runs'
          AND policyname = 'authenticated_all'
    ) THEN
        CREATE POLICY "authenticated_all"
        ON public.transfer_runs
        FOR ALL TO authenticated
        USING (true)
        WITH CHECK (true);
    END IF;
END
$$;
