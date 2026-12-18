IF OBJECT_ID(N'dbo.student_groups', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.student_groups (
        id INT IDENTITY(1,1) PRIMARY KEY,
        name NVARCHAR(20) NOT NULL,
        curator NVARCHAR(100) NULL,
        created_at DATETIME2(0) NOT NULL DEFAULT SYSDATETIME(),
        CONSTRAINT uq_student_groups_name UNIQUE (name)
    );
END
GO

INSERT INTO dbo.student_groups (name, curator)
SELECT v.name, v.curator
FROM (VALUES
    (N'ББМО-01-23', N'Иванов И.И.'),
    (N'ББМО-02-23', N'Петрова А.С.'),
    (N'ББМО-03-23', N'Сидоров П.К.')
) AS v (name, curator)
WHERE NOT EXISTS (SELECT 1 FROM dbo.student_groups g WHERE g.name = v.name);
GO

INSERT INTO dbo.student_groups (name)
SELECT DISTINCT s.group_name
FROM dbo.students s
WHERE NOT EXISTS (SELECT 1 FROM dbo.student_groups g WHERE g.name = s.group_name);
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'fk_students_group' AND parent_object_id = OBJECT_ID(N'dbo.students'))
    ALTER TABLE dbo.students
        ADD CONSTRAINT fk_students_group FOREIGN KEY (group_name)
        REFERENCES dbo.student_groups (name) ON UPDATE CASCADE ON DELETE NO ACTION;
GO

