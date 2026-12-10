-- Runs once, when TiDB starts with an empty data folder.
-- Development credentials only: they match the TiDB values in .env.example.
CREATE DATABASE IF NOT EXISTS solvefirst;
CREATE USER IF NOT EXISTS 'solvefirst'@'%' IDENTIFIED BY 'solvefirst';
GRANT ALL PRIVILEGES ON solvefirst.* TO 'solvefirst'@'%';
