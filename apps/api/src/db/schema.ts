import { sql } from 'drizzle-orm';
import { boolean, index, integer, jsonb, pgTable, serial, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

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
