import { Router } from 'express';
import { z } from 'zod';
import { AppError, asyncHandler } from '../../middleware/error';
import { contactMessageCreateSchema, listQuerySchema } from '../../lib/validators';
import { db } from '../../config/db';

const router = Router();

const PUBLISHED = 'PUBLISHED';

const projectSelect = {
  slug: true,
  name: true,
  label: true,
  summary: true,
  detail: true,
  technologies: true,
  repoUrl: true,
  demoUrl: true,
  featured: true,
  sortOrder: true,
  mediaAsset: { select: { id: true, url: true, alt: true, filename: true } },
} as const;

// Public contact message submission (no auth required)
router.post(
  '/contact',
  asyncHandler(async (req, res) => {
    const data = contactMessageCreateSchema.parse(req.body);
    const message = await db.contactMessage.create({ data });
    res.status(201).json({ ok: true, data: { id: message.id } });
  })
);

// --- Public read-only content endpoints (published records only) ---

// GET /api/public/projects?featured=true
router.get(
  '/projects',
  asyncHandler(async (req, res) => {
    const query = listQuerySchema.parse(req.query);
    const featured = req.query.featured === 'true' ? true : req.query.featured === 'false' ? false : undefined;
    const where: Record<string, unknown> = { status: PUBLISHED };
    if (featured !== undefined) where.featured = featured;
    const [data, total] = await Promise.all([
      db.project.findMany({
        where,
        select: projectSelect,
        orderBy: [{ featured: 'desc' }, { sortOrder: 'asc' }, { name: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      db.project.count({ where }),
    ]);
    res.json({
      ok: true,
      data,
      meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    });
  })
);

// GET /api/public/projects/:slug
router.get(
  '/projects/:slug',
  asyncHandler(async (req, res) => {
    const slug = z.string().min(1).max(120).parse(req.params.slug);
    const data = await db.project.findFirst({
      where: { slug, status: PUBLISHED },
      select: projectSelect,
    });
    if (!data) throw new AppError('Project not found', 404);
    res.json({ ok: true, data });
  })
);

// GET /api/public/profile
router.get(
  '/profile',
  asyncHandler(async (_req, res) => {
    const profile = await db.personalProfile.findFirst({
      where: { isActive: true },
      include: {
        avatar: { select: { id: true, url: true, alt: true, filename: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
    if (!profile) throw new AppError('Profile not found', 404);
    // Private fields (email, phone, whatsapp) are intentionally excluded.
    const data = {
      id: profile.id,
      fullName: profile.fullName,
      title: profile.title,
      bio: profile.bio ?? null,
      location: profile.location ?? null,
      github: profile.github ?? null,
      linkedin: profile.linkedin ?? null,
      avatar: profile.avatar
        ? {
            url: profile.avatar.url,
            alt: profile.avatar.alt ?? profile.fullName,
            filename: profile.avatar.filename,
          }
        : null,
    };
    res.json({ ok: true, data });
  })
);

// GET /api/public/education
router.get(
  '/education',
  asyncHandler(async (req, res) => {
    const query = listQuerySchema.parse(req.query);
    const [data, total] = await Promise.all([
      db.education.findMany({
        where: { status: PUBLISHED },
        select: {
          institution: true,
          degree: true,
          fieldOfStudy: true,
          startDate: true,
          endDate: true,
          sortOrder: true,
        },
        orderBy: [{ sortOrder: 'asc' }, { startDate: 'desc' }, { institution: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      db.education.count({ where: { status: PUBLISHED } }),
    ]);
    res.json({
      ok: true,
      data,
      meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    });
  })
);

// GET /api/public/experience
router.get(
  '/experience',
  asyncHandler(async (req, res) => {
    const query = listQuerySchema.parse(req.query);
    const [data, total] = await Promise.all([
      db.professionalExperience.findMany({
        where: { status: PUBLISHED },
        select: {
          company: true,
          role: true,
          location: true,
          startDate: true,
          endDate: true,
          current: true,
          description: true,
          sortOrder: true,
        },
        orderBy: [{ sortOrder: 'asc' }, { startDate: 'desc' }, { company: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      db.professionalExperience.count({ where: { status: PUBLISHED } }),
    ]);
    res.json({
      ok: true,
      data,
      meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    });
  })
);

// GET /api/public/certifications (serves certifications)
router.get(
  '/certifications',
  asyncHandler(async (req, res) => {
    const query = listQuerySchema.parse(req.query);
    const [data, total] = await Promise.all([
      db.certification.findMany({
        where: { status: PUBLISHED },
        select: {
          title: true,
          issuer: true,
          date: true,
          description: true,
          sortOrder: true,
          mediaAsset: { select: { id: true, url: true, alt: true, filename: true } },
        },
        orderBy: [{ sortOrder: 'asc' }, { date: 'desc' }, { title: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      db.certification.count({ where: { status: PUBLISHED } }),
    ]);
    res.json({
      ok: true,
      data,
      meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    });
  })
);

// GET /api/public/leadership
router.get(
  '/leadership',
  asyncHandler(async (req, res) => {
    const query = listQuerySchema.parse(req.query);
    const [data, total] = await Promise.all([
      db.leadershipPosition.findMany({
        where: { status: PUBLISHED },
        select: {
          organization: true,
          position: true,
          startDate: true,
          endDate: true,
          description: true,
          sortOrder: true,
        },
        orderBy: [{ sortOrder: 'asc' }, { startDate: 'desc' }, { organization: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      db.leadershipPosition.count({ where: { status: PUBLISHED } }),
    ]);
    res.json({
      ok: true,
      data,
      meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    });
  })
);

// GET /api/public/skills
router.get(
  '/skills',
  asyncHandler(async (req, res) => {
    const query = listQuerySchema.parse(req.query);
    const data = await db.skill.findMany({
      where: { status: PUBLISHED },
      select: { id: true, category: true, name: true, proficiency: true, status: true, sortOrder: true },
      orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });
    const grouped: Record<string, Array<{ id: string; name: string; proficiency: number | null }>> = {};
    for (const skill of data) {
      if (!grouped[skill.category]) grouped[skill.category] = [];
      grouped[skill.category].push({
        id: skill.id,
        name: skill.name,
        proficiency: skill.proficiency ?? null,
      });
    }
    res.json({
      ok: true,
      data: grouped,
      meta: { page: query.page, limit: query.limit },
    });
  })
);

// GET /api/public/recognition (separate Recognition model)
router.get(
  '/recognition',
  asyncHandler(async (req, res) => {
    const query = listQuerySchema.parse(req.query);
    const [data, total] = await Promise.all([
      db.recognition.findMany({
        where: { status: PUBLISHED },
        select: {
          title: true,
          issuer: true,
          description: true,
          date: true,
          sortOrder: true,
          image: { select: { id: true, url: true, alt: true, filename: true } },
        },
        orderBy: [{ sortOrder: 'asc' }, { date: 'desc' }, { title: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      db.recognition.count({ where: { status: PUBLISHED } }),
    ]);
    res.json({
      ok: true,
      data,
      meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    });
  })
);

export default router;
