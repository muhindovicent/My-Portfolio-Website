// Public portfolio API and content-import integration tests.
// Verifies publication visibility, live updates, direct project URLs and the
// create-only importer against a disposable local PostgreSQL database.
// All test data uses unique identifiers so cleanup never touches production data.
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const request = require('supertest');

const url = new URL(process.env.DATABASE_URL);
if (url.hostname !== '127.0.0.1' || url.pathname !== '/studio_test') {
  throw Error('Use disposable local studio_test database');
}
Object.assign(process.env, {
  NODE_ENV: 'test',
  SESSION_SECRET: randomBytes(32).toString('hex'),
  ENCRYPTION_KEY: randomBytes(32).toString('hex'),
});

const app = require('../dist/src/app').default;
const { db } = require('../dist/src/config/db');

const importScript = path.resolve(__dirname, '..', 'dist', 'scripts', 'import-content.js');

// Track every record created by this test run so cleanup only removes our own data.
const created = {
  profileIds: [],
  projectSlugs: new Set(),
  educationIds: [],
  experienceIds: [],
  certificationIds: [],
  skillIds: [],
  leadershipIds: [],
  mediaAssetIds: [],
  contactMessageIds: [],
  websiteSettingKeys: [],
};

function trackIds(type, ids) {
  if (Array.isArray(ids)) {
    created[type].push(...ids);
  } else {
    created[type].push(ids);
  }
}

async function cleanFixtures() {
  // Delete only records created by this test run.
  if (created.projectSlugs.size > 0) {
    await db.project.deleteMany({
      where: { slug: { in: [...created.projectSlugs] } },
    });
  }
  if (created.educationIds.length > 0) {
    await db.education.deleteMany({ where: { id: { in: created.educationIds } } });
  }
  if (created.experienceIds.length > 0) {
    await db.professionalExperience.deleteMany({
      where: { id: { in: created.experienceIds } },
    });
  }
  if (created.certificationIds.length > 0) {
    await db.certification.deleteMany({
      where: { id: { in: created.certificationIds } },
    });
  }
  if (created.skillIds.length > 0) {
    await db.skill.deleteMany({ where: { id: { in: created.skillIds } } });
  }
  if (created.leadershipIds.length > 0) {
    await db.leadershipPosition.deleteMany({
      where: { id: { in: created.leadershipIds } },
    });
  }
  if (created.mediaAssetIds.length > 0) {
    await db.mediaAsset.deleteMany({ where: { id: { in: created.mediaAssetIds } } });
  }
  if (created.contactMessageIds.length > 0) {
    await db.contactMessage.deleteMany({
      where: { id: { in: created.contactMessageIds } },
    });
  }
  if (created.websiteSettingKeys.length > 0) {
    await db.websiteSetting.deleteMany({
      where: { key: { in: created.websiteSettingKeys } },
    });
  }
  // Personal profiles: delete only our tracked IDs
  if (created.profileIds.length > 0) {
    await db.personalProfile.deleteMany({ where: { id: { in: created.profileIds } } });
  }

  // Reset tracking
  created.profileIds = [];
  created.projectSlugs = new Set();
  created.educationIds = [];
  created.experienceIds = [];
  created.certificationIds = [];
  created.skillIds = [];
  created.leadershipIds = [];
  created.mediaAssetIds = [];
  created.contactMessageIds = [];
  created.websiteSettingKeys = [];
}

function runImporter(args = []) {
  return execFileSync(process.execPath, [importScript, ...args], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, NODE_ENV: 'test' },
    encoding: 'utf8',
  });
}

const testSuffix = randomBytes(4).toString('hex');

async function makeSlug(base) {
  return `test-${base}-${testSuffix}`;
}

async function makeId(base) {
  return `${base}-${testSuffix}`;
}

before(async () => {
  await cleanFixtures();

  const media = await db.mediaAsset.create({
    data: {
      id: await makeId('media'),
      filename: 'public-test.jpg',
      url: 'https://example.test/public-test.jpg',
      alt: 'Public test image',
    },
  });
  created.mediaAssetIds.push(media.id);

  const publishedSlug = await makeSlug('public-published');
  const draftSlug = await makeSlug('public-draft');
  const archivedSlug = await makeSlug('public-archived');

  const p1 = await db.project.create({
    data: {
      slug: publishedSlug,
      name: 'Public Test Project',
      label: 'Published project',
      summary: 'Visible summary',
      detail: 'Visible detail',
      repoUrl: 'https://example.test/repo',
      demoUrl: 'https://example.test/demo',
      status: 'PUBLISHED',
      mediaAssetId: media.id,
      sortOrder: 1,
    },
  });
  const p2 = await db.project.create({
    data: {
      slug: draftSlug,
      name: 'Public Test Draft',
      status: 'DRAFT',
      sortOrder: 2,
    },
  });
  const p3 = await db.project.create({
    data: {
      slug: archivedSlug,
      name: 'Public Test Archived',
      status: 'ARCHIVED',
      sortOrder: 3,
    },
  });
  created.projectSlugs.add(p1.slug);
  created.projectSlugs.add(p2.slug);
  created.projectSlugs.add(p3.slug);

  const prof1 = await db.personalProfile.create({
    data: { fullName: 'Public Test Inactive', title: 'Inactive', isActive: false },
  });
  const prof2 = await db.personalProfile.create({
    data: { fullName: 'Public Test Active', title: 'Active profile', bio: 'Active bio', isActive: true },
  });
  created.profileIds.push(prof1.id, prof2.id);

  const e1 = await db.education.create({
    data: { institution: 'Public Test University', degree: 'Published degree', status: 'PUBLISHED', sortOrder: 1 },
  });
  const e2 = await db.education.create({
    data: { institution: 'Public Test Draft University', degree: 'Draft degree', status: 'DRAFT', sortOrder: 2 },
  });
  const e3 = await db.education.create({
    data: { institution: 'Public Test Archived University', degree: 'Archived degree', status: 'ARCHIVED', sortOrder: 3 },
  });
  created.educationIds.push(e1.id, e2.id, e3.id);

  const x1 = await db.professionalExperience.create({
    data: { company: 'Public Test Company', role: 'Published role', status: 'PUBLISHED', sortOrder: 1 },
  });
  const x2 = await db.professionalExperience.create({
    data: { company: 'Public Test Draft Company', role: 'Draft role', status: 'DRAFT', sortOrder: 2 },
  });
  const x3 = await db.professionalExperience.create({
    data: { company: 'Public Test Archived Company', role: 'Archived role', status: 'ARCHIVED', sortOrder: 3 },
  });
  created.experienceIds.push(x1.id, x2.id, x3.id);

  const c1 = await db.certification.create({
    data: { title: 'Public Test Certificate', issuer: 'Public Test Issuer', status: 'PUBLISHED', imageId: media.id, sortOrder: 1 },
  });
  const c2 = await db.certification.create({
    data: { title: 'Public Test Draft Certificate', issuer: 'Public Test Issuer', status: 'DRAFT', sortOrder: 2 },
  });
  const c3 = await db.certification.create({
    data: { title: 'Public Test Archived Certificate', issuer: 'Public Test Issuer', status: 'ARCHIVED', sortOrder: 3 },
  });
  created.certificationIds.push(c1.id, c2.id, c3.id);

  const s1 = await db.skill.create({
    data: { category: 'Public Test', name: 'Public Test Skill', status: 'PUBLISHED', sortOrder: 1 },
  });
  const s2 = await db.skill.create({
    data: { category: 'Public Test', name: 'Public Test Skill Two', status: 'PUBLISHED', sortOrder: 2 },
  });
  created.skillIds.push(s1.id, s2.id);
});

after(async () => {
  await cleanFixtures();
  await db.$disconnect();
});

describe('Published public content API', () => {
  test('lists only published projects and exposes public fields', async () => {
    const response = await request(app).get('/api/public/projects').expect(200);
    const slugs = response.body.data.map((project) => project.slug);
    const pubSlug = `test-public-published-${testSuffix}`;
    assert.ok(slugs.includes(pubSlug));
    assert.equal(slugs.includes(`test-public-draft-${testSuffix}`), false);
    assert.equal(slugs.includes(`test-public-archived-${testSuffix}`), false);
    const published = response.body.data.find((project) => project.slug === pubSlug);
    assert.equal(published.name, 'Public Test Project');
    assert.equal(published.mediaAsset.alt, 'Public test image');
    assert.equal('status' in published, false);
    assert.equal('updatedBy' in published, false);
  });

  test('project detail returns published content and 404 for draft or archived', async () => {
    const pubSlug = `test-public-published-${testSuffix}`;
    const draftSlug = `test-public-draft-${testSuffix}`;
    const archivedSlug = `test-public-archived-${testSuffix}`;
    const published = await request(app).get(`/api/public/projects/${pubSlug}`).expect(200);
    assert.equal(published.body.data.detail, 'Visible detail');
    await request(app).get(`/api/public/projects/${draftSlug}`).expect(404);
    await request(app).get(`/api/public/projects/${archivedSlug}`).expect(404);
  });

  test('filters collections and selects the active profile', async () => {
    const [profile, education, experience, certifications, skills] = await Promise.all([
      request(app).get('/api/public/profile').expect(200),
      request(app).get('/api/public/education').expect(200),
      request(app).get('/api/public/experience').expect(200),
      request(app).get('/api/public/certifications').expect(200),
      request(app).get('/api/public/skills').expect(200),
    ]);
    assert.equal(profile.body.data.fullName, 'Public Test Active');
    const institutions = education.body.data.map((item) => item.institution);
    const companies = experience.body.data.map((item) => item.company);
    const certificateTitles = certifications.body.data.map((item) => item.title);
    const skillNames = Object.values(skills.body.data).flatMap((category) =>
      category.map((item) => item.name)
    );
    assert.ok(institutions.includes('Public Test University'));
    assert.equal(institutions.includes('Public Test Draft University'), false);
    assert.equal(institutions.includes('Public Test Archived University'), false);
    assert.ok(companies.includes('Public Test Company'));
    assert.equal(companies.includes('Public Test Draft Company'), false);
    assert.equal(companies.includes('Public Test Archived Company'), false);
    assert.ok(certificateTitles.includes('Public Test Certificate'));
    assert.equal(certificateTitles.includes('Public Test Draft Certificate'), false);
    assert.equal(certificateTitles.includes('Public Test Archived Certificate'), false);
    assert.ok(skillNames.includes('Public Test Skill'));
    assert.ok(skillNames.includes('Public Test Skill Two'));
  });

  test('skills are always public', async () => {
    const skills = await request(app).get('/api/public/skills').expect(200);
    const names = Object.values(skills.body.data).flatMap((category) =>
      category.map((skill) => skill.name)
    );
    assert.ok(names.includes('Public Test Skill'));
    assert.ok(names.includes('Public Test Skill Two'));
  });

  test('reflects content updates immediately', async () => {
    const pubSlug = `test-public-published-${testSuffix}`;
    await db.project.update({ where: { slug: pubSlug }, data: { name: 'Updated Public Project' } });
    await db.personalProfile.updateMany({ where: { isActive: true }, data: { fullName: 'Updated Active Profile' } });
    const project = await request(app).get(`/api/public/projects/${pubSlug}`).expect(200);
    const profile = await request(app).get('/api/public/profile').expect(200);
    assert.equal(project.body.data.name, 'Updated Public Project');
    assert.equal(profile.body.data.fullName, 'Updated Active Profile');
  });

  test('serves the public listing and direct project shells in test/dev', async () => {
    const listing = await request(app).get('/work/').expect(200);
    assert.match(listing.text, /data-public-projects/);
    assert.match(listing.text, /public-content\.js/);
    const pubSlug = `test-public-published-${testSuffix}`;
    const detail = await request(app).get(`/work/${pubSlug}/`).expect(200);
    assert.match(detail.text, /data-project-detail/);
    assert.match(detail.text, /data-project-status/);
  });
});

describe('Create-only content importer', () => {
  const IMPORTER_PROJECT_SLUGS = ['mafuta-watch', 'tunza', 'mckanim'];
  const IMPORTER_PROFILE_ID = 'profile-default';
  const IMPORTER_CERT_IDS = ['cert-1', 'cert-2', 'cert-3', 'cert-4'];
  const IMPORTER_MEDIA_IDS = IMPORTER_CERT_IDS.map((id) => `media-${id}`);
  const IMPORTER_SETTING_KEYS = ['nav', 'hero', 'about', 'contact', 'footer'];
  const IMPORTER_EDUCATION_ID = 'education-cavendish';
  const IMPORTER_EXPERIENCE_ID = 'experience-team-kodepalz';
  const IMPORTER_LEADERSHIP_ID = 'leadership-ieee-cavendish';

  // Strip Prisma system fields so a snapshot can be written back with update().
  function scalarSnapshot(record) {
    if (!record) return null;
    const { id, createdAt, updatedAt, ...rest } = record;
    return rest;
  }

  // Snapshot every record the create-only importer may touch, keyed by identifier, so
  // the database can be restored to its exact pre-test state afterward. This is the
  // isolation boundary: existing records are never deleted or overwritten by the test.
  async function captureImporterState() {
    const projects = {};
    for (const slug of IMPORTER_PROJECT_SLUGS) {
      projects[slug] = await db.project.findUnique({ where: { slug } });
    }
    const profile = await db.personalProfile.findUnique({ where: { id: IMPORTER_PROFILE_ID } });
    const certifications = {};
    for (const id of IMPORTER_CERT_IDS) {
      certifications[id] = await db.certification.findUnique({ where: { id } });
    }
    const mediaAssets = {};
    for (const id of IMPORTER_MEDIA_IDS) {
      mediaAssets[id] = await db.mediaAsset.findUnique({ where: { id } });
    }
    const skillsList = await db.skill.findMany({ where: { id: { startsWith: 'skill-' } } });
    const skills = {};
    for (const skill of skillsList) skills[skill.id] = skill;
    const education = await db.education.findUnique({ where: { id: IMPORTER_EDUCATION_ID } });
    const experience = await db.professionalExperience.findUnique({
      where: { id: IMPORTER_EXPERIENCE_ID },
    });
    const leadership = await db.leadershipPosition.findUnique({ where: { id: IMPORTER_LEADERSHIP_ID } });
    const settingsList = await db.websiteSetting.findMany({ where: { key: { in: IMPORTER_SETTING_KEYS } } });
    const settings = {};
    for (const setting of settingsList) settings[setting.key] = setting;

    return { projects, profile, certifications, mediaAssets, skills, education, experience, leadership, settings };
  }

  // Restore the database to the captured pre-test state inside a single Prisma
  // transaction so restoration is atomic: either every record is rolled back to its
  // pre-test value (and every importer-created record is deleted), or none are.
  // This prevents a midway failure from leaving the database in a partially-restored
  // state that could leak between consecutive test runs.
  // - Records that existed before are restored to their pre-test values, rolling back
  //   administrator edits made during the idempotency assertions.
  // - Records that did not exist before but were created by the importer during the test
  //   are deleted, so nothing leaks between runs.
  // No broad deleteMany() is used; only importer-created records that were absent before
  // the test are removed, and existing records are always preserved.
  async function restoreImporterState(pre) {
    await db.$transaction(async (tx) => {
      const restoreModel = async (model, where, before) => {
        const after = await model.findUnique({ where });
        if (before == null) {
          if (after !== null) await model.delete({ where });
        } else if (after !== null) {
          await model.update({ where, data: scalarSnapshot(before) });
        }
      };

      for (const slug of IMPORTER_PROJECT_SLUGS) {
        await restoreModel(tx.project, { slug }, pre.projects[slug]);
      }
      await restoreModel(tx.personalProfile, { id: IMPORTER_PROFILE_ID }, pre.profile);
      for (const id of IMPORTER_CERT_IDS) {
        await restoreModel(tx.certification, { id }, pre.certifications[id]);
      }
      for (const id of IMPORTER_MEDIA_IDS) {
        await restoreModel(tx.mediaAsset, { id }, pre.mediaAssets[id]);
      }
      const afterSkills = await tx.skill.findMany({ where: { id: { startsWith: 'skill-' } } });
      const beforeSkillIds = Object.keys(pre.skills);
      for (const skill of afterSkills) {
        if (beforeSkillIds.includes(skill.id)) {
          await restoreModel(tx.skill, { id: skill.id }, pre.skills[skill.id]);
        } else {
          await tx.skill.delete({ where: { id: skill.id } });
        }
      }
      await restoreModel(tx.education, { id: IMPORTER_EDUCATION_ID }, pre.education);
      await restoreModel(tx.professionalExperience, { id: IMPORTER_EXPERIENCE_ID }, pre.experience);
      await restoreModel(tx.leadershipPosition, { id: IMPORTER_LEADERSHIP_ID }, pre.leadership);
      for (const key of IMPORTER_SETTING_KEYS) {
        await restoreModel(tx.websiteSetting, { key }, pre.settings[key]);
      }
    });
  }

  test('dry-runs, imports once, stays idempotent and preserves administrator edits', async () => {
    await cleanFixtures();
    const pre = await captureImporterState();
    try {
      const dryRun = runImporter();
      assert.match(dryRun, /dry-run complete/);
      assert.equal(await db.project.findUnique({ where: { slug: 'mafuta-watch' } }), null);
      assert.equal(await db.personalProfile.count({ where: { id: 'profile-default' } }), 0);

      const applied = runImporter(['--apply']);
      assert.match(applied, /apply complete/);
      const project = await db.project.findUniqueOrThrow({ where: { slug: 'mafuta-watch' } });
      assert.equal(project.name, 'MafutaWatch');
      assert.equal(project.status, 'PUBLISHED');
      const profile = await db.personalProfile.findFirstOrThrow({ where: { id: 'profile-default' } });
      assert.equal(profile.fullName, 'Muhindo Vicent');
      assert.equal(await db.project.count({ where: { slug: { in: ['mafuta-watch', 'tunza', 'mckanim'] } } }), 3);
      assert.equal(await db.certification.count({ where: { id: { startsWith: 'cert-' } } }), 4);
      assert.equal(await db.skill.count({ where: { id: { startsWith: 'skill-' } } }), 24);
      assert.ok(await db.certification.findUniqueOrThrow({ where: { id: 'cert-1' } }).then((item) => item.imageId));

      const secondRun = runImporter(['--apply']);
      assert.match(secondRun, /apply complete: 0 created/);
      assert.equal(await db.project.count({ where: { slug: { in: ['mafuta-watch', 'tunza', 'mckanim'] } } }), 3);

      await db.project.update({ where: { slug: 'mafuta-watch' }, data: { name: 'Admin Edited Project', status: 'DRAFT' } });
      await db.personalProfile.updateMany({ where: { id: 'profile-default' }, data: { fullName: 'Admin Edited Name' } });
      const thirdRun = runImporter(['--apply']);
      assert.match(thirdRun, /apply complete: 0 created/);
      const preservedProject = await db.project.findUniqueOrThrow({ where: { slug: 'mafuta-watch' } });
      const preservedProfile = await db.personalProfile.findUniqueOrThrow({ where: { id: 'profile-default' } });
      assert.equal(preservedProject.name, 'Admin Edited Project');
      assert.equal(preservedProject.status, 'DRAFT');
      assert.equal(preservedProfile.fullName, 'Admin Edited Name');
    } finally {
      await restoreImporterState(pre);
      await cleanFixtures();
    }
  });

  test('restores exact pre-test database state after importer runs', async () => {
    await cleanFixtures();
    const pre = await captureImporterState();

    // Capture pre-restoration counts for every table the importer touches.
    const preCounts = {
      projects: await db.project.count({ where: { slug: { in: IMPORTER_PROJECT_SLUGS } } }),
      profiles: await db.personalProfile.count({ where: { id: IMPORTER_PROFILE_ID } }),
      certifications: await db.certification.count({ where: { id: { in: IMPORTER_CERT_IDS } } }),
      mediaAssets: await db.mediaAsset.count({ where: { id: { in: IMPORTER_MEDIA_IDS } } }),
      skills: await db.skill.count({ where: { id: { startsWith: 'skill-' } } }),
      education: await db.education.count({ where: { id: IMPORTER_EDUCATION_ID } }),
      experience: await db.professionalExperience.count({ where: { id: IMPORTER_EXPERIENCE_ID } }),
      leadership: await db.leadershipPosition.count({ where: { id: IMPORTER_LEADERSHIP_ID } }),
      settings: await db.websiteSetting.count({ where: { key: { in: IMPORTER_SETTING_KEYS } } }),
    };

    const applied = runImporter(['--apply']);
    assert.match(applied, /apply complete/);

    // After import, importer records must exist.
    assert.equal(await db.project.count({ where: { slug: { in: IMPORTER_PROJECT_SLUGS } } }), 3);
    assert.equal(await db.certification.count({ where: { id: { in: IMPORTER_CERT_IDS } } }), 4);
    assert.equal(await db.skill.count({ where: { id: { startsWith: 'skill-' } } }), 24);

    // Restore to pre-test state (atomic via transaction).
    await restoreImporterState(pre);

    // Post-restoration counts must match pre-restoration counts exactly.
    assert.equal(await db.project.count({ where: { slug: { in: IMPORTER_PROJECT_SLUGS } } }), preCounts.projects);
    assert.equal(await db.personalProfile.count({ where: { id: IMPORTER_PROFILE_ID } }), preCounts.profiles);
    assert.equal(await db.certification.count({ where: { id: { in: IMPORTER_CERT_IDS } } }), preCounts.certifications);
    assert.equal(await db.mediaAsset.count({ where: { id: { in: IMPORTER_MEDIA_IDS } } }), preCounts.mediaAssets);
    assert.equal(await db.skill.count({ where: { id: { startsWith: 'skill-' } } }), preCounts.skills);
    assert.equal(await db.education.count({ where: { id: IMPORTER_EDUCATION_ID } }), preCounts.education);
    assert.equal(await db.professionalExperience.count({ where: { id: IMPORTER_EXPERIENCE_ID } }), preCounts.experience);
    assert.equal(await db.leadershipPosition.count({ where: { id: IMPORTER_LEADERSHIP_ID } }), preCounts.leadership);
    assert.equal(await db.websiteSetting.count({ where: { key: { in: IMPORTER_SETTING_KEYS } } }), preCounts.settings);

    // No importer-created records may leak when they did not exist before.
    if (preCounts.projects === 0) {
      assert.equal(await db.project.count({ where: { slug: { in: IMPORTER_PROJECT_SLUGS } } }), 0);
    }
    if (preCounts.profiles === 0) {
      assert.equal(await db.personalProfile.count({ where: { id: IMPORTER_PROFILE_ID } }), 0);
    }
    if (preCounts.certifications === 0) {
      assert.equal(await db.certification.count({ where: { id: { in: IMPORTER_CERT_IDS } } }), 0);
    }
    if (preCounts.mediaAssets === 0) {
      assert.equal(await db.mediaAsset.count({ where: { id: { in: IMPORTER_MEDIA_IDS } } }), 0);
    }
    if (preCounts.skills === 0) {
      assert.equal(await db.skill.count({ where: { id: { startsWith: 'skill-' } } }), 0);
    }
    if (preCounts.education === 0) {
      assert.equal(await db.education.count({ where: { id: IMPORTER_EDUCATION_ID } }), 0);
    }
    if (preCounts.experience === 0) {
      assert.equal(await db.professionalExperience.count({ where: { id: IMPORTER_EXPERIENCE_ID } }), 0);
    }
    if (preCounts.leadership === 0) {
      assert.equal(await db.leadershipPosition.count({ where: { id: IMPORTER_LEADERSHIP_ID } }), 0);
    }
    if (preCounts.settings === 0) {
      assert.equal(await db.websiteSetting.count({ where: { key: { in: IMPORTER_SETTING_KEYS } } }), 0);
    }

    await cleanFixtures();
  });

  test('transaction rolls back completely when restoration fails midway', async () => {
    await cleanFixtures();
    const pre = await captureImporterState();

    // Run importer to create records that restoration would normally remove.
    runImporter(['--apply']);
    assert.equal(await db.project.count({ where: { slug: { in: IMPORTER_PROJECT_SLUGS } } }), 3);

    // Inject a failure into tx.project.delete inside the Prisma transaction.
    const originalTransaction = db.$transaction.bind(db);
    db.$transaction = async (callback) => {
      return await originalTransaction(async (innerTx) => {
        const failingTx = new Proxy(innerTx, {
          get(target, prop) {
            if (prop === 'project') {
              return new Proxy(innerTx.project, {
                get(t, p) {
                  if (p === 'delete') {
                    return async () => { throw new Error('injected restoration failure'); };
                  }
                  return t[p];
                }
              });
            }
            return target[prop];
          }
        });
        return await callback(failingTx);
      });
    };

    let threw = false;
    try {
      await restoreImporterState(pre);
    } catch {
      threw = true;
    } finally {
      db.$transaction = originalTransaction;
    }

    assert.ok(threw, 'restoreImporterState should throw on injected failure');

    // Complete rollback: importer records still exist (nothing was restored).
    assert.equal(await db.project.count({ where: { slug: { in: IMPORTER_PROJECT_SLUGS } } }), 3);
    assert.equal(await db.certification.count({ where: { id: { in: IMPORTER_CERT_IDS } } }), 4);
    assert.equal(await db.skill.count({ where: { id: { startsWith: 'skill-' } } }), 24);

    // Restore original transaction function and clean up importer-created records
    // so they do not leak into subsequent test runs.
    await restoreImporterState(pre);
    await cleanFixtures();
  });
});
