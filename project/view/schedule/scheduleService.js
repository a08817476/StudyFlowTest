// ============================================================================
// ФАЙЛ: Сохранение расписания в базу данных
// Здесь данные, полученные из API ВУЗа, преобразуются и записываются в БД.
// ============================================================================

const pool = require("../../server/db");

function normalizeLessonNumber(lesson, lessonIndex) {
    const directCandidates = [
        lesson?.number,
        lesson?.lessonNumber,
        lesson?.order,
        lesson?.index,
    ];

    for (const candidate of directCandidates) {
        const parsed = Number(candidate);
        if (Number.isInteger(parsed) && parsed > 0) {
            return parsed;
        }
    }

    const textCandidates = [lesson?.originalTimeTitle, lesson?.timeRange];
    for (const text of textCandidates) {
        const match = String(text || "").match(/\d+/);
        if (!match) continue;
        const parsed = Number(match[0]);
        if (Number.isInteger(parsed) && parsed > 0) {
            return parsed;
        }
    }

    // Fallback: порядок в массиве уроков текущего дня (1..N).
    return lessonIndex + 1;
}

// БЛОК: Сохранение расписания конкретной группы в таблицы базы данных.
async function saveToDB(data, groupName) {
    if (!groupName) {
        console.error("❌ Ошибка: groupName не передан в saveToDB");
        return;
    }

    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        await client.query("DELETE FROM schedule WHERE group_name = $1", [groupName]);

        const now = new Date();
        const currentYear = now.getFullYear();
        const semStart = new Date(currentYear, 1, 1);
        const semEnd = new Date(currentYear, 7, 31);

        const items = data.items || [];

        for (const item of items) {
            if (!item.days) continue;

            for (const day of item.days) {
                if (!day.lessons) continue;

                for (const [lessonIndex, lesson] of day.lessons.entries()) {
                    const startAt = new Date(lesson.startAt);
                    const endAt = new Date(lesson.endAt);
                    const lessonNumber = normalizeLessonNumber(lesson, lessonIndex);

                    if (startAt < semStart || startAt > semEnd) continue;
                    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) continue;

                    const dayDate = startAt.toISOString().split("T")[0];
                    const weekNumber = day.info.weekNumber;

                    await client.query(`
                        INSERT INTO schedule (
                          week_number, day_date, day_type, lesson_number, training_id,
                          lesson_name, start_at, end_at, time_range, original_time_title,
                          parity, lesson_type, is_stream, duration_pairs, duration_minutes,
                          is_division, teacher_name, teacher_id, auditory_name, is_distant,
                          is_short, is_lecture, sub_info, group_name
                        )
                        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)
                    `, [
                        weekNumber,
                        dayDate,
                        day.info.type,
                        lessonNumber,
                        lesson.trainingId || null,
                        lesson.lessonName || null,
                        startAt,
                        endAt,
                        lesson.timeRange || null,
                        lesson.originalTimeTitle || null,
                        lesson.parity ?? null,
                        lesson.type ?? null,
                        lesson.isStream ?? false,
                        lesson.duration ?? 1,
                        lesson.durationMinutes ?? null,
                        lesson.isDivision ?? false,
                        lesson.teacherName ?? null,
                        lesson.teacherId ?? null,
                        lesson.auditoryName ?? null,
                        lesson.isDistant ?? false,
                        lesson.isShort ?? false,
                        lesson.isLecture ?? false,
                        lesson.subInfo ?? null,
                        groupName
                    ]);
                }
            }
        }

        await client.query(`
            INSERT INTO schedule_metadata (group_name, last_updated)
            VALUES ($1, NOW())
            ON CONFLICT (group_name)
            DO UPDATE SET last_updated = EXCLUDED.last_updated
        `, [groupName]);

        await client.query("COMMIT");
        console.log(`✅ [${new Date().toLocaleTimeString()}] Расписание для группы ${groupName} успешно синхронизировано.`);
    } catch (err) {
        if (client) await client.query("ROLLBACK");
        console.error(`❌ Ошибка при сохранении в БД (${groupName}):`, err);
        throw err;
    } finally {
        client.release();
    }
}

// БЛОК: Экспорт сервиса для использования планировщиком.
module.exports = { saveToDB };
