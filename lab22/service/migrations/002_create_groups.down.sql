IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'fk_students_group' AND parent_object_id = OBJECT_ID(N'dbo.students'))
    ALTER TABLE dbo.students DROP CONSTRAINT fk_students_group;
GO

IF OBJECT_ID(N'dbo.student_groups', N'U') IS NOT NULL DROP TABLE dbo.student_groups;
GO

