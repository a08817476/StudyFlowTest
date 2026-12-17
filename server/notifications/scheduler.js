const cron = require("node-cron");
const { emitUserNotificationChanged } = require("./bus");

function getOffsets() {
  return [
    { hours: 72, label: "3 дня" },
    { hours: 24, label: "1 день" },
    { hours: 5, label: "5 часов" },
    { hours: 1, label: "1 час" },
  ];
}

async function generateDeadlineReminderNotifications({ pool, lookbackMinutes }) {
  const offsets = getOffsets();
  const valuesSql = offsets.map((_, i) => `($${i * 2 + 1}::int, $${i * 2 + 2}::text)`).join(", ");
  const params = offsets.flatMap((o) => [o.hours, o.label]);
  params.push(Math.max(Number(lookbackMinutes) || 180, 1));

  const insertRes = await pool.query(
    `
      WITH
        now_msk AS (SELECT timezone('Europe/Moscow', now()) AS now_ts),
        offsets(hours, label) AS (VALUES ${valuesSql}),
        base AS (
          SELECT
            ud.user_id,
            d.id AS deadline_id,
            d.title AS deadline_title,
            (
              d.date::timestamp
              + (
                CASE
                  WHEN NULLIF(d."time", '') IS NULL THEN time '23:59'
                  ELSE NULLIF(d."time", '')::time
                END
              )
            ) AS deadline_ts
          FROM public.user_deadlines ud
          JOIN public.deadlines d ON d.id = ud.deadline_id
          WHERE ud.completed = false
        ),
        candidates AS (
          SELECT
            b.user_id,
            b.deadline_id,
            b.deadline_title,
            b.deadline_ts,
            o.hours AS offset_hours,
            o.label AS offset_label,
            (b.deadline_ts - (o.hours || ' hours')::interval) AS send_time
          FROM base b
          CROSS JOIN offsets o
        )
      INSERT INTO public.notifications (user_id, deadline_id, type, message, status, send_time, created_at, dedupe_key, payload)
      SELECT
        c.user_id,
        c.deadline_id,
        'deadline_reminder',
        ('Дедлайн «' || c.deadline_title || '» через ' || c.offset_label),
        'unread',
        c.send_time,
        timezone('Europe/Moscow', now()),
        ('deadline:' || c.user_id || ':' || c.deadline_id || ':' || c.offset_hours),
        jsonb_build_object(
          'offset_hours', c.offset_hours,
          'deadline_ts', c.deadline_ts
        )
      FROM candidates c
      JOIN now_msk n ON true
      WHERE c.deadline_ts > n.now_ts
        AND c.send_time <= n.now_ts
        AND c.send_time >= (n.now_ts - ($${offsets.length * 2 + 1}::int || ' minutes')::interval)
      ON CONFLICT (dedupe_key) DO NOTHING
      RETURNING user_id
    `,
    params,
  );

  const affected = new Set((insertRes.rows || []).map((r) => r.user_id).filter(Boolean));
  affected.forEach((userId) => emitUserNotificationChanged(userId));
}

function startNotificationsScheduler({ pool, cronExpr = "*/5 * * * *", lookbackMinutes = 180 }) {
  if (!pool) throw new Error("pool is required");

  const task = cron.schedule(cronExpr, async () => {
    try {
      await generateDeadlineReminderNotifications({ pool, lookbackMinutes });
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error("[notifications] scheduler error:", err && err.message ? err.message : err);
    }
  });

  task.start();
  // Fire once on startup so you don't have to wait for the next cron tick.
  setTimeout(() => {
    generateDeadlineReminderNotifications({ pool, lookbackMinutes }).catch((err) => {
      // eslint-disable-next-line no-console
      console.error("[notifications] startup run error:", err && err.message ? err.message : err);
    });
  }, 0);
  // eslint-disable-next-line no-console
  console.log(`[notifications] scheduler started (cron=${cronExpr}).`);
  return task;
}

module.exports = {
  startNotificationsScheduler,
  generateDeadlineReminderNotifications,
};
