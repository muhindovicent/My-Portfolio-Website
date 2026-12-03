(() => {
  'use strict';

  const API_BASE = '/api/public';
  const CACHE_TTL_MS = 5 * 60 * 1000; // short-lived cache; refreshed after publishing
  const REQUEST_TIMEOUT_MS = 10000;

  const cache = new Map();

  function cacheGet(key) {
    const entry = cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiry) {
      cache.delete(key);
      return null;
    }
    return entry.value;
  }

  function cacheSet(key, value, ttl) {
    cache.set(key, { value, expiry: Date.now() + (ttl || CACHE_TTL_MS) });
  }

  function setText(el, value) {
    if (!el) return;
    el.textContent = value == null || value === '' ? '' : String(value);
  }

  function setAttr(el, name, value) {
    if (!el) return;
    if (value == null || value === '') el.removeAttribute(name);
    else el.setAttribute(name, String(value));
  }

  function qs(sel, root) {
    return (root || document).querySelector(sel);
  }

  function create(tag, attrs, children) {
    const el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach((key) => setAttr(el, key, attrs[key]));
    }
    if (children) {
      children.forEach((child) => {
        if (child instanceof Node) el.appendChild(child);
        else el.appendChild(document.createTextNode(String(child)));
      });
    }
    return el;
  }

  function sectionState(container, state, message) {
    if (!container) return;
    while (container.firstChild) container.removeChild(container.firstChild);
    container.setAttribute('data-state', state);
    const p = document.createElement('p');
    p.className = 'content-' + state;
    p.textContent = message || '';
    container.appendChild(p);
  }

  // --- Fetch layer ---------------------------------------------------------

  async function fetchJson(path, options = {}) {
    const cacheKey = options.cacheKey;
    const ttl = options.ttl || CACHE_TTL_MS;

    if (cacheKey) {
      const cached = cacheGet(cacheKey);
      if (cached != null) return { data: cached, fromCache: true, error: null };
    }

    let controller;
    try {
      controller = new AbortController();
    } catch (e) {
      controller = null;
    }
    const timer = setTimeout(() => { if (controller) controller.abort(); }, REQUEST_TIMEOUT_MS);

    try {
      const res = await fetch(API_BASE + path, { signal: controller ? controller.signal : undefined });
      clearTimeout(timer);
      if (!res.ok) throw new Error('API responded ' + res.status);
      const json = await res.json();
      if (cacheKey && json && json.data != null) cacheSet(cacheKey, json.data, ttl);
      return { data: json && json.data, fromCache: false, error: null };
    } catch (err) {
      clearTimeout(timer);
      return { data: null, fromCache: false, error: err };
    }
  }

  // --- Rendering helpers ---------------------------------------------------

  function renderProfile(profile) {
    if (!profile) return;
    setText(qs('[data-field="profile.name"]'), profile.fullName);
    setText(qs('[data-field="profile.title"]'), profile.title);
    setText(qs('[data-field="profile.bio"]'), profile.bio);
    setText(qs('[data-field="profile.location"]'), profile.location);

    const avatar = qs('[data-field="profile.avatar"]');
    if (avatar && profile.avatar) {
      setAttr(avatar, 'src', profile.avatar.url);
      setAttr(avatar, 'alt', profile.avatar.alt || profile.fullName || '');
      avatar.removeAttribute('hidden');
    }

    const github = qs('[data-field="profile.social.github"]');
    if (github && profile.github) {
      setAttr(github, 'href', profile.github);
      setText(github, 'GitHub ↗');
      github.removeAttribute('hidden');
    }
    const linkedin = qs('[data-field="profile.social.linkedin"]');
    if (linkedin && profile.linkedin) {
      setAttr(linkedin, 'href', profile.linkedin);
      setText(linkedin, 'LinkedIn ↗');
      linkedin.removeAttribute('hidden');
    }
  }

  function slugClass(slug) {
    return 'project-art--' + String(slug == null ? '' : slug).replace(/[^a-z0-9-]/gi, '-');
  }

  function renderProjectCard(project, container) {
    if (!container) return;
    const a = create('a', { 'class': 'feature-project', href: '/work/' + encodeURIComponent(project.slug) + '/' });
    const art = create('div', { 'class': 'project-art ' + slugClass(project.slug) });
    art.appendChild(create('span', {}, [project.name]));
    if (project.summary) art.appendChild(create('p', {}, [project.summary]));
    if (project.mediaAsset) {
      art.appendChild(create('img', {
        src: project.mediaAsset.url,
        alt: project.mediaAsset.alt || project.name,
        loading: 'lazy'
      }));
    }
    art.appendChild(create('span', { 'class': 'project-open', 'aria-hidden': 'true' }, ['↗']));
    const cap = create('div', { 'class': 'project-caption' });
    cap.appendChild(create('h3', {}, [project.name]));
    if (project.label) cap.appendChild(create('span', {}, [project.label]));
    a.appendChild(art);
    a.appendChild(cap);
    container.appendChild(a);
  }

  function renderProjectRow(project, container) {
    if (!container) return;
    const a = create('a', { 'class': 'row', href: '/work/' + encodeURIComponent(project.slug) + '/' });
    a.appendChild(create('span', {}, [project.name]));
    a.appendChild(create('small', {}, [project.label || '']));
    a.appendChild(create('span', { 'class': 'arrow', 'aria-hidden': 'true' }, ['↗']));
    container.appendChild(a);
  }

  function renderProjectDetail(project, container) {
    if (!container) return;
    // Do not clear the container before locating child fields;
    // the container holds the [data-field="project.*"] targets.
    setText(qs('[data-field="project.name"]', container), project.name);
    setText(qs('[data-field="project.label"]', container), project.label);
    setText(qs('[data-field="project.summary"]', container), project.summary);
    setText(qs('[data-field="project.detail"]', container), project.detail);
    const img = qs('[data-field="project.image"]', container);
    if (img && project.mediaAsset) {
      setAttr(img, 'src', project.mediaAsset.url);
      setAttr(img, 'alt', project.mediaAsset.alt || project.name);
      img.removeAttribute('hidden');
    }
    const repo = qs('[data-field="project.repoUrl"]', container);
    if (repo && project.repoUrl) {
      setAttr(repo, 'href', project.repoUrl);
      repo.removeAttribute('hidden');
    }
    const demo = qs('[data-field="project.demoUrl"]', container);
    if (demo && project.demoUrl) {
      setAttr(demo, 'href', project.demoUrl);
      demo.removeAttribute('hidden');
    }
    container.removeAttribute('hidden');
  }

  function renderList(container, items, renderEmpty, renderItem) {
    if (!container) return;
    while (container.firstChild) container.removeChild(container.firstChild);
    if (!items || items.length === 0) {
      sectionState(container, 'empty', renderEmpty ? renderEmpty() : 'No content available.');
      return;
    }
    container.setAttribute('data-state', 'loaded');
    items.forEach((item, index) => {
      renderItem(item, container);
      const last = container.lastElementChild;
      if (last) {
        last.classList.add('reveal');
        last.style.setProperty('--delay', (index % 2) * 80 + 'ms');
      }
    });
  }

  // --- Reveal animation (mirrors motion.js) --------------------------------

  let revealObserver;
  function revealElement(el, index) {
    if (!el) return;
    el.classList.add('reveal');
    el.style.setProperty('--delay', (index % 2) * 80 + 'ms');
    el.addEventListener('focusin', () => el.classList.add('visible'));
    if (revealObserver) revealObserver.observe(el);
    else el.classList.add('visible');
  }
  if ('IntersectionObserver' in window) {
    revealObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.05, rootMargin: '0px 0px 30px 0px' });
  }
  try { document.documentElement.classList.add('motion-ready'); } catch (e) {}

  // --- Remote project handling (preserved from feature/portfolio-redesign) --

  const remoteList = qs('[data-public-projects]');
  const remoteDetail = qs('[data-project-detail]');

  if (remoteList) {
    remoteList.setAttribute('aria-busy', 'true');
    fetchJson('/projects', { cacheKey: 'projects:all' }).then(({ data, error }) => {
      remoteList.removeAttribute('aria-busy');
      if (error) {
        sectionState(remoteList, 'error', 'Showing the built-in project list. Live content is temporarily unavailable.');
        return;
      }
      const projects = data || [];
      if (projects.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'lead';
        empty.textContent = 'No published projects yet.';
        remoteList.appendChild(empty);
        return;
      }
      while (remoteList.firstChild) remoteList.removeChild(remoteList.firstChild);
      projects.forEach((project, index) => {
        renderProjectRow(project, remoteList);
        const last = remoteList.lastElementChild;
        if (last) {
          last.classList.add('reveal');
          last.style.setProperty('--delay', (index % 2) * 80 + 'ms');
        }
      });
    });
  }

  if (remoteDetail) {
    remoteDetail.removeAttribute('aria-busy');
    const parts = window.location.pathname.split('/').filter(Boolean);
    const slug = parts[0] === 'work' ? decodeURIComponent(parts[1] || '') : '';
    if (!slug || slug === '_project') {
      setText(qs('[data-project-name]', remoteDetail), 'Project unavailable');
      setText(qs('[data-project-detail]', remoteDetail), '');
      return;
    }
    fetchJson('/projects/' + encodeURIComponent(slug), { cacheKey: 'project:' + slug }).then(({ data, error }) => {
      if (error) {
        setText(qs('[data-project-name]', remoteDetail), 'Project unavailable');
        setText(qs('[data-project-detail]', remoteDetail), '');
        return;
      }
      setText(qs('[data-project-label]', remoteDetail), data.label || 'Work');
      setText(qs('[data-project-name]', remoteDetail), data.name);
      setText(qs('[data-project-summary]', remoteDetail), data.summary);
      setText(qs('[data-project-detail]', remoteDetail), data.detail);
      const links = qs('[data-project-links]', remoteDetail);
      if (links) {
        while (links.firstChild) links.removeChild(links.firstChild);
        if (data.demoUrl) {
          const demo = document.createElement('a');
          demo.className = 'pill';
          demo.href = data.demoUrl;
          demo.target = '_blank';
          demo.rel = 'noopener';
          demo.textContent = 'Live staging ↗';
          links.appendChild(demo);
        }
        if (data.repoUrl) {
          const repo = document.createElement('a');
          repo.className = 'text-link';
          repo.href = data.repoUrl;
          repo.target = '_blank';
          repo.rel = 'noopener';
          repo.textContent = 'View source ↗';
          links.appendChild(repo);
        }
      }
      document.title = `${data.name} · Muhindo Vicent`;
    });
  }

  // --- M3 dynamic content: all remaining categories -----------------------

  const page = (function () {
    const body = document.body;
    if (!body) return 'home';
    const dp = body.getAttribute('data-page');
    if (dp) return dp;
    const path = window.location.pathname;
    if (path === '/' || path === '/index.html') return 'home';
    if (path === '/work/' || path === '/work/index.html') return 'work';
    if (path === '/experience/' || path === '/experience/index.html') return 'experience';
    if (path === '/about/' || path === '/about/index.html') return 'about';
    if (path.indexOf('/work/') === 0 && path.indexOf('/work/', 1) !== 0) return 'project';
    return 'page';
  })();

  const pending = [];

  // Profile (home + about)
  if (page === 'home' || page === 'about') {
    const profileCont = qs('[data-section="profile"]');
    if (profileCont) sectionState(profileCont, 'loading', 'Loading profile…');
    pending.push(fetchJson('/profile', { cacheKey: 'profile' }).then(({ data, error }) => {
      if (error) {
        const cont = qs('[data-section="profile"]');
        if (cont) sectionState(cont, 'error', 'Unable to load profile right now.');
        return;
      }
      renderProfile(data);
    }));
  }

  if (page === 'home') {
    const cont = qs('[data-list="featured.projects"]');
    if (cont) sectionState(cont, 'loading', 'Loading featured projects…');
    pending.push(fetchJson('/projects?featured=true', { cacheKey: 'projects:featured' }).then(({ data, error }) => {
      if (!cont) return;
      if (error) {
        sectionState(cont, 'error', 'Unable to load featured projects right now.');
        return;
      }
      renderList(cont, data || [], () => 'No featured projects.', renderProjectCard);
    }));
  }

  if (page === 'work') {
    // Remote already handles [data-public-projects] above.
    // Also support [data-list="projects"] if present.
    const cont = qs('[data-list="projects"]');
    if (cont) sectionState(cont, 'loading', 'Loading projects…');
    pending.push(fetchJson('/projects', { cacheKey: 'projects:all' }).then(({ data, error }) => {
      if (!cont) return;
      if (error) {
        // Deliberate fallback: show any previously cached data, clearly marked as stale.
        let stale = null;
        try { stale = cache.get('projects:all'); } catch (e) {}
        if (stale && stale.value && stale.value.length > 0) {
          renderList(cont, stale.value, () => 'No projects published yet.', renderProjectRow);
          const note = document.createElement('p');
          note.className = 'content-cached';
          note.textContent = 'Showing cached project data (may be stale). Live content is temporarily unavailable.';
          cont.appendChild(note);
          return;
        }
        sectionState(cont, 'error', 'Unable to load projects right now. Please try again later.');
        return;
      }
      renderList(cont, data || [], () => 'No projects published yet.', renderProjectRow);
    }));
  }

  if (page === 'project' && !remoteDetail) {
    const match = window.location.pathname.match(/\/work\/([^\/]+)\/?/);
    if (match) {
      const cont = qs('[data-project-container]') || qs('main');
      pending.push(fetchJson('/projects/' + encodeURIComponent(match[1]), { cacheKey: 'project:' + match[1] }).then(({ data, error }) => {
        if (!cont) return;
        if (error) {
          sectionState(cont, 'error', 'Unable to load project right now.');
          return;
        }
        renderProjectDetail(data, cont);
        document.title = `${data.name} · Muhindo Vicent`;
      }));
    }
  }

  if (page === 'experience') {
    pending.push(fetchJson('/experience', { cacheKey: 'experience' }).then(({ data, error }) => {
      const cont = qs('[data-list="experience"]');
      if (!cont) return;
      if (error) {
        sectionState(cont, 'error', 'Unable to load experience right now.');
        return;
      }
      renderList(cont, data || [], () => 'No experience published yet.', (item, c) => {
        const article = create('article', { 'class': 'experience-item' });
        const div = create('div');
        const eyebrow = create('p', { 'class': 'eyebrow' }, [(item.startDate || '') + ' · ' + (item.company || '')]);
        div.appendChild(eyebrow);
        div.appendChild(create('h2', {}, [item.role]));
        if (item.current) {
          const badge = create('span', { 'class': 'badge current' }, ['Current']);
          div.appendChild(badge);
        }
        if (item.location) div.appendChild(create('p', {}, [item.location]));
        if (item.description) div.appendChild(create('p', {}, [item.description]));
        article.appendChild(div);
        c.appendChild(article);
      });
    }));
    pending.push(fetchJson('/education', { cacheKey: 'education' }).then(({ data, error }) => {
      const cont = qs('[data-list="education"]');
      if (!cont) return;
      if (error) {
        sectionState(cont, 'error', 'Unable to load education right now.');
        return;
      }
      renderList(cont, data || [], () => 'No education published yet.', (item, c) => {
        const article = create('article', { 'class': 'education-item' });
        const div = create('div');
        const eyebrow = create('p', { 'class': 'eyebrow' }, [(item.startDate || '') + ' · ' + (item.institution || '')]);
        div.appendChild(eyebrow);
        div.appendChild(create('h2', {}, [item.degree]));
        if (item.fieldOfStudy) div.appendChild(create('p', {}, [item.fieldOfStudy]));
        article.appendChild(div);
        c.appendChild(article);
      });
    }));
    pending.push(fetchJson('/certifications', { cacheKey: 'certifications' }).then(({ data, error }) => {
      const cont = qs('[data-list="certifications"]');
      if (!cont) return;
      if (error) {
        sectionState(cont, 'error', 'Unable to load certifications right now.');
        return;
      }
      renderList(cont, data || [], () => 'No certifications published yet.', (item, c) => {
        const article = create('article', { 'class': 'credential' });
        const div = create('div');
        const eyebrow = create('p', { 'class': 'eyebrow' }, [(item.date || '') + ' · ' + (item.issuer || '')]);
        div.appendChild(eyebrow);
        div.appendChild(create('h2', {}, [item.title]));
        if (item.description) div.appendChild(create('p', {}, [item.description]));
        if (item.mediaAsset) {
          const link = create('a', { href: item.mediaAsset.url, target: '_blank', rel: 'noopener' }, ['View certificate ↗']);
          link.className = 'text-link';
          div.appendChild(link);
          const imgLink = create('a', { href: item.mediaAsset.url, target: '_blank', rel: 'noopener' });
          imgLink.appendChild(create('img', {
            src: item.mediaAsset.url,
            alt: item.mediaAsset.alt || item.title + ' certificate',
            loading: 'lazy'
          }));
          article.appendChild(div);
          article.appendChild(imgLink);
        } else {
          article.appendChild(div);
        }
        c.appendChild(article);
      });
    }));
    pending.push(fetchJson('/recognition', { cacheKey: 'recognition' }).then(({ data, error }) => {
      const cont = qs('[data-list="recognition"]');
      if (!cont) return;
      if (error) {
        sectionState(cont, 'error', 'Unable to load recognition right now.');
        return;
      }
      renderList(cont, data || [], () => 'No recognition published yet.', (item, c) => {
        const article = create('article', { 'class': 'credential' });
        const div = create('div');
        const eyebrow = create('p', { 'class': 'eyebrow' }, [(item.date || '') + ' · ' + (item.issuer || '')]);
        div.appendChild(eyebrow);
        div.appendChild(create('h2', {}, [item.title]));
        if (item.description) div.appendChild(create('p', {}, [item.description]));
        if (item.image) {
          const link = create('a', { href: item.image.url, target: '_blank', rel: 'noopener' }, ['View recognition ↗']);
          link.className = 'text-link';
          div.appendChild(link);
          const imgLink = create('a', { href: item.image.url, target: '_blank', rel: 'noopener' });
          imgLink.appendChild(create('img', {
            src: item.image.url,
            alt: item.image.alt || item.title + ' recognition',
            loading: 'lazy'
          }));
          article.appendChild(div);
          article.appendChild(imgLink);
        } else {
          article.appendChild(div);
        }
        c.appendChild(article);
      });
    }));
    pending.push(fetchJson('/leadership', { cacheKey: 'leadership' }).then(({ data, error }) => {
      const cont = qs('[data-list="leadership"]');
      if (!cont) return;
      if (error) {
        sectionState(cont, 'error', 'Unable to load leadership right now.');
        return;
      }
      renderList(cont, data || [], () => 'No leadership roles published yet.', (item, c) => {
        const article = create('article', { 'class': 'leadership-item' });
        const div = create('div');
        const eyebrow = create('p', { 'class': 'eyebrow' }, [(item.startDate || '') + ' · ' + (item.organization || '')]);
        div.appendChild(eyebrow);
        div.appendChild(create('h2', {}, [item.position]));
        if (item.description) div.appendChild(create('p', {}, [item.description]));
        article.appendChild(div);
        c.appendChild(article);
      });
    }));
  }

  if (page === 'about') {
    pending.push(fetchJson('/skills', { cacheKey: 'skills' }).then(({ data, error }) => {
      const cont = qs('[data-list="skills"]');
      if (!cont) return;
      if (error) {
        sectionState(cont, 'error', 'Unable to load skills right now.');
        return;
      }
      const grouped = data || {};
      const cats = Object.keys(grouped).sort();
      if (cats.length === 0) {
        sectionState(cont, 'empty', 'No skills published yet.');
        return;
      }
      cont.setAttribute('data-state', 'loaded');
      while (cont.firstChild) cont.removeChild(cont.firstChild);
      cats.forEach((cat, ci) => {
        const section = create('section');
        section.classList.add('reveal');
        section.style.setProperty('--delay', (ci % 2) * 80 + 'ms');
        const heading = create('h3', {}, [cat]);
        section.appendChild(heading);
        const ul = create('ul');
        grouped[cat].forEach((skill, si) => {
          ul.appendChild(create('li', {}, [skill.name]));
        });
        section.appendChild(ul);
        cont.appendChild(section);
      });
    }));
  }

  Promise.all(pending).catch(() => {
    // Individual errors are already handled; safety net.
  });

})();
