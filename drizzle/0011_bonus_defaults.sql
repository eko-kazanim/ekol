-- Starting bonus limits (FA 13.1 open decision); managers change them in Yönetim → Bonus ayarları.
INSERT INTO bonus_setting (school_id, max_per_request, max_per_student_year)
SELECT id, 10, 50 FROM school
ON CONFLICT DO NOTHING;
