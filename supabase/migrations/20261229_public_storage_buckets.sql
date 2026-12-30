
-- Create public Storage buckets for Auto Matter.
-- Anyone with a file URL can download its contents.
-- Uploading, listing, updating, and deleting still require authorization.

INSERT INTO storage.buckets (id, name, public)
VALUES
    ('pdfs', 'pdfs', true),
    ('docx', 'docx', true)
ON CONFLICT (id)
DO UPDATE SET
    public = EXCLUDED.public;
