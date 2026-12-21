CREATE TABLE `lesson_notes` (
	`reservation_id` text PRIMARY KEY NOT NULL,
	`author_id` text NOT NULL,
	`body` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`reservation_id`) REFERENCES `reservations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `write_guards` (
	`condition` text NOT NULL
);
--> statement-breakpoint
DROP INDEX `idx_fixed_schedules_child_weekday`;--> statement-breakpoint
CREATE UNIQUE INDEX `idx_fixed_schedules_child_weekday` ON `fixed_schedules` (`child_id`,`weekday`) WHERE active = 1;--> statement-breakpoint
DROP INDEX `idx_reservations_session_child`;--> statement-breakpoint
DROP INDEX `idx_reservations_child_datetime`;--> statement-breakpoint
ALTER TABLE `reservations` ADD `attended_at` text;--> statement-breakpoint
CREATE UNIQUE INDEX `idx_reservations_session_child` ON `reservations` (`session_id`,`child_id`) WHERE status <> 'cancelled';--> statement-breakpoint
CREATE UNIQUE INDEX `idx_reservations_child_datetime` ON `reservations` (`child_id`,`session_date`,`start_time`) WHERE status IN ('confirmed','waiting');--> statement-breakpoint
ALTER TABLE `children` ADD `birth_year` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `idx_ticket_origin` ON `makeup_tickets` (`source_type`,`source_id`) WHERE source_type IN ('absence','center_cancel');--> statement-breakpoint
CREATE UNIQUE INDEX `idx_ticket_use` ON `makeup_tickets` (`used_reservation_id`);
--> statement-breakpoint
UPDATE reservations SET status='absent' WHERE status='no_show';
--> statement-breakpoint
UPDATE reservations SET status='confirmed', attended_at=updated_at WHERE status='attended';
