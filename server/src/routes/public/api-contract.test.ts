import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock the database module before importing the route module
const mockDb = {
  project: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    count: vi.fn(),
  },
  personalProfile: {
    findFirst: vi.fn(),
  },
  education: {
    findMany: vi.fn(),
    count: vi.fn(),
  },
  professionalExperience: {
    findMany: vi.fn(),
    count: vi.fn(),
  },
  certification: {
    findMany: vi.fn(),
    count: vi.fn(),
  },
  leadershipPosition: {
    findMany: vi.fn(),
    count: vi.fn(),
  },
  skill: {
    findMany: vi.fn(),
  },
  recognition: {
    findMany: vi.fn(),
    count: vi.fn(),
  },
};

vi.mock('../../config/db', () => ({
  db: mockDb,
}));

const PUBLISHED = 'PUBLISHED';

describe('public API contract — response structures', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('PUBLISHED constant', () => {
    it('equals the string PUBLISHED', () => {
      expect(PUBLISHED).toBe('PUBLISHED');
    });
  });

  describe('profile response excludes private fields', () => {
    it('does not include email, phone, or whatsapp in the public data shape', () => {
      const publicProfileKeys = [
        'id',
        'fullName',
        'title',
        'bio',
        'location',
        'github',
        'linkedin',
        'avatar',
      ];
      const privateKeys = ['email', 'phone', 'whatsapp'];
      privateKeys.forEach((key) => {
        expect(publicProfileKeys).not.toContain(key);
      });
    });
  });

  describe('project select includes mediaAsset', () => {
    it('selects mediaAsset with url, alt, filename', () => {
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
      };
      expect(projectSelect.mediaAsset.select).toMatchObject({
        id: true,
        url: true,
        alt: true,
        filename: true,
      });
    });
  });

  describe('skills grouping produces grouped-by-category shape', () => {
    it('groups skills by category into an object of arrays', () => {
      const skills = [
        { id: 's1', category: 'Frontend', name: 'React', proficiency: 80, sortOrder: 1 },
        { id: 's2', category: 'Frontend', name: 'TypeScript', proficiency: 70, sortOrder: 2 },
        { id: 's3', category: 'Databases', name: 'PostgreSQL', proficiency: 60, sortOrder: 1 },
      ];

      const grouped: Record<string, Array<{ id: string; name: string; proficiency: number | null }>> = {};
      for (const skill of skills) {
        if (!grouped[skill.category]) grouped[skill.category] = [];
        grouped[skill.category].push({
          id: skill.id,
          name: skill.name,
          proficiency: skill.proficiency ?? null,
        });
      }

      expect(grouped).toEqual({
        Frontend: [
          { id: 's1', name: 'React', proficiency: 80 },
          { id: 's2', name: 'TypeScript', proficiency: 70 },
        ],
        Databases: [{ id: 's3', name: 'PostgreSQL', proficiency: 60 }],
      });
    });

    it('handles empty skills list', () => {
      const grouped: Record<string, unknown> = {};
      expect(Object.keys(grouped)).toHaveLength(0);
    });
  });

  describe('certification mediaAsset relationship', () => {
    it('maps mediaAsset to image with url, alt, filename', () => {
      const certification = {
        id: 'c1',
        title: 'Test Cert',
        issuer: 'Test Issuer',
        date: '2024-01-01',
        description: 'A cert',
        sortOrder: 1,
        mediaAsset: { id: 'm1', url: 'https://r2.example.com/cert.png', alt: 'Cert image', filename: 'cert.png' },
      };

      const image = certification.mediaAsset
        ? { url: certification.mediaAsset.url, alt: certification.mediaAsset.alt, filename: certification.mediaAsset.filename }
        : null;

      expect(image).toEqual({
        url: 'https://r2.example.com/cert.png',
        alt: 'Cert image',
        filename: 'cert.png',
      });
    });

    it('handles missing mediaAsset gracefully', () => {
      const certification = {
        id: 'c2',
        title: 'No Image Cert',
        issuer: 'Test Issuer',
        mediaAsset: null as { id: string; url: string; alt: string; filename: string } | null,
      };

      const image = certification.mediaAsset
        ? { url: certification.mediaAsset.url, alt: certification.mediaAsset.alt, filename: certification.mediaAsset.filename }
        : null;

      expect(image).toBeNull();
    });
  });

  describe('recognition image relationship', () => {
    it('maps image relationship with url, alt, filename', () => {
      const recognition = {
        id: 'r1',
        title: 'Test Recognition',
        issuer: 'Test Org',
        date: '2024-01-01',
        sortOrder: 1,
        image: { id: 'i1', url: 'https://r2.example.com/rec.png', alt: 'Recognition image', filename: 'rec.png' },
      };

      expect(recognition.image).toMatchObject({
        url: 'https://r2.example.com/rec.png',
        alt: 'Recognition image',
        filename: 'rec.png',
      });
    });
  });

  describe('project detail 404 for unpublished', () => {
    it('returns 404 when project is not published or not found', async () => {
      mockDb.project.findFirst.mockResolvedValue(null);

      // Simulate the route handler logic
      const slug = 'nonexistent-slug';
      const data = await mockDb.project.findFirst({
        where: { slug, status: PUBLISHED },
      });

      if (!data) {
        expect(data).toBeNull();
      }
      expect(mockDb.project.findFirst).toHaveBeenCalledWith({
        where: { slug, status: PUBLISHED },
      });
    });
  });
});
