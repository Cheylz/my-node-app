USE master;
GO

IF DB_ID(N'bbmo_01_23') IS NULL
    CREATE DATABASE bbmo_01_23 COLLATE Cyrillic_General_100_CI_AS;
GO

IF NOT EXISTS (SELECT 1 FROM sys.server_principals WHERE name = N'student')
    CREATE LOGIN student
        WITH PASSWORD = N'change_me',
             CHECK_POLICY = OFF,
             DEFAULT_DATABASE = bbmo_01_23;
ELSE
    ALTER LOGIN student WITH PASSWORD = N'change_me', CHECK_POLICY = OFF, DEFAULT_DATABASE = bbmo_01_23;
GO

USE bbmo_01_23;
GO

IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'student')
    CREATE USER student FOR LOGIN student;
GO

ALTER ROLE db_owner ADD MEMBER student;
GO

USE master;
GO

GRANT ALTER ANY CONNECTION TO student;
GO

