-- Milestone 2: Backend Schema and Public API Completion
-- Additive migration: no existing data is modified or deleted.

-- Add technologies (tags) array to Project.
ALTER TABLE "Project" ADD COLUMN "technologies" text[] NOT NULL DEFAULT '{}';

-- Create GIN index for efficient array containment queries on Project.technologies.
CREATE INDEX "Project_technologies_idx" ON "Project" USING GIN ("technologies");

-- Add status field to Skill for publish/unpublish support.
ALTER TABLE "Skill" ADD COLUMN "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT';
CREATE INDEX "Skill_status_idx" ON "Skill"("status");

-- Create Recognition table for achievements and recognitions.
CREATE TABLE "Recognition" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "issuer" TEXT,
    "description" TEXT,
    "date" TIMESTAMP(3),
    "imageId" TEXT,
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Recognition_pkey" PRIMARY KEY ("id")
);

-- Create indexes for Recognition.
CREATE INDEX "Recognition_status_idx" ON "Recognition"("status");
CREATE INDEX "Recognition_sortOrder_idx" ON "Recognition"("sortOrder");

-- Add foreign key for Recognition.imageId referencing MediaAsset.
ALTER TABLE "Recognition" ADD CONSTRAINT "Recognition_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;
