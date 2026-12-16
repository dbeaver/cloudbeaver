INSERT INTO {table_prefix}CB_AUTH_PERMISSIONS (SUBJECT_ID, PERMISSION_ID, GRANT_TIME, GRANTED_BY)
SELECT t.TEAM_ID, 'permission.connection.metadata.read', CURRENT_TIMESTAMP, 'initial-data-configuration'
FROM {table_prefix}CB_TEAM t
WHERE t.TEAM_ID IN ('{default_user_team}', '{default_anonymous_user_team}')
  AND NOT EXISTS (SELECT 1 FROM {table_prefix}CB_AUTH_PERMISSIONS p
                  WHERE p.SUBJECT_ID = t.TEAM_ID AND p.PERMISSION_ID = 'permission.connection.metadata.read');
