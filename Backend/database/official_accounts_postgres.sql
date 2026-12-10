

INSERT INTO dbo.accounts (id_number, full_name, email, phone, password_hash, account_role)
SELECT s.id_number, s.full_name, s.email, s.phone, s.password_hash, s.account_role
FROM (VALUES
    ('7241018', 'Clinic Administrator', '7241018@smartclinic.local', '09000000001', '$2b$12$79cS8A1/BL1zrf1ZmEpF0Ol8yvQ8kP5y79bktgi1oTgl76sK4w.9.', 'admin'),
    ('7240973', 'Clinic Secretary',     '7240973@smartclinic.local', '09000000002', '$2b$12$sgQBt6knKMp/ZsXl4uUkbeFbsK.UGEPKQJ/jUxE8XICwhBf/rCmJm',  'secretary'),
    ('7241023', 'Clinic Nurse',         '7241023@smartclinic.local', '09000000003', '$2b$12$Z8mH6zl68BnWB2abTgIwJuF4Kw81lR3jm5sc9fkfKkl0PtSKxRARK', 'nurse'),
    ('7240974', 'Clinic Doctor',        '7240974@smartclinic.local', '09000000004', '$2b$12$X2EK3poMhz4x1Jgcz0VqS.ZOi1QV8CReYh.Dghpn4R2BSTCXnZjCO', 'doctor')
) AS s (id_number, full_name, email, phone, password_hash, account_role)
WHERE NOT EXISTS (SELECT 1 FROM dbo.accounts AS a WHERE a.id_number = s.id_number);

SELECT id_number, full_name, email, phone, account_role, is_active
FROM dbo.accounts
WHERE id_number IN ('7241018', '7240973', '7241023', '7240974')
ORDER BY account_role;
