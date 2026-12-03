import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import supertest from 'supertest';

// Mock missing AWS SDK module so the app can load without it installed
vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: vi.fn(),
  PutObjectCommand: vi.fn(),
  DeleteObjectCommand: vi.fn(),
}));

// Mock env config so loadEnv() doesn't fail on missing ENCRYPTION_KEY in test env
vi.mock('../../config/env', () => ({
  loadEnv: vi.fn(() => ({
    DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
    SESSION_SECRET: 'test-session-secret-at-least-32-chars',
    ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    PORT: 4001,
    ORIGIN_SECRET: undefined,
    NODE_ENV: 'test',
    CORS_ORIGIN: undefined,
  })),
  getEnv: vi.fn(() => ({
    DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
    SESSION_SECRET: 'test-session-secret-at-least-32-chars',
    ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    PORT: 4001,
    ORIGIN_SECRET: undefined,
    NODE_ENV: 'test',
    CORS_ORIGIN: undefined,
  })),
}));

// Use vi.hoisted so mock factory functions can reference variables declared above vi.mock
const mocks = vi.hoisted(() => ({
  mockProjectFindMany: vi.fn(),
  mockProjectFindFirst: vi.fn(),
  mockProjectCount: vi.fn(),
  mockProfileFindFirst: vi.fn(),
  mockEducationFindMany: vi.fn(),
  mockEducationCount: vi.fn(),
  mockExperienceFindMany: vi.fn(),
  mockExperienceCount: vi.fn(),
  mockCertificationFindMany: vi.fn(),
  mockCertificationCount: vi.fn(),
  mockLeadershipFindMany: vi.fn(),
  mockLeadershipCount: vi.fn(),
  mockSkillFindMany: vi.fn(),
  mockRecognitionFindMany: vi.fn(),
  mockRecognitionCount: vi.fn(),
}));

vi.mock('../../config/db', () => ({
  db: {
    project: {
      findMany: mocks.mockProjectFindMany,
      findFirst: mocks.mockProjectFindFirst,
      count: mocks.mockProjectCount,
    },
    personalProfile: {
      findFirst: mocks.mockProfileFindFirst,
    },
    education: {
      findMany: mocks.mockEducationFindMany,
      count: mocks.mockEducationCount,
    },
    professionalExperience: {
      findMany: mocks.mockExperienceFindMany,
      count: mocks.mockExperienceCount,
    },
    certification: {
      findMany: mocks.mockCertificationFindMany,
      count: mocks.mockCertificationCount,
    },
    leadershipPosition: {
      findMany: mocks.mockLeadershipFindMany,
      count: mocks.mockLeadershipCount,
    },
    skill: {
      findMany: mocks.mockSkillFindMany,
    },
    recognition: {
      findMany: mocks.mockRecognitionFindMany,
      count: mocks.mockRecognitionCount,
    },
  },
}));

import app from '../../app';

const request = supertest(app);

const PUBLISHED = 'PUBLISHED';

describe('public API contract — real HTTP endpoints', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('GET /api/public/profile', () => {
    it('returns public profile fields and excludes private fields', async () => {
      mocks.mockProfileFindFirst.mockResolvedValue({
        id: 'p1',
        fullName: 'Muhindo Vicent',
        title: 'Software Engineer',
        bio: 'A builder.',
        location: 'Uganda',
        email: 'private@example.com',
        phone: '+256791604927',
        whatsapp: '+256791604927',
        linkedin: 'https://linkedin.com/in/muhindo-vicent',
        github: 'https://github.com/muhindovicent',
        avatar: { id: 'a1', url: 'https://r2.example.com/av.png', alt: 'avatar', filename: 'av.png' },
      });

      const res = await request.get('/api/public/profile');

      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.data.fullName).toBe('Muhindo Vicent');
      expect(res.body.data.title).toBe('Software Engineer');
      expect(res.body.data.bio).toBe('A builder.');
      expect(res.body.data.location).toBe('Uganda');
      expect(res.body.data.github).toBe('https://github.com/muhindovicent');
      expect(res.body.data.linkedin).toBe('https://linkedin.com/in/muhindo-vicent');
      // Private fields must NOT be present
      expect(res.body.data.email).toBeUndefined();
      expect(res.body.data.phone).toBeUndefined();
      expect(res.body.data.whatsapp).toBeUndefined();
    });

    it('returns 404 when no profile exists', async () => {
      mocks.mockProfileFindFirst.mockResolvedValue(null);

      const res = await request.get('/api/public/profile');

      expect(res.status).toBe(404);
      expect(res.body.ok).toBeUndefined();
    });
  });

  describe('GET /api/public/projects', () => {
    it('returns only PUBLISHED projects with mediaAsset', async () => {
      const projects = [
        {
          slug: 'mafuta-watch',
          name: 'MafutaWatch',
          label: 'Web platform',
          summary: 'Fuel price transparency',
          detail: 'Detail',
          technologies: [],
          repoUrl: 'https://github.com/muhindovicent/Fuel-Monitoring-System-Uganda',
          demoUrl: 'https://mafuta-watch-staging.vercel.app/',
          featured: true,
          sortOrder: 1,
          mediaAsset: { id: 'm1', url: 'https://r2.example.com/m.jpg', alt: 'MafutaWatch', filename: 'm.jpg' },
        },
      ];
      mocks.mockProjectFindMany.mockResolvedValue(projects);
      mocks.mockProjectCount.mockResolvedValue(1);

      const res = await request.get('/api/public/projects');

      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].slug).toBe('mafuta-watch');
      expect(res.body.data[0].mediaAsset.url).toBe('https://r2.example.com/m.jpg');
      expect(res.body.meta.page).toBe(1);
      expect(res.body.meta.total).toBe(1);
      // Verify the where clause filters PUBLISHED only
      expect(mocks.mockProjectFindMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { status: PUBLISHED } })
      );
    });

    it('returns empty array when no published projects', async () => {
      mocks.mockProjectFindMany.mockResolvedValue([]);
      mocks.mockProjectCount.mockResolvedValue(0);

      const res = await request.get('/api/public/projects');

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
      expect(res.body.meta.total).toBe(0);
    });

    it('filters by featured query parameter', async () => {
      mocks.mockProjectFindMany.mockResolvedValue([]);
      mocks.mockProjectCount.mockResolvedValue(0);

      await request.get('/api/public/projects?featured=true');

      expect(mocks.mockProjectFindMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { status: PUBLISHED, featured: true } })
      );
    });
  });

  describe('GET /api/public/projects/:slug', () => {
    it('returns published project by slug', async () => {
      const project = {
        slug: 'mafuta-watch',
        name: 'MafutaWatch',
        label: 'Web platform',
        summary: 'Fuel price transparency',
        detail: 'Detail',
        technologies: [],
        repoUrl: null,
        demoUrl: null,
        featured: true,
        sortOrder: 1,
        mediaAsset: null,
      };
      mocks.mockProjectFindFirst.mockResolvedValue(project);

      const res = await request.get('/api/public/projects/mafuta-watch');

      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.data.slug).toBe('mafuta-watch');
      expect(res.body.data.name).toBe('MafutaWatch');
      expect(mocks.mockProjectFindFirst).toHaveBeenCalledWith({
        where: { slug: 'mafuta-watch', status: PUBLISHED },
        select: expect.anything(),
      });
    });

    it('returns 404 for unpublished project', async () => {
      mocks.mockProjectFindFirst.mockResolvedValue(null);

      const res = await request.get('/api/public/projects/draft-slug');

      expect(res.status).toBe(404);
    });

    it('returns 404 for nonexistent slug', async () => {
      mocks.mockProjectFindFirst.mockResolvedValue(null);

      const res = await request.get('/api/public/projects/does-not-exist');

      expect(res.status).toBe(404);
    });
  });

  describe('GET /api/public/education', () => {
    it('returns only PUBLISHED education records', async () => {
      mocks.mockEducationFindMany.mockResolvedValue([
        { id: 'e1', institution: 'Cavendish University', degree: 'BSc', fieldOfStudy: 'CS', startDate: '2020-01-01', endDate: '2024-01-01', sortOrder: 1 },
      ]);
      mocks.mockEducationCount.mockResolvedValue(1);

      const res = await request.get('/api/public/education');

      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.data).toHaveLength(1);
      expect(mocks.mockEducationFindMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { status: PUBLISHED } })
      );
    });

    it('returns empty array when no published education', async () => {
      mocks.mockEducationFindMany.mockResolvedValue([]);
      mocks.mockEducationCount.mockResolvedValue(0);

      const res = await request.get('/api/public/education');

      expect(res.body.data).toEqual([]);
      expect(res.body.meta.total).toBe(0);
    });
  });

  describe('GET /api/public/experience', () => {
    it('returns only PUBLISHED experience records', async () => {
      mocks.mockExperienceFindMany.mockResolvedValue([
        { id: 'x1', company: 'Tech Co', role: 'Developer', location: 'Kampala', startDate: '2020-01-01', endDate: null, current: true, description: 'Dev work', sortOrder: 1 },
      ]);
      mocks.mockExperienceCount.mockResolvedValue(1);

      const res = await request.get('/api/public/experience');

      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.data).toHaveLength(1);
      expect(mocks.mockExperienceFindMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { status: PUBLISHED } })
      );
    });
  });

  describe('GET /api/public/certifications', () => {
    it('returns only PUBLISHED certifications with mediaAsset', async () => {
      mocks.mockCertificationFindMany.mockResolvedValue([
        {
          id: 'c1', title: 'Cert 1', issuer: 'Issuer', date: '2024-01-01',
          description: 'Desc', sortOrder: 1,
          mediaAsset: { id: 'm1', url: 'https://r2.example.com/cert.png', alt: 'Cert', filename: 'cert.png' },
        },
      ]);
      mocks.mockCertificationCount.mockResolvedValue(1);

      const res = await request.get('/api/public/certifications');

      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].mediaAsset.url).toBe('https://r2.example.com/cert.png');
      expect(mocks.mockCertificationFindMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { status: PUBLISHED } })
      );
    });
  });

  describe('GET /api/public/leadership', () => {
    it('returns only PUBLISHED leadership records', async () => {
      mocks.mockLeadershipFindMany.mockResolvedValue([
        { id: 'l1', organization: 'IEEE', position: 'Member', startDate: '2023-01-01', endDate: null, description: 'Desc', sortOrder: 1 },
      ]);
      mocks.mockLeadershipCount.mockResolvedValue(1);

      const res = await request.get('/api/public/leadership');

      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.data).toHaveLength(1);
      expect(mocks.mockLeadershipFindMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { status: PUBLISHED } })
      );
    });
  });

  describe('GET /api/public/skills', () => {
    it('returns skills grouped by category', async () => {
      mocks.mockSkillFindMany.mockResolvedValue([
        { id: 's1', category: 'Frontend', name: 'React', proficiency: 80, sortOrder: 1 },
        { id: 's2', category: 'Frontend', name: 'TypeScript', proficiency: 70, sortOrder: 2 },
        { id: 's3', category: 'Databases', name: 'PostgreSQL', proficiency: 60, sortOrder: 1 },
      ]);

      const res = await request.get('/api/public/skills');

      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.data).toMatchObject({
        Frontend: [
          { id: 's1', name: 'React', proficiency: 80 },
          { id: 's2', name: 'TypeScript', proficiency: 70 },
        ],
        Databases: [{ id: 's3', name: 'PostgreSQL', proficiency: 60 }],
      });
    });

    it('returns empty object when no skills', async () => {
      mocks.mockSkillFindMany.mockResolvedValue([]);

      const res = await request.get('/api/public/skills');

      expect(res.body.data).toEqual({});
    });
  });

  describe('GET /api/public/recognition', () => {
    it('returns only PUBLISHED recognition records with image', async () => {
      mocks.mockRecognitionFindMany.mockResolvedValue([
        {
          id: 'r1', title: 'Recognition 1', issuer: 'Org', date: '2024-01-01',
          description: 'Desc', sortOrder: 1,
          image: { id: 'i1', url: 'https://r2.example.com/rec.png', alt: 'Recognition', filename: 'rec.png' },
        },
      ]);
      mocks.mockRecognitionCount.mockResolvedValue(1);

      const res = await request.get('/api/public/recognition');

      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].image.url).toBe('https://r2.example.com/rec.png');
      expect(mocks.mockRecognitionFindMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { status: PUBLISHED } })
      );
    });

    it('returns empty array when no published recognition', async () => {
      mocks.mockRecognitionFindMany.mockResolvedValue([]);
      mocks.mockRecognitionCount.mockResolvedValue(0);

      const res = await request.get('/api/public/recognition');

      expect(res.body.data).toEqual([]);
      expect(res.body.meta.total).toBe(0);
    });
  });

  describe('pagination', () => {
    it('returns pagination meta for projects', async () => {
      mocks.mockProjectFindMany.mockResolvedValue([]);
      mocks.mockProjectCount.mockResolvedValue(25);

      const res = await request.get('/api/public/projects?page=2&limit=10');

      expect(res.body.meta.page).toBe(2);
      expect(res.body.meta.limit).toBe(10);
      expect(res.body.meta.total).toBe(25);
      expect(res.body.meta.totalPages).toBe(3);
      expect(mocks.mockProjectFindMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 10, take: 10 })
      );
    });
  });
});
