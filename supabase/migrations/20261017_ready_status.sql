-- Migration: Allow 'ready' in lessons.status check constraint
ALTER TABLE lessons DROP CONSTRAINT IF EXISTS lessons_status_check;
ALTER TABLE lessons ADD CONSTRAINT lessons_status_check CHECK (status IN ('draft', 'ready', 'published'));

