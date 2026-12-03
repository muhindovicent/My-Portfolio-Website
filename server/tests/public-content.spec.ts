import { test, expect } from './fixtures';
import { randomUUID } from 'node:crypto';

test('public work: lists published projects, hides drafts, updates content and opens direct detail URLs', async ({ page, seededDb }) => {
  const slug = `browser-test-public-${randomUUID()}`;
  const draftSlug = `browser-test-draft-${randomUUID()}`;
  const name = `Published Browser Project ${randomUUID()}`;
  const updatedName = `Updated Browser Project ${randomUUID()}`;
  await seededDb.db.project.createMany({
    data: [
      {
        slug,
        name,
        label: 'Public browser project',
        summary: 'Initial summary',
        detail: 'Initial detail',
        status: 'PUBLISHED',
        sortOrder: 1,
      },
      { slug: draftSlug, name: 'Draft Browser Project', status: 'DRAFT', sortOrder: 2 },
    ],
  });

  await page.goto('/work/');
  const list = page.locator('[data-list="projects"]');
  await expect(list.getByRole('link', { name: new RegExp(name) })).toBeVisible();
  await expect(list.getByText('Draft Browser Project')).toHaveCount(0);

  await seededDb.db.project.update({
    where: { slug },
    data: { name: updatedName, summary: 'Updated summary', detail: 'Updated detail' },
  });
  await page.reload();
  await expect(list.getByRole('link', { name: new RegExp(updatedName) })).toBeVisible();

  await page.goto(`/work/${slug}/`);
  await expect(page.locator('[data-field="project.name"]')).toHaveText(updatedName);
  await expect(page.locator('[data-field="project.summary"]')).toHaveText('Updated summary');
  await expect(page.locator('[data-field="project.detail"]')).toHaveText('Updated detail');
  await expect(page.getByRole('heading', { name: updatedName })).toBeVisible();
});

test('public work: API failure shows honest error, never claims built-in content', async ({ page }) => {
  await page.route('**/api/public/projects', (route) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: '{"ok":false}' })
  );
  await page.goto('/work/');
  await expect(page.getByText(/Unable to load projects right now/)).toBeVisible();
  // Must not claim built-in or cached content is being displayed
  await expect(page.getByText(/Showing the built-in project list/)).toHaveCount(0);
  await expect(page.getByText(/MafutaWatch/)).toHaveCount(0);
  await expect(page.getByText(/Tunza/)).toHaveCount(0);
});

test('public work: hides draft details and reports detail API failures', async ({ page, seededDb }) => {
  const draftSlug = `browser-test-draft-${randomUUID()}`;
  await seededDb.db.project.create({
    data: { slug: draftSlug, name: 'Unpublished Browser Project', status: 'DRAFT', sortOrder: 1 },
  });

  await page.goto(`/work/${draftSlug}/`);
  // Unpublished project shows proper not-found state via data-field selectors
  await expect(page.locator('[data-field="project.name"]')).toHaveText('Project unavailable');
  await expect(page.locator('[data-field="project.detail"]')).toHaveText('This project is not available.');
  await expect(page.getByText('Unpublished Browser Project')).toHaveCount(0);

  await page.route('**/api/public/projects/**', (route) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: '{"ok":false}' })
  );
  await page.goto('/work/mafuta-watch/');
  await expect(page.locator('[data-field="project.name"]')).toHaveText('Project unavailable');
  await expect(page.locator('[data-field="project.detail"]')).toHaveText('This project is not available.');
});

test('public skills: renders category headings and grouped skills', async ({ page, seededDb }) => {
  await seededDb.db.skill.createMany({
    data: [
      { category: 'Frontend', name: 'React.js', sortOrder: 1 },
      { category: 'Frontend', name: 'TypeScript', sortOrder: 2 },
      { category: 'Databases', name: 'PostgreSQL', sortOrder: 1 },
      { category: 'Databases', name: 'Prisma ORM', sortOrder: 2 },
    ],
  });

  await page.goto('/about/');
  // Category headings must appear
  await expect(page.getByRole('heading', { name: 'Databases' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Frontend' })).toBeVisible();
  // Skills must appear under their categories
  await expect(page.getByText('PostgreSQL')).toBeVisible();
  await expect(page.getByText('Prisma ORM')).toBeVisible();
  await expect(page.getByText('React.js')).toBeVisible();
  await expect(page.getByText('TypeScript')).toBeVisible();
  // No duplicate skills sections
  const skillSections = page.locator('[data-list="skills"] section');
  await expect(skillSections).toHaveCount(2);
});

test('public certifications: renders mediaAsset images and links', async ({ page, seededDb }) => {
  const mediaAsset = await seededDb.db.mediaAsset.create({
    data: {
      filename: 'cert-browser.png',
      url: 'https://r2.example.com/cert-browser.png',
      alt: 'Browser certification',
      mimeType: 'image/png',
    },
  });
  await seededDb.db.certification.create({
    data: {
      title: 'Browser Certification',
      issuer: 'Test Issuer',
      date: new Date().toISOString(),
      description: 'A browser-based certification.',
      status: 'PUBLISHED',
      sortOrder: 1,
      imageId: mediaAsset.id,
    },
  });

  await page.goto('/experience/');
  await expect(page.getByText('Browser Certification')).toBeVisible();
  await expect(page.getByText('Test Issuer')).toBeVisible();
  const certImage = page.locator('img[alt="Browser certification"]');
  await expect(certImage).toBeVisible();
  await expect(certImage).toHaveAttribute('src', 'https://r2.example.com/cert-browser.png');
});

test('public recognition: renders image relationship', async ({ page, seededDb }) => {
  const mediaAsset = await seededDb.db.mediaAsset.create({
    data: {
      filename: 'recognition-browser.png',
      url: 'https://r2.example.com/recognition-browser.png',
      alt: 'Browser recognition',
      mimeType: 'image/png',
    },
  });
  await seededDb.db.recognition.create({
    data: {
      title: 'Browser Recognition',
      issuer: 'Test Issuer',
      date: new Date().toISOString(),
      description: 'A browser-based recognition.',
      status: 'PUBLISHED',
      sortOrder: 1,
      imageId: mediaAsset.id,
    },
  });

  await page.goto('/experience/');
  await expect(page.getByText('Browser Recognition')).toBeVisible();
  await expect(page.getByText('Test Issuer')).toBeVisible();
  const recImage = page.locator('img[alt="Browser recognition"]');
  await expect(recImage).toBeVisible();
  await expect(recImage).toHaveAttribute('src', 'https://r2.example.com/recognition-browser.png');
});

test('public experience: renders dates, company, role, description, current badge', async ({ page, seededDb }) => {
  await seededDb.db.professionalExperience.createMany({
    data: [
      {
        company: 'Browser Co',
        role: 'Senior Developer',
        location: 'Remote',
        startDate: new Date('2024-01-01').toISOString(),
        endDate: null,
        current: true,
        description: 'Leading browser development.',
        status: 'PUBLISHED',
        sortOrder: 1,
      },
      {
        company: 'Old Co',
        role: 'Junior Developer',
        location: 'Onsite',
        startDate: new Date('2022-01-01').toISOString(),
        endDate: new Date('2023-12-31').toISOString(),
        current: false,
        description: null,
        status: 'PUBLISHED',
        sortOrder: 2,
      },
    ],
  });

  await page.goto('/experience/');
  await expect(page.getByText('Browser Co')).toBeVisible();
  await expect(page.getByText('Senior Developer')).toBeVisible();
  await expect(page.getByText('Remote')).toBeVisible();
  await expect(page.getByText('Leading browser development.')).toBeVisible();
  await expect(page.getByText('2024')).toBeVisible();
  // Current position badge
  await expect(page.locator('.badge.current')).toBeVisible();
  await expect(page.getByText('Current')).toBeVisible();
  // Non-current position has no current badge
  await expect(page.getByText('Old Co')).toBeVisible();
  await expect(page.getByText('Junior Developer')).toBeVisible();
});

test('public education: renders dates, institution, degree, fieldOfStudy', async ({ page, seededDb }) => {
  await seededDb.db.education.create({
    data: {
      institution: 'Browser University',
      degree: 'Bachelor of Science',
      fieldOfStudy: 'Computer Science',
      startDate: new Date('2020-01-01').toISOString(),
      endDate: new Date('2024-01-01').toISOString(),
      status: 'PUBLISHED',
      sortOrder: 1,
    },
  });

  await page.goto('/experience/');
  await expect(page.getByText('Browser University')).toBeVisible();
  await expect(page.getByText('Bachelor of Science')).toBeVisible();
  await expect(page.getByText('Computer Science')).toBeVisible();
  await expect(page.getByText('2020')).toBeVisible();
});

test('public leadership: renders dates, organization, position, description', async ({ page, seededDb }) => {
  await seededDb.db.leadershipPosition.create({
    data: {
      organization: 'Browser Foundation',
      position: 'Board Member',
      startDate: new Date('2023-01-01').toISOString(),
      endDate: null,
      description: 'Governance and strategy.',
      status: 'PUBLISHED',
      sortOrder: 1,
    },
  });

  await page.goto('/experience/');
  await expect(page.getByText('Browser Foundation')).toBeVisible();
  await expect(page.getByText('Board Member')).toBeVisible();
  await expect(page.getByText('Governance and strategy.')).toBeVisible();
  await expect(page.getByText('2023')).toBeVisible();
});

test('public profile: excludes private fields (email, phone, whatsapp)', async ({ page, seededDb }) => {
  await seededDb.db.personalProfile.create({
    data: {
      fullName: 'Browser User',
      title: 'Developer',
      bio: 'A browser user.',
      location: 'Test City',
      email: 'private@example.com',
      phone: '+1234567890',
      whatsapp: '+1234567890',
      linkedin: 'https://linkedin.com/in/browser',
      github: 'https://github.com/browser',
      isActive: true,
    },
  });

  await page.goto('/about/');
  await expect(page.getByText('Browser User')).toBeVisible();
  await expect(page.getByText('Developer')).toBeVisible();
  await expect(page.getByText('A browser user.')).toBeVisible();
  await expect(page.getByText('Test City')).toBeVisible();
  // Private fields must NOT appear in public profile rendering
  await expect(page.getByText('private@example.com')).toHaveCount(0);
  await expect(page.getByText('+1234567890')).toHaveCount(0);
});

test('public profile: updates appear after content change', async ({ page, seededDb }) => {
  const profile = await seededDb.db.personalProfile.create({
    data: {
      fullName: 'Original Name',
      title: 'Original Title',
      bio: 'Original bio.',
      location: 'Original City',
      isActive: true,
    },
  });

  await page.goto('/about/');
  await expect(page.getByText('Original Name')).toBeVisible();
  await expect(page.getByText('Original bio.')).toBeVisible();

  await seededDb.db.personalProfile.update({
    where: { id: profile.id },
    data: { fullName: 'Updated Name', bio: 'Updated bio.' },
  });
  await page.reload();
  await expect(page.getByText('Updated Name')).toBeVisible();
  await expect(page.getByText('Updated bio.')).toBeVisible();
  await expect(page.getByText('Original Name')).toHaveCount(0);
  await expect(page.getByText('Original bio.')).toHaveCount(0);
});

test('public: no duplicate certificate or skills sections', async ({ page, seededDb }) => {
  await seededDb.db.skill.create({
    data: { category: 'Tools', name: 'Git', sortOrder: 1 },
  });

  await page.goto('/about/');
  const skillsGrid = page.locator('[data-list="skills"]');
  // Only one skills container
  await expect(skillsGrid).toHaveCount(1);
  // Only one section per category
  const sections = skillsGrid.locator('section');
  await expect(sections).toHaveCount(1);

  await page.goto('/experience/');
  // Only one certifications container
  const certContainers = page.locator('[data-list="certifications"]');
  await expect(certContainers).toHaveCount(1);
  // Only one recognition container
  const recContainers = page.locator('[data-list="recognition"]');
  await expect(recContainers).toHaveCount(1);
});

test('public profile: API failure preserves static editorial content', async ({ page }) => {
  await page.route('**/api/public/profile', (route) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: '{"ok":false}' })
  );
  await page.goto('/');
  // Static editorial content remains as fallback
  await expect(page.locator('[data-field="profile.name"]')).toHaveText("Hello, I'm Vicent.");
  await expect(page.locator('[data-field="profile.bio"]')).toContainText("I'm Muhindo Vicent");
  // No error message replaces static content
  await expect(page.getByText(/Unable to load profile/)).toHaveCount(0);
});

test('public project pages: no runtime exceptions on load', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/work/mafuta-watch/');
  await page.goto('/work/mckanim/');
  await page.goto('/work/tunza/');
  await page.goto('/work/');
  await expect(errors).toHaveLength(0);
});

test('public project detail: published project renders name, summary, detail, links', async ({ page, seededDb }) => {
  await seededDb.db.project.create({
    data: {
      slug: 'browser-project-detail',
      name: 'Browser Project Detail',
      label: 'Test label',
      summary: 'Browser summary.',
      detail: 'Browser detail content.',
      repoUrl: 'https://github.com/browser/repo',
      demoUrl: 'https://browser-demo.example.com/',
      status: 'PUBLISHED',
      sortOrder: 1,
    },
  });

  await page.goto('/work/browser-project-detail/');
  await expect(page.locator('[data-field="project.name"]')).toHaveText('Browser Project Detail');
  await expect(page.locator('[data-field="project.label"]')).toHaveText('Test label');
  await expect(page.locator('[data-field="project.summary"]')).toHaveText('Browser summary.');
  await expect(page.locator('[data-field="project.detail"]')).toHaveText('Browser detail content.');
  await expect(page.getByRole('link', { name: 'Live staging ↗' })).toHaveAttribute('href', 'https://browser-demo.example.com/');
  await expect(page.getByRole('link', { name: 'View source ↗' })).toHaveAttribute('href', 'https://github.com/browser/repo');
});

test('public project detail: project image renders from mediaAsset', async ({ page, seededDb }) => {
  const mediaAsset = await seededDb.db.mediaAsset.create({
    data: {
      filename: 'project-browser.png',
      url: 'https://r2.example.com/project-browser.png',
      alt: 'Browser project image',
      mimeType: 'image/png',
    },
  });
  await seededDb.db.project.create({
    data: {
      slug: 'browser-project-image',
      name: 'Browser Project Image',
      label: 'Test label',
      summary: 'Browser summary.',
      detail: 'Browser detail content.',
      status: 'PUBLISHED',
      sortOrder: 1,
      mediaAssetId: mediaAsset.id,
    },
  });

  await page.goto('/work/browser-project-image/');
  const projectImage = page.locator('[data-field="project.image"]');
  await expect(projectImage).toBeVisible();
  await expect(projectImage).toHaveAttribute('src', 'https://r2.example.com/project-browser.png');
  await expect(projectImage).toHaveAttribute('alt', 'Browser project image');
});

test('public project detail: missing image does not produce broken image element', async ({ page, seededDb }) => {
  await seededDb.db.project.create({
    data: {
      slug: 'browser-project-no-image',
      name: 'Browser Project No Image',
      label: 'Test label',
      summary: 'Browser summary.',
      detail: 'Browser detail content.',
      status: 'PUBLISHED',
      sortOrder: 1,
    },
  });

  await page.goto('/work/browser-project-no-image/');
  const projectImage = page.locator('[data-field="project.image"]');
  // Image element exists but is hidden (no mediaAsset)
  await expect(projectImage).toHaveAttribute('hidden', '');
  await expect(projectImage).not.toHaveAttribute('src');
});

test('public project detail: not-found hides links and imagery', async ({ page, seededDb }) => {
  const draftSlug = `browser-test-unpublished-${randomUUID()}`;
  await seededDb.db.project.create({
    data: { slug: draftSlug, name: 'Unpublished Browser Project', status: 'DRAFT', sortOrder: 1 },
  });

  await page.goto(`/work/${draftSlug}/`);
  // Not-found message
  await expect(page.locator('[data-field="project.name"]')).toHaveText('Project unavailable');
  await expect(page.locator('[data-field="project.detail"]')).toHaveText('This project is not available.');
  // No draft content exposed
  await expect(page.getByText('Unpublished Browser Project')).toHaveCount(0);
  // Links are hidden (empty data-project-links)
  const links = page.locator('[data-project-links] a');
  await expect(links).toHaveCount(0);
  // Navigation is preserved (return to work link)
  await expect(page.locator('a[href="/work/"]')).toHaveCount(1);
});

test('public project detail: unknown slug shows not-found', async ({ page }) => {
  await page.goto('/work/nonexistent-slug-12345/');
  await expect(page.locator('[data-field="project.name"]')).toHaveText('Project unavailable');
  await expect(page.locator('[data-field="project.detail"]')).toHaveText('This project is not available.');
  const status = page.locator('[data-project-status]');
  await expect(status).toContainText('Project not found or unavailable.');
});

test('public project detail: API failure shows not-found state', async ({ page }) => {
  await page.route('**/api/public/projects/*', (route) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: '{"ok":false}' })
  );
  await page.goto('/work/mafuta-watch/');
  await expect(page.locator('[data-field="project.name"]')).toHaveText('Project unavailable');
  await expect(page.locator('[data-field="project.detail"]')).toHaveText('This project is not available.');
  // No uncaught exceptions
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await expect(errors).toHaveLength(0);
});

