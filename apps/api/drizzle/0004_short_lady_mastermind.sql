ALTER TABLE "exam_participants" DROP CONSTRAINT "exam_participants_student_id_students_id_fk";
--> statement-breakpoint
ALTER TABLE "exam_participants" ALTER COLUMN "student_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "exam_participants" ADD COLUMN "nis" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "exam_participants" ADD COLUMN "name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "exam_participants" ADD COLUMN "class_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "exam_participants" ADD COLUMN "answers" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "exam_participants" ADD COLUMN "submitted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "exam_participants" ADD COLUMN "late_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "exams" ADD COLUMN "show_score" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "exam_participants" ADD CONSTRAINT "exam_participants_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
UPDATE "exam_participants" p SET "nis" = s."nis", "name" = s."name", "class_name" = c."name"
FROM "students" s JOIN "classes" c ON c."id" = s."class_id" WHERE p."student_id" = s."id";
