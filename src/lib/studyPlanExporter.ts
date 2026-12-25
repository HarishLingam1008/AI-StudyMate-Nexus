import type { StudyPlan, StudyTask } from '../types/app';
import { exportMarkdownToPdf } from './pdfExporter';

function sanitizeFileName(value: string): string {
  return (
    value
      .replace(/[^a-zA-Z0-9\s_-]/g, '')
      .trim()
      .replace(/\s+/g, '_')
      .slice(0, 60) || 'Study_Plan'
  );
}

function escapeIcsText(raw: string): string {
  return raw
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function foldIcsLine(line: string): string {
  const maxLen = 73;
  if (line.length <= maxLen) return line;
  const parts: string[] = [];
  let remaining = line;
  while (remaining.length > maxLen) {
    parts.push(remaining.slice(0, maxLen));
    remaining = ` ${remaining.slice(maxLen)}`;
  }
  if (remaining) parts.push(remaining);
  return parts.join('\r\n');
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatIcsLocalDateTime(d: Date): string {
  return (
    `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}` +
    `T${pad2(d.getHours())}${pad2(d.getMinutes())}00`
  );
}

function formatIcsUtcStamp(d: Date): string {
  return (
    `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`
  );
}

function formatIcsDateOnly(dateStr: string): string | null {
  const m = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return `${m[1]}${m[2]}${m[3]}`;
}

function nextDayDateOnly(dateStr: string): string | null {
  const m = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1);
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
}

function parseStartTime(timeStr?: string): { hour: number; minute: number } {
  const match = (timeStr || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return { hour: 18, minute: 0 };
  const hour = Math.max(0, Math.min(23, Number(match[1])));
  const minute = Math.max(0, Math.min(59, Number(match[2])));
  return { hour, minute };
}

function safeUidPart(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || 'item';
}

function groupTasksByDate(tasks: StudyTask[]): Array<{ date: string; tasks: StudyTask[] }> {
  const map = new Map<string, StudyTask[]>();
  for (const t of tasks) {
    const key = t.date || 'Unscheduled';
    const list = map.get(key) || [];
    list.push(t);
    map.set(key, list);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, list]) => ({ date, tasks: list }));
}

function escapeMdCell(raw: string): string {
  return raw.replace(/\|/g, '/').replace(/\r?\n/g, ' ').trim();
}

export function buildStudyPlanIcs(
  plan: StudyPlan,
  fallbackReminderTime?: string
): { content: string; fileName: string; taskCount: number; examCount: number } {
  const { hour, minute } = parseStartTime(plan.reminderTime || fallbackReminderTime);
  const dtStamp = formatIcsUtcStamp(new Date());
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//AI StudyMate//Study Planner//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(plan.title)}`,
  ];

  const grouped = groupTasksByDate(plan.tasks);
  let taskCount = 0;

  for (const group of grouped) {
    const match = group.date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) continue;
    let cursor = new Date(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
      hour,
      minute,
      0
    );

    for (const task of group.tasks) {
      const duration = Math.max(15, Math.min(240, Number(task.durationMinutes || 45)));
      const start = new Date(cursor.getTime());
      const end = new Date(start.getTime() + duration * 60_000);
      // Space back-to-back sessions on the same day with a 10-minute break
      cursor = new Date(end.getTime() + 10 * 60_000);

      const typeLabel = task.taskType.charAt(0).toUpperCase() + task.taskType.slice(1);
      const summaryPrefix = task.completed ? '[Done] ' : '';
      const summary = `${summaryPrefix}${task.subject}: ${task.topic} (${typeLabel})`;
      const descParts = [
        `Plan: ${plan.title}`,
        `Subject: ${task.subject}`,
        `Topic: ${task.topic}`,
        `Type: ${typeLabel}`,
        `Difficulty: ${task.difficulty}`,
        `Priority: ${task.priority}`,
        `Duration: ${duration} min`,
        `Status: ${task.completed ? 'Completed' : 'Pending'}`,
      ];
      if (task.notes && task.notes.trim()) {
        descParts.push(`Notes: ${task.notes.trim()}`);
      }

      lines.push('BEGIN:VEVENT');
      lines.push(`UID:${safeUidPart(plan.id)}-${safeUidPart(task.id)}@aistudymate.app`);
      lines.push(`DTSTAMP:${dtStamp}`);
      lines.push(`DTSTART:${formatIcsLocalDateTime(start)}`);
      lines.push(`DTEND:${formatIcsLocalDateTime(end)}`);
      lines.push(`SUMMARY:${escapeIcsText(summary)}`);
      lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`);
      lines.push(`CATEGORIES:${['Study', task.subject, typeLabel].map(escapeIcsText).join(',')}`);
      lines.push(`STATUS:${task.completed ? 'COMPLETED' : 'CONFIRMED'}`);
      if (!task.completed) {
        lines.push('BEGIN:VALARM');
        lines.push('ACTION:DISPLAY');
        lines.push(`DESCRIPTION:${escapeIcsText(`Upcoming study session: ${task.topic}`)}`);
        lines.push('TRIGGER:-PT15M');
        lines.push('END:VALARM');
      }
      lines.push('END:VEVENT');
      taskCount += 1;
    }
  }

  let examCount = 0;
  plan.subjects.forEach((sub, idx) => {
    if (!sub.name.trim() || !sub.examDate) return;
    const startDay = formatIcsDateOnly(sub.examDate);
    const endDay = nextDayDateOnly(sub.examDate);
    if (!startDay || !endDay) return;

    const desc = [
      `Exam for ${sub.name.trim()}`,
      `Difficulty: ${sub.difficulty}`,
      sub.topics.trim() ? `Topics: ${sub.topics.trim()}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${safeUidPart(plan.id)}-exam-${idx}-${startDay}@aistudymate.app`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART;VALUE=DATE:${startDay}`);
    lines.push(`DTEND;VALUE=DATE:${endDay}`);
    lines.push(`SUMMARY:${escapeIcsText(`EXAM: ${sub.name.trim()}`)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(desc)}`);
    lines.push('CATEGORIES:Exam,Study');
    lines.push('STATUS:CONFIRMED');
    lines.push('BEGIN:VALARM');
    lines.push('ACTION:DISPLAY');
    lines.push(`DESCRIPTION:${escapeIcsText(`Exam tomorrow: ${sub.name.trim()}`)}`);
    lines.push('TRIGGER:-P1D');
    lines.push('END:VALARM');
    lines.push('END:VEVENT');
    examCount += 1;
  });

  lines.push('END:VCALENDAR');

  const content = lines.map(foldIcsLine).join('\r\n') + '\r\n';
  const fileName = `${sanitizeFileName(plan.title)}.ics`;
  return { content, fileName, taskCount, examCount };
}

export function exportStudyPlanToIcs(
  plan: StudyPlan,
  fallbackReminderTime?: string
): { fileName: string; taskCount: number; examCount: number } {
  const { content, fileName, taskCount, examCount } = buildStudyPlanIcs(
    plan,
    fallbackReminderTime
  );
  if (taskCount === 0 && examCount === 0) {
    throw new Error('Add at least one scheduled task or exam date before exporting a calendar file.');
  }

  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return { fileName, taskCount, examCount };
}

export async function exportStudyPlanToPdf(
  plan: StudyPlan
): Promise<{ fileName: string; pageCount: number }> {
  const completedCount = plan.tasks.filter((t) => t.completed).length;
  const totalCount = plan.tasks.length;
  const pct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const totalMinutes = plan.tasks.reduce((sum, t) => sum + Number(t.durationMinutes || 0), 0);
  const totalHoursLabel = (totalMinutes / 60).toFixed(totalMinutes % 60 === 0 ? 0 : 1);

  const mdParts: string[] = [];

  if (plan.strategy.trim()) {
    mdParts.push(`## Study Strategy\n\n> ${plan.strategy.trim()}`);
  }

  mdParts.push(
    `## Plan Overview\n\n` +
      `- **Daily Target:** ${plan.hoursPerDay} hour(s) / day\n` +
      `- **Total Scheduled Time:** ${totalHoursLabel} hour(s) (${totalMinutes} min)\n` +
      `- **Progress:** ${completedCount}/${totalCount} tasks completed (${pct}%)\n` +
      `- **Preferred Study Start:** ${plan.reminderTime || '18:00'}`
  );

  if (plan.subjects.length > 0) {
    const subjectRows = plan.subjects
      .map(
        (s) =>
          `| ${escapeMdCell(s.name || '—')} | ${escapeMdCell(s.difficulty)} | ${escapeMdCell(s.examDate || '—')} | ${escapeMdCell(s.topics || '—')} |`
      )
      .join('\n');
    mdParts.push(
      `## Subjects & Exam Dates\n\n` +
        `| Subject | Difficulty | Exam Date | Topics |\n` +
        `| --- | --- | --- | --- |\n` +
        subjectRows
    );
  }

  const grouped = groupTasksByDate(plan.tasks);
  if (grouped.length > 0) {
    mdParts.push(`## Daily Schedule`);
    for (const group of grouped) {
      const dayMins = group.tasks.reduce((acc, t) => acc + Number(t.durationMinutes || 0), 0);
      const dayDone = group.tasks.filter((t) => t.completed).length;
      const rows = group.tasks
        .map((t) => {
          const status = t.completed ? 'Done' : 'Pending';
          const typeLabel = t.taskType.charAt(0).toUpperCase() + t.taskType.slice(1);
          const notes = t.notes ? escapeMdCell(t.notes) : '—';
          return `| ${status} | ${escapeMdCell(t.topic)} | ${escapeMdCell(t.subject)} | ${typeLabel} | ${t.priority} | ${t.durationMinutes}m | ${notes} |`;
        })
        .join('\n');
      mdParts.push(
        `### ${group.date} (${dayDone}/${group.tasks.length} done · ${dayMins} min)\n\n` +
          `| Status | Topic | Subject | Type | Priority | Time | Notes |\n` +
          `| --- | --- | --- | --- | --- | --- | --- |\n` +
          rows
      );
    }
  } else {
    mdParts.push(`## Daily Schedule\n\nNo study tasks have been added to this plan yet.`);
  }

  return exportMarkdownToPdf({
    title: plan.title,
    subtitle: `${plan.subjects.length} subject(s) · ${plan.hoursPerDay}h/day · ${completedCount}/${totalCount} completed`,
    fileNameBase: sanitizeFileName(plan.title),
    badgeLabel: 'Study Plan',
    markdown: mdParts.join('\n\n'),
  });
}
