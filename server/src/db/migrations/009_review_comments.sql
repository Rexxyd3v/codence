ALTER TABLE change_drafts
  ADD COLUMN review_comments JSON NULL;

ALTER TABLE file_versions
  ADD COLUMN review_comments JSON NULL;
