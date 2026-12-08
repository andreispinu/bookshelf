-- Web Push subscriptions: one row per browser/device that turned on push
-- notifications (Profile → Notifications). Written via /api/push/subscribe;
-- read by lib/push.ts (service role) to send pushes. Rows whose endpoint the
-- push service reports as gone (404/410) are deleted automatically.
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  endpoint     text        NOT NULL UNIQUE,
  keys         jsonb       NOT NULL,          -- { p256dh, auth }
  user_agent   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);

CREATE INDEX IF NOT EXISTS push_subscriptions_user_id_idx ON push_subscriptions (user_id);

ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "push_subscriptions: owner read" ON push_subscriptions;
CREATE POLICY "push_subscriptions: owner read" ON push_subscriptions
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "push_subscriptions: owner insert" ON push_subscriptions;
CREATE POLICY "push_subscriptions: owner insert" ON push_subscriptions
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "push_subscriptions: owner delete" ON push_subscriptions;
CREATE POLICY "push_subscriptions: owner delete" ON push_subscriptions
  FOR DELETE USING (auth.uid() = user_id);
