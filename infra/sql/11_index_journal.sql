-- A5 : consultation des journaux d'accès par période (GET /api/admin/journaux, export CSV, statistiques).
CREATE INDEX IF NOT EXISTS idx_journal_date ON journal_acces (date_heure DESC);
