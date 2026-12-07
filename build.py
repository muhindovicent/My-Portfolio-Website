from pathlib import Path
from html import escape

out = Path('dist')
projects = [
    ('mafuta-watch', 'MafutaWatch', 'Fuel price transparency', 'A Uganda-focused web platform for exploring fuel stations and fuel price information.', 'The product brings station discovery and public price information into one interface. The staging site is available to explore.', 'https://github.com/muhindovicent/Fuel-Monitoring-System-Uganda', 'https://mafuta-watch-staging.vercel.app/'),
    ('tunza', 'Tunza', 'Maternal health · SMS', 'An SMS companion designed to send pregnancy guidance and appointment reminders.', 'The project focuses on reaching people through SMS. Pregnancy guidance and appointment reminders are the initial workflows, with pilot work planned.', 'https://github.com/muhindovicent/TUNZA-SMS-COMPANION-PROJECT', ''),
    ('mckanim', 'McKanim Restaurant', 'Restaurant · Web experience', 'A responsive restaurant website for browsing the menu and exploring the venue.', 'The website brings the menu, gallery, and reservation entry point together. Its design focuses on making the restaurant easy to explore on a phone.', 'https://github.com/muhindovicent/McKanim-restaurant-website', ''),
]
nav = [('Work', '/work/'), ('Experience', '/experience/'), ('About', '/about/'), ('Contact', '/contact/')]
github = 'https://github.com/muhindovicent'

PAGE_NAMES = {
    '/': 'home',
    '/work/': 'work',
    '/experience/': 'experience',
    '/about/': 'about',
    '/contact/': 'contact',
}

def page_name_for(path):
    if path in PAGE_NAMES:
        return PAGE_NAMES[path]
    if path.startswith('/work/') and path.count('/') >= 3:
        return 'project'
    return 'page'

def page(path, title, body, page_name=None):
    links = ''.join(
        f'<a href="{url}"{" aria-current=page" if path == url else ""}>{label}</a>'
        for label, url in nav
    )
    if page_name is None:
        page_name = page_name_for(path)
    target = out / path.strip('/') / 'index.html'
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{escape(title)} · Muhindo Vicent</title>
<meta name="description" content="The engineering portfolio of Muhindo Vicent, software engineer and web developer in Uganda.">
<link rel="stylesheet" href="/style.css"></head>
<body class="{'home' if path == '/' else ''}" data-page="{escape(page_name)}">
<a class="skip" href="#main">Skip to content</a>
<header><a class="brand" href="/">● &nbsp; Muhindo Vicent</a><nav aria-label="Main navigation">{links}</nav><button class="menu-toggle" aria-expanded="false" aria-label="Open navigation">MENU ☰</button></header>
<main id="main">{body}</main>
<footer><div class="wrap"><p>Have a project in mind?</p><a class="footer-title" href="/contact/">Let’s talk. <span aria-hidden="true">↗</span></a><div class="footer-meta"><span>Muhindo Vicent · Uganda</span><a href="mailto:muhindovicent27@gmail.com">Email</a><a href="https://www.linkedin.com/in/muhindo-vicent-a53542382/">LinkedIn</a><a href="{github}">GitHub ↗</a></div></div></footer>
<script src="/motion.js" defer></script><script type="module" src="/public-content.js"></script></body></html>""", encoding='utf-8')

page('/', 'Portfolio', f"""
<section class="hero">
<div class="hero-copy"><p class="intro" data-field="profile.name">Hello, I’m Vicent.</p><h1 data-field="profile.title">SOFTWARE<br><em>& Full-Stack</em><br>DEVELOPER</h1><p class="hero-description">Thoughtful interfaces.<br>Connected systems.<br>Built with purpose.</p><a class="pill" href="/work/">Explore my work <span>↗</span></a></div>
<figure class="hero-art"><img src="/images/01-259171.jpg" alt="Muhindo Vicent" fetchpriority="high" data-field="profile.avatar"><figcaption data-field="profile.location">Muhindo Vicent · Uganda</figcaption></figure>
<aside class="hero-aside"><div><strong data-field="profile.location">Uganda</strong><span>Based in East Africa</span></div><a href="/work/"><strong>Web</strong><span>Selected projects</span></a><a href="/experience/"><strong>Beyond code</strong><span>Experience & credentials</span></a><a data-field="profile.social.github" href="{github}"><strong>GitHub ↗</strong><span>Explore my work</span></a></aside>
</section>
<section class="disciplines"><div><h2>WEB DEVELOPMENT</h2><p>Interfaces that make information easy to explore.</p></div><div><h2>BACKEND SYSTEMS</h2><p>The services and logic behind the experience.</p></div><div><h2>DATABASES</h2><p>Organizing the information applications rely on.</p></div><div><h2>NETWORKING</h2><p>An ongoing interest in how systems connect.</p></div></section>
<section class="bio"><h2>BUILDING SOFTWARE<br>FOR EVERYDAY<br><em>possibilities.</em></h2><div><p data-field="profile.bio">I’m Muhindo Vicent, a software engineer and web developer interested in practical problems and the people who experience them.</p><p class="secondary">My work explores public information, healthcare communication, and digital experiences for businesses.</p><a class="text-link" href="/about/">A little more about me ↗</a></div></section>
<section class="projects"><div class="section-title"><h2>SELECTED WORK</h2><p>A closer look at what I’m building.</p></div>
<div data-list="featured.projects" class="project-pair"><p class="content-loading">Loading featured projects…</p></div>
</section>
<section class="experience-strip"><h2>THE PERSON<br><em>behind the work.</em></h2><div><p>Explore my experience, volunteering, and professional learning.</p><a class="pill" href="/experience/">Experience & certifications ↗</a></div></section>
""", page_name='home')

page('/work/', 'Work', f'<section class="wrap inner"><h1>Selected work</h1><p class="lead">Explore my web projects and the problems they address.</p><div data-list="projects" data-public-projects class="list"><p class="content-loading">Loading projects…</p></div></section>', page_name='work')

for slug, name, label, summary, detail, repo, demo in projects:
    page(f'/work/{slug}/', name, f'''<article class="wrap inner case" data-project-container data-project-slug="{slug}"><a href="/work/">← All work</a>
<p class="eyebrow" data-project-label data-field="project.label">{label}</p><h1 data-project-name data-field="project.name">{name}</h1><p class="lead" data-project-summary data-field="project.summary">{summary}</p>
<img data-field="project.image" src="" alt="" loading="lazy" hidden style="max-width:100%;height:auto;display:block;margin:1rem 0;">
<div class="actions" data-project-links></div>
<section class="case-body"><h2>Project overview</h2><p data-field="project.detail">{detail}</p></section>
<p class="content-status" data-project-status role="status" hidden></p></article>''', page_name='project')

page('/work/_project/', 'Project', '''<article class="wrap inner case" data-project-container aria-busy="true"><a href="/work/">← All work</a>
<p class="eyebrow" data-project-label>Work</p><h1 data-field="project.name">Loading project…</h1><p class="lead" data-field="project.summary"></p>
<img data-field="project.image" src="" alt="" loading="lazy" hidden style="max-width:100%;height:auto;display:block;margin:1rem 0;">
<div class="actions" data-project-links></div>
<section class="case-body"><h2>Project overview</h2><p data-field="project.detail" data-project-detail></p></section>
<p class="content-status" data-project-status role="status" hidden></p></article>''', page_name='project')

page('/experience/','Experience & recognition',f'<section class="inner"><h1>Experience<br><em>& recognition.</em></h1><p class="lead">Community service, teamwork, and leadership development alongside software engineering.</p><div data-list="experience" class="credentials"><p class="content-loading">Loading experience…</p></div><div data-list="education" class="credentials"><p class="content-loading">Loading education…</p></div><div data-list="certifications" class="credentials"><p class="content-loading">Loading certifications…</p></div><div data-list="recognition" class="credentials"><p class="content-loading">Loading recognition…</p></div><div data-list="leadership" class="credentials"><p class="content-loading">Loading leadership…</p></div></section>', page_name='experience')
page('/about/','About',f"""<section class="inner"><p class="eyebrow">MUHINDO VICENT · UGANDA</p><h1>Curiosity into<br><em>working software.</em></h1><div class="about-layout"><div><p class="lead" data-field="profile.bio">I’m a Software Engineer & Full-Stack Web Developer specializing in software engineering, UI/UX design, and systems development.</p><div class="case-body"><h2>What drives my work</h2><p>I’m interested in understanding problems, questioning assumptions, and turning ideas into useful digital experiences. My work spans web interfaces, backend services, and the databases that connect them.</p><h2>Learning through practice</h2><p>I am pursuing a Bachelor of Software Engineering at Cavendish University Uganda. My interests include innovation, emerging technologies, and computer networking. I develop my skills through projects, technical study, and hands-on practice.</p><h2>Community & collaboration</h2><p>As part of Team Kodepalz, I earned third place in the November 2026 IEEE Cavendish University Student Branch and CUUCSA launch hackathon. I also volunteered at the launch. My earlier experience includes cancer awareness work recognized in 2023 and an Educate! leadership and entrepreneurship programme completed at Nyakasura School in 2022.</p><h2>Beyond technology</h2><p>I enjoy novels and history, and I value critical thinking, creativity, and continuous learning. These interests shape how I explore ideas and approach unfamiliar problems.</p><a class="text-link" href="/experience/">View experience & recognition ↗</a></div></div><figure class="about-photo"><img src="/images/02-299423.jpg" alt="Muhindo Vicent seated at an event" loading="lazy"></figure></div><section class="skills-section"><h2>Technical skills</h2><p>Technologies and disciplines I have worked with or studied, with varying levels of proficiency.</p><div data-list="skills" class="skills-grid"><p class="content-loading">Loading skills…</p></div></section></section>""", page_name='about')
page('/contact/','Contact',"""<section class="inner"><h1>Let’s start<br><em>a conversation.</em></h1><p class="lead">Based in Uganda. Get in touch about software engineering opportunities, web projects, or collaboration.</p><div class="contact-list"><a href="mailto:muhindovicent27@gmail.com"><span>Email</span><strong>muhindovicent27@gmail.com</strong><span>↗</span></a><a href="tel:+256791604927"><span>Phone</span><strong>+256 791 604927</strong><span>↗</span></a><a href="https://wa.me/256791604927"><span>WhatsApp</span><strong>Start a conversation</strong><span>↗</span></a><a href="https://www.linkedin.com/in/muhindo-vicent-a53542382/"><span>LinkedIn</span><strong>Muhindo Vicent</strong><span>↗</span></a><a href="https://github.com/muhindovicent"><span>GitHub</span><strong>@muhindovicent</strong><span>↗</span></a></div></section>""", page_name='contact')
