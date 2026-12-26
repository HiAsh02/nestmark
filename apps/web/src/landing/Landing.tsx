import type { MouseEvent, ReactNode } from 'react';
import { Logo } from '../components/Logo';
import './landing.css';

const GITHUB_URL = 'https://github.com/HiAsh02/nestmark';
const BASE_PATH = import.meta.env.BASE_URL.replace(/\/+$/, '');
const HOME_HREF = `${BASE_PATH}/`;
const APP_HREF = `${BASE_PATH}/app`;

interface LandingProps {
  onOpenWorkspace: () => void;
}

interface Feature {
  title: string;
  body: string;
  icon: ReactNode;
  tone: 'green' | 'orange' | 'gold';
}

const FEATURES: Feature[] = [
  {
    title: 'Capture from X without an API key',
    body: 'The extension reads the bookmarks timeline you are already signed in to, scrolls through it patiently, and saves what it finds locally. No developer account, no scraping server.',
    tone: 'green',
    icon: (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3v12m0 0 4.5-4.5M12 15l-4.5-4.5" />
        <path d="M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2" />
      </svg>
    ),
  },
  {
    title: 'Search that answers instantly',
    body: 'Full-text search across post text, authors, folders and tags, with Chinese word segmentation built in. The index lives in a Web Worker, so typing never waits on a server.',
    tone: 'orange',
    icon: (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.2-3.2" />
      </svg>
    ),
  },
  {
    title: 'Folders that survive every sync',
    body: 'File saved posts into folders in one click. Re-importing an archive merges new data and keeps the folders and tags you added locally, so re-syncing never wipes your work.',
    tone: 'gold',
    icon: (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
      </svg>
    ),
  },
  {
    title: 'Yours to take anywhere',
    body: 'Export a versioned JSON archive, a Markdown file for Obsidian, or a CSV for spreadsheets. Re-import the JSON later and nothing is locked behind an account.',
    tone: 'orange',
    icon: (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 4v12m0 0 4.5-4.5M12 16l-4.5-4.5" />
        <path d="M4 19h16" />
      </svg>
    ),
  },
  {
    title: 'Private by architecture',
    body: 'Your archive and search index stay in your browser. Remote images and AI organization are optional and connect to other services.',
    tone: 'green',
    icon: (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3Z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    ),
  },
  {
    title: 'Open source, end to end',
    body: 'The extension, the website and the archive format are MIT-licensed. Audit every permission, self-host the static site, or build your own tools on the shared schema.',
    tone: 'gold',
    icon: (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14" />
      </svg>
    ),
  },
];

const COMPARE_ROWS: Array<[string, string, string, string]> = [
  ['Price', 'Free (folders need Premium)', 'Freemium or subscription', 'Free and open source'],
  ['Account required', 'X account', 'Usually yes', 'No'],
  ['Archive lives in', 'X’s servers', 'Vendor cloud', 'Your browser + your files'],
  ['Full-text search', 'Basic keyword search', 'Varies by plan', 'On-device, instant'],
  ['Video / GIF / image downloads', 'No', 'Often paid or limited', 'Yes, best MP4 + originals'],
  ['Export Markdown / JSON / CSV', 'No', 'Often paid', 'Yes, free'],
  ['Folders', 'Premium', 'Yes', 'Yes'],
  ['Open source', 'No', 'No', 'MIT'],
];

const FAQS: Array<[string, string]> = [
  [
    'Is my bookmark data uploaded anywhere?',
    'Nestmark has no archive server. The extension and website use separate browser databases. Downloads contact X. Remote images contact image hosts if enabled. AI sends selected text, IDs, handles and folder names to your chosen provider.',
  ],
  [
    'Does this use the official X API?',
    'No API key is needed. The extension reads the bookmarks timeline you are already signed in to, which also means X layout changes can affect capture. Fixes ship as open-source updates, and keeping the parser small makes them faster to land.',
  ],
  [
    'How many bookmarks can it handle?',
    'The workspace virtualizes the feed and keeps the search index in a Web Worker, so tens of thousands of bookmarks stay comfortable in a modern browser. Large libraries show indexing progress while the workspace opens.',
  ],
  [
    'Can I download videos, GIFs and images?',
    'Yes. The extension’s Media library resolves each post to the highest-bitrate video/mp4 variant X returns (with audio), original-size images, and the silent MP4 loops X uses for animated GIFs. Files stream directly from X’s CDN through your browser’s download manager. New syncs capture direct media URLs from the signed-in timeline; older posts can be resolved by opening them on X once. Nestmark does not strip watermarks, bypass access controls, or re-encode GIFs into .gif files.',
  ],
  [
    'Is it really free?',
    'Yes. The code is MIT-licensed and the local workflow has no paywall. If optional paid conveniences such as encrypted device sync ever arrive, the local core stays free and open source.',
  ],
  [
    'What about Firefox and Safari?',
    'Chromium browsers (Chrome, Edge, Brave, Arc) are the first target. The extension is built with WXT and includes a Firefox build script, but expect rough edges until it is tested and published.',
  ],
  [
    'How do I delete my data?',
    'Export a backup first. Use “Clear web workspace” on the website and “Clear local library” in the extension to erase each copy separately. “Forget AI settings & key” removes saved AI credentials. Files you downloaded stay on disk.',
  ],
];

const INSTALL_COMMANDS = `git clone ${GITHUB_URL}.git
cd nestmark
npm install
npm run build:extension`;

export default function Landing({ onOpenWorkspace }: LandingProps) {
  const handleAppLink = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    onOpenWorkspace();
  };

  return (
    <div className="landing">
      <nav className="landing-nav" aria-label="Primary">
        <div className="landing-nav__inner">
          <a className="landing-nav__brand" href={HOME_HREF} aria-label="Nestmark home">
            <Logo />
          </a>
          <div className="landing-nav__links">
            <a href="#features">Features</a>
            <a href="#media">Media</a>
            <a href="#how">How it works</a>
            <a href="#compare">Compare</a>
            <a href="#install">Install</a>
            <a href="#faq">FAQ</a>
          </div>
          <div className="landing-nav__actions">
            <a className="nav-github" href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
              GitHub
            </a>
            <a className="btn btn--primary btn--small" href={APP_HREF} onClick={handleAppLink}>
              Open workspace
            </a>
          </div>
        </div>
      </nav>

      <header className="hero">
        <div className="hero__inner">
          <div className="hero__copy">
            <span className="hero__eyebrow">
              <b>Open source</b> · Local-first · MIT
            </span>
            <h1>
              Your X bookmarks,
              <br />
              <em>finally yours.</em>
            </h1>
            <p className="hero__lead">
              Nestmark turns your saved posts into a private, searchable library — captured by a
              lightweight browser extension, organized in your browser, and exported whenever you
              want. No account. No server. No subscription.
            </p>
            <div className="hero__ctas">
              <a className="btn btn--orange" href={APP_HREF} onClick={handleAppLink}>
                Open local workspace
                <span aria-hidden="true">→</span>
              </a>
              <a className="btn btn--ghost-light" href="#install">
                Get the extension
              </a>
            </div>
            <ul className="hero__meta" aria-label="Highlights">
              <li>No sign-up</li>
              <li>No tracking</li>
              <li>Works on-device</li>
              <li>Video &amp; GIF downloads</li>
            </ul>
          </div>

          <div className="hero__visual" aria-hidden="true">
            <div className="hv-window">
              <div className="hv-bar">
                <span className="hv-dots">
                  <i />
                  <i />
                  <i />
                </span>
                <span className="hv-title">Nestmark workspace</span>
                <span className="hv-pill">local · 36 bookmarks</span>
              </div>
              <div className="hv-body">
                <div className="hv-search">
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <circle cx="11" cy="11" r="7" />
                    <path d="m20 20-3.2-3.2" />
                  </svg>
                  <span>design systems</span>
                  <kbd>/</kbd>
                </div>
                <div className="hv-meta">
                  <span>
                    <b>4</b> bookmarks
                  </span>
                  <span>·</span>
                  <span>2 ms</span>
                </div>

                <div className="hv-card">
                  <div className="hv-card__head">
                    <span className="hv-avatar hv-avatar--a">S</span>
                    <div>
                      <strong>Sora Kimura</strong>
                      <span>@sora_design · Dec 12</span>
                    </div>
                    <i className="hv-folder">Design</i>
                  </div>
                  <p>Type scale tip: pick one serif for editorial moments and one sans for dense metadata. Anything more and the page starts arguing with itself.</p>
                </div>

                <div className="hv-card">
                  <div className="hv-card__head">
                    <span className="hv-avatar hv-avatar--b">M</span>
                    <div>
                      <strong>Maya Chen</strong>
                      <span>@mayabuilds · Dec 18</span>
                    </div>
                    <i className="hv-folder">Productivity</i>
                  </div>
                  <p>The best bookmark system is not the one with the most folders. It is the one you actually reopen.</p>
                </div>
              </div>
            </div>
            <div className="hv-float hv-float--top">
              <span className="hv-float__dot" />
              Stored on-device
            </div>
            <div className="hv-float hv-float--bottom">
              <strong>3 formats</strong>
              <span>JSON · MD · CSV</span>
            </div>
          </div>
        </div>
      </header>

      <section className="trust-strip" aria-label="Nestmark in numbers">
        <div className="trust-strip__inner">
          <div>
            <strong>0</strong>
            <span>Nestmark archive servers</span>
          </div>
          <div>
            <strong>100%</strong>
            <span>on-device search</span>
          </div>
          <div>
            <strong>3</strong>
            <span>free export formats</span>
          </div>
          <div>
            <strong>MIT</strong>
            <span>open-source license</span>
          </div>
        </div>
      </section>

      <section className="section" id="features">
        <div className="wrap">
          <div className="section-head">
            <span className="kicker">Why Nestmark</span>
            <h2>Everything you save, finally findable.</h2>
            <p>
              X bookmarks were built for saving, not for rereading. Nestmark gives that pile of
              links a search box, a filing cabinet and an exit door.
            </p>
          </div>
          <div className="feature-grid">
            {FEATURES.map((feature) => (
              <article className="feature-card" key={feature.title}>
                <span className={`feature-icon feature-icon--${feature.tone}`}>{feature.icon}</span>
                <h3>{feature.title}</h3>
                <p>{feature.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section section--media" id="media">
        <div className="wrap media-showcase">
          <div className="media-showcase__copy">
            <span className="kicker">Media downloads</span>
            <h2>Videos, GIFs and originals — straight from X to your disk.</h2>
            <p>
              Your bookmarks are full of clips and images that X makes awkward to keep. Nestmark
              captures the direct media URLs while you sync, then hands them to your browser’s
              download manager.
            </p>
            <ul className="media-points">
              <li>
                <strong>Best-quality MP4, with audio.</strong> Picks the highest-bitrate
                video/mp4 variant X returns, not a silent poster or a separate track.
              </li>
              <li>
                <strong>GIFs saved as loopable MP4.</strong> X stores animated GIFs as silent MP4
                files; Nestmark saves that original, just like Media Harvest and other X downloaders.
              </li>
              <li>
                <strong>Original-size images.</strong> Photos are fetched at <code>name=orig</code>{' '}
                instead of the timeline thumbnail.
              </li>
              <li>
                <strong>No proxy, no re-encoding.</strong> Media streams directly from X’s CDN
                through your browser’s download manager under{' '}
                <code>Downloads/nestmark/&lt;handle&gt;/</code>.
              </li>
            </ul>
          </div>
          <div className="media-showcase__visual" aria-hidden="true">
            <div className="ml-mock">
              <div className="ml-mock__head">
                <span>Media library</span>
                <span className="ml-mock__pill">3 posts with media</span>
              </div>
              <div className="ml-mock__stats">
                <div>
                  <strong>2</strong>
                  <span>videos &amp; GIFs</span>
                </div>
                <div>
                  <strong>3</strong>
                  <span>images</span>
                </div>
                <div>
                  <strong>0</strong>
                  <span>servers</span>
                </div>
              </div>
              <div className="ml-row">
                <span className="ml-check is-on" />
                <span className="ml-thumb ml-thumb--video">VIDEO</span>
                <div>
                  <strong>@devon_ml</strong>
                  <span>Best MP4 · 1080p · with audio</span>
                </div>
                <i className="ml-btn">Download video</i>
              </div>
              <div className="ml-row">
                <span className="ml-check" />
                <span className="ml-thumb ml-thumb--gif">GIF</span>
                <div>
                  <strong>@sora_design</strong>
                  <span>Loop saved as MP4</span>
                </div>
                <i className="ml-btn">Download GIF</i>
              </div>
              <div className="ml-row">
                <span className="ml-check" />
                <span className="ml-thumb ml-thumb--img">IMG</span>
                <div>
                  <strong>@mayabuilds</strong>
                  <span>Original JPG · name=orig</span>
                </div>
                <i className="ml-btn">Download image</i>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="section section--tinted" id="how">
        <div className="wrap">
          <div className="section-head">
            <span className="kicker">How it works</span>
            <h2>From saved to searchable in three steps.</h2>
            <p>
              The extension does one job: capture your bookmarks locally. The website does the
              rest: search, organize and export — entirely inside your browser.
            </p>
          </div>
          <div className="steps-grid">
            <article className="step-card">
              <span className="step-no">01</span>
              <h3>Sync from the bookmarks page</h3>
              <p>
                Open <code>x.com/i/bookmarks</code>, click the Nestmark extension and press Sync.
                It captures posts page by page, deduplicates them and stops when the list stops
                growing.
              </p>
            </article>
            <article className="step-card">
              <span className="step-no">02</span>
              <h3>Export one JSON file</h3>
              <p>
                The extension writes a portable archive to your Downloads folder. Nothing is
                uploaded. The file is yours to keep, move between browsers, or back up forever.
              </p>
            </article>
            <article className="step-card">
              <span className="step-no">03</span>
              <h3>Open the workspace</h3>
              <p>
                Drop the file into the local workspace. Search everything, file posts into
                folders, remove noise, and export to Markdown, CSV or JSON whenever you need it.
              </p>
            </article>
          </div>
          <div className="steps-note">
            <span>Just want to look around first?</span>
            <a href={APP_HREF} onClick={handleAppLink}>
              Load the sample archive in the workspace ↗
            </a>
          </div>
        </div>
      </section>

      <section className="section" id="compare">
        <div className="wrap">
          <div className="section-head">
            <span className="kicker">The honest comparison</span>
            <h2>No lock-in, no subscription, no black box.</h2>
            <p>
              Plenty of tools can search your bookmarks. Nestmark is built around a different
              default: the archive stays yours, and the code is open to inspection.
            </p>
          </div>
          <div className="compare-wrap">
            <table className="compare">
              <thead>
                <tr>
                  <th scope="col" />
                  <th scope="col">X bookmarks (native)</th>
                  <th scope="col">Hosted bookmark tools</th>
                  <th scope="col" className="is-us">
                    Nestmark
                  </th>
                </tr>
              </thead>
              <tbody>
                {COMPARE_ROWS.map(([label, native, hosted, us]) => (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    <td>{native}</td>
                    <td>{hosted}</td>
                    <td className="is-us">{us}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="compare-note">
            Feature descriptions reflect X’s bookmark experience at the time of writing and may
            change as X ships updates. Nestmark is independent and not affiliated with X Corp.
          </p>
        </div>
      </section>

      <section className="section section--tinted" id="install">
        <div className="wrap">
          <div className="section-head">
            <span className="kicker">Get started</span>
            <h2>Two pieces. Zero servers.</h2>
            <p>
              The extension captures from X. The workspace runs as a static site in your browser.
              Build both locally from the open repository, or try the workspace right now with
              the sample archive.
            </p>
          </div>
          <div className="install-grid">
            <article className="install-card">
              <span className="install-tag">01 · Browser extension</span>
              <h3>Chrome and Edge first</h3>
              <p>
                Uses storage, unlimitedStorage, downloads and access to x.com, pbs.twimg.com,
                video.twimg.com and cdn.syndication.twimg.com. Sync scans bookmarks on request.
                Opening Bookmarks or posts may also refresh saved media links.
              </p>
              <pre className="code-block">
                <code>{INSTALL_COMMANDS}</code>
              </pre>
              <ol>
                <li>
                  Open <code>chrome://extensions</code> and switch on <strong>Developer mode</strong>.
                </li>
                <li>
                  Choose <strong>Load unpacked</strong> and select{' '}
                  <code>apps/extension/.output/chrome-mv3</code>.
                </li>
                <li>
                  Open <code>x.com/i/bookmarks</code>, click Nestmark, press <strong>Sync</strong>,
                  then <strong>Export JSON</strong>.
                </li>
              </ol>
              <p className="install-callout">
                <strong>Media ready too:</strong> open <strong>Media library</strong> from the popup
                to download videos, GIFs and original images in one click.
              </p>
              <div className="install-card__links">
                <a className="btn btn--outline btn--small" href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
                  View source on GitHub
                </a>
                <span>Chrome Web Store listing planned · Firefox build experimental</span>
              </div>
            </article>

            <article className="install-card install-card--accent">
              <span className="install-tag">02 · Local workspace</span>
              <h3>Nothing to install. Nothing to sign up for.</h3>
              <p>
                The workspace is a static, client-side app. It stores your library in this
                browser’s IndexedDB and searches it in a Web Worker — no backend, no API keys.
              </p>
              <ul className="check-list">
                <li>Import the JSON exported by the extension, or drop a Nestmark archive file.</li>
                <li>Search text, authors, folders and tags — English and Chinese supported.</li>
                <li>File posts into folders, remove noise, export to Markdown, JSON or CSV.</li>
                <li>Optional AI folder suggestions with your own OpenAI-compatible key — no AI credits to buy.</li>
                <li>Re-import later: existing folders and tags are preserved.</li>
              </ul>
              <div className="install-card__actions">
                <a className="btn btn--primary" href={APP_HREF} onClick={handleAppLink}>
                  Open workspace
                  <span aria-hidden="true">→</span>
                </a>
                <span className="install-hint">Load the built-in 36-bookmark sample in one click.</span>
              </div>
            </article>
          </div>
        </div>
      </section>

      <section className="section" id="faq">
        <div className="wrap">
          <div className="section-head section-head--center">
            <span className="kicker">Questions</span>
            <h2>Things people ask before trying it.</h2>
          </div>
          <div className="faq-list">
            {FAQS.map(([question, answer]) => (
              <details key={question}>
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="cta-band">
        <span className="cta-band__eyebrow">Free · Open source · MIT</span>
        <h2>Start your local library.</h2>
        <p>
          Your saved posts are already yours. Nestmark just helps you find them again.
        </p>
        <div className="cta-band__actions">
          <a className="btn btn--orange" href={APP_HREF} onClick={handleAppLink}>
            Open local workspace
          </a>
          <a className="btn btn--ghost-light" href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
            Star on GitHub
          </a>
        </div>
      </section>

      <footer className="landing-footer">
        <div className="wrap landing-footer__inner">
          <div className="landing-footer__brand">
            <Logo />
            <span>Local-first X bookmark archive.</span>
          </div>
          <div className="landing-footer__links">
            <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
              GitHub
            </a>
            <a href={`${GITHUB_URL}#readme`} target="_blank" rel="noopener noreferrer">
              Documentation
            </a>
            <a href={`${GITHUB_URL}/blob/main/LICENSE`} target="_blank" rel="noopener noreferrer">
              MIT License
            </a>
          </div>
        </div>
        <div className="wrap landing-footer__legal">
          <span>© 2026 Nestmark contributors.</span>
          <span>Independent project. Not affiliated with X Corp. X is a trademark of X Corp.</span>
        </div>
      </footer>
    </div>
  );
}
