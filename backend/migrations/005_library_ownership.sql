BEGIN;

ALTER TABLE library_materials
    ADD COLUMN IF NOT EXISTS owner_id TEXT;

UPDATE library_materials
SET owner_id = 'teacher-demo'
WHERE owner_id IS NULL OR owner_id = '';

ALTER TABLE library_materials
    ALTER COLUMN owner_id SET DEFAULT 'teacher-demo',
    ALTER COLUMN owner_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS ix_library_materials_owner_id
    ON library_materials (owner_id);

ALTER TABLE cabinet_files
    ADD COLUMN IF NOT EXISTS owner_id TEXT;

UPDATE cabinet_files
SET owner_id = 'teacher-demo'
WHERE owner_id IS NULL OR owner_id = '';

ALTER TABLE cabinet_files
    ALTER COLUMN owner_id SET DEFAULT 'teacher-demo',
    ALTER COLUMN owner_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS ix_cabinet_files_owner_id
    ON cabinet_files (owner_id);

COMMIT;
