-- The MVP serves one school; the data model stays multi-school ready.
INSERT INTO school (name)
SELECT 'Muhsin Yazıcıoğlu İlkokulu'
WHERE NOT EXISTS (SELECT 1 FROM school);
