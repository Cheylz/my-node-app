IF OBJECT_ID(N'dbo.students', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.students (
        id INT IDENTITY(1,1) PRIMARY KEY,
        name NVARCHAR(100) NOT NULL,
        group_name NVARCHAR(20) NOT NULL,
        course INT NOT NULL,
        grade DECIMAL(3,2) NULL,
        created_at DATETIME2(0) NOT NULL DEFAULT SYSDATETIME()
    );
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'idx_students_group' AND object_id = OBJECT_ID(N'dbo.students'))
    CREATE INDEX idx_students_group ON dbo.students (group_name);
GO

