import type { LeaveEvent } from '../integrity.ts';
import { sql } from 'drizzle-orm';
import { boolean, index, integer, jsonb, pgTable, primaryKey, serial, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

const time = (name: string) => timestamp(name, { withTimezone: true });

export const teachers = pgTable('teachers', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
});

export const classes = pgTable('classes', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
});

export const students = pgTable('students', {
  id: serial('id').primaryKey(),
  nis: text('nis').notNull().unique(), // teks, supaya nol di depan tidak hilang
  name: text('name').notNull(),
  classId: integer('class_id').notNull().references(() => classes.id),
  passwordHash: text('password_hash').notNull(),
  mustChangePassword: boolean('must_change_password').notNull().default(true),
  failedAttempts: integer('failed_attempts').notNull().default(0),
  lockedUntil: time('locked_until'),
  activatedAt: time('activated_at'),
});

export const authSessions = pgTable('auth_sessions', {
  tokenHash: text('token_hash').primaryKey(),
  role: text('role', { enum: ['teacher', 'student'] }).notNull(),
  userId: integer('user_id').notNull(),
  deviceId: text('device_id').notNull(),
  userAgent: text('user_agent').notNull(),
  createdAt: time('created_at').notNull().defaultNow(),
  expiresAt: time('expires_at').notNull(),
}, (t) => [
  uniqueIndex('one_device_per_student').on(t.userId).where(sql`${t.role} = 'student'`),
  index('sessions_by_user').on(t.role, t.userId),
]);

export const banks = pgTable('banks', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(), // nama mata pelajaran
});

export const questions = pgTable('questions', {
  id: serial('id').primaryKey(),
  bankId: integer('bank_id').notNull().references(() => banks.id),
  topic: text('topic').notNull(),
  level: text('level', { enum: ['Mudah', 'Sedang', 'Sulit'] }).notNull().default('Sedang'),
  text: text('text').notNull(),
  options: jsonb('options').$type<string[]>().notNull(),
  answer: text('answer', { enum: ['A', 'B', 'C', 'D'] }).notNull(),
  image: text('image'),
  groupId: uuid('group_id').notNull().defaultRandom(), // versi serupa berbagi nilai ini
  createdBy: integer('created_by').notNull().references(() => teachers.id),
  updatedAt: time('updated_at').notNull().defaultNow(),
}, (t) => [index('questions_by_bank').on(t.bankId)]);

export const exams = pgTable('exams', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  bankName: text('bank_name').notNull(), // disalin, supaya bank boleh diubah atau dihapus
  durationMin: integer('duration_min').notNull(),
  code: text('code').notNull().unique(),
  status: text('status', { enum: ['draft', 'open', 'running', 'ended'] }).notNull().default('draft'),
  startedAt: time('started_at'),
  invited: jsonb('invited').$type<{ id: number; className: string }[]>(), // peserta kelas saat ujian dimulai
  endsAt: time('ends_at'),
  showScore: boolean('show_score').notNull().default(true),
  graceSec: integer('grace_sec').notNull().default(10),
  packageKey: text('package_key').notNull(),
  createdBy: integer('created_by').notNull().references(() => teachers.id),
  createdAt: time('created_at').notNull().defaultNow(),
});

export const examClasses = pgTable('exam_classes', {
  examId: integer('exam_id').notNull().references(() => exams.id, { onDelete: 'cascade' }),
  classId: integer('class_id').notNull().references(() => classes.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.examId, t.classId] })]);

/** Salinan soal saat sesi dibuat: perubahan di bank soal tidak mengubah ujian. */
export const examQuestions = pgTable('exam_questions', {
  id: serial('id').primaryKey(),
  examId: integer('exam_id').notNull().references(() => exams.id, { onDelete: 'cascade' }),
  groupId: uuid('group_id').notNull(),
  topic: text('topic').notNull(),
  level: text('level').notNull(),
  text: text('text').notNull(),
  options: jsonb('options').$type<string[]>().notNull(),
  answer: text('answer').notNull(),
  image: text('image'),
}, (t) => [index('exam_questions_by_exam').on(t.examId)]);

export type Paper = { q: number; order: number[] }[];

export type Answers = Record<string, { c: number | null; doubt: boolean; rev: number }>;

export const examParticipants = pgTable('exam_participants', {
  id: serial('id').primaryKey(),
  examId: integer('exam_id').notNull().references(() => exams.id, { onDelete: 'cascade' }),
  // Identitas disalin: catatan dan nilai tetap ada walau siswa dihapus.
  studentId: integer('student_id').references(() => students.id, { onDelete: 'set null' }),
  nis: text('nis').notNull().default(''),
  name: text('name').notNull().default(''),
  className: text('class_name').notNull().default(''),
  answers: jsonb('answers').$type<Answers>().notNull().default({}),
  times: jsonb('times').$type<Record<string, number>>().notNull().default({}), // detik di tiap soal
  submittedAt: time('submitted_at'),
  lateUntil: time('late_until'), // guru mengizinkan kiriman susulan
  events: jsonb('events').$type<LeaveEvent[]>().notNull().default([]),
  reviewedAt: time('reviewed_at'), // "Tandai Aman"
  warnedAt: time('warned_at'), // "Kirim Peringatan"
  lastSeenAt: time('last_seen_at'),
  device: text('device').notNull().default(''),
  paper: jsonb('paper').$type<Paper>().notNull(),
  joinedAt: time('joined_at').notNull().defaultNow(),
  readyAt: time('ready_at'), // paket sudah tersimpan di perangkat
}, (t) => [uniqueIndex('one_paper_per_student').on(t.examId, t.studentId)]);
