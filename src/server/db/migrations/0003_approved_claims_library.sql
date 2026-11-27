CREATE TABLE `approved_claim_embeddings` (
	`approved_claim_id` text PRIMARY KEY NOT NULL,
	`model` text NOT NULL,
	`embedding` F32_BLOB(384) NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`approved_claim_id`) REFERENCES `approved_claims`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `source_document_pages` (
	`id` text PRIMARY KEY NOT NULL,
	`source_document_id` text NOT NULL,
	`page_number` integer NOT NULL,
	`text` text NOT NULL,
	FOREIGN KEY (`source_document_id`) REFERENCES `source_documents`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `source_document_pages_document_page` ON `source_document_pages` (`source_document_id`,`page_number`);--> statement-breakpoint
-- libSQL vector index for Approved Claim matching; drizzle-kit cannot generate it.
CREATE INDEX `approved_claim_embeddings_vector` ON `approved_claim_embeddings` (libsql_vector_idx(`embedding`));
