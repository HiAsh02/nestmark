import { useState } from 'react';
import { createDemoArchive } from '@nestmark/core';
import { Icon } from '../components/Icon';
import { Logo } from '../components/Logo';
import { BookmarkFeed } from '../workspace/BookmarkFeed';
import './landing.css';

const REPO = 'https://github.com/HiAsh02/nestmark';
const questions = [
  [
    'Where do my bookmarks live?',
    'The extension and the website keep separate libraries in your browser. Nestmark has no account system or archive server. Export a JSON backup before clearing browser data or changing devices.',
  ],
  [
    'Can I use my phone or tablet?',
    'Yes. Transfer your JSON file to the device, open the workspace and import it. You can read, search, organize and export there. Capture and media downloads require the desktop extension.',
  ],
  [
    'Does it save every post and video?',
    'Sync saves what X renders as you scroll. Earlier or unavailable posts may be missing. The archive contains media links. To keep the files, open Media library in the extension and download the photos, videos or GIFs separately. Downloads may use X’s public embed service.',
  ],
  [
    'When does data leave my browser?',
    'Sync runs on X. Opening Bookmarks or a post there can refresh saved media links. Remote images in the workspace are off by default. If you enable them, image hosts receive requests. Optional AI sends post excerpts, handles, IDs and folder details to the provider you choose.',
  ],
  [
    'How do I delete my data?',
    'Use Clear web workspace on this site, Clear local library in the extension and Forget AI settings & key for saved credentials. Files you downloaded remain on disk.',
  ],
];

function SampleLibrary() {
  const [sample] = useState(() => createDemoArchive().items);
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const matches = sample.filter((item) =>
    [item.text, item.author.name, '@' + item.author.handle, item.folder, ...(item.tags ?? [])].some(
      (value) => value?.toLowerCase().includes(term),
    ),
  );
  return (
    <section className="sample" id="sample" aria-labelledby="sample-title">
      <header>
        <div>
          <Icon name="book" size={22} />
          <h2 id="sample-title">Sample library</h2>
        </div>
        <label className="search-field">
          <Icon name="search" />
          <input
            type="search"
            value={query}
            placeholder="Search sample bookmarks"
            aria-label="Search sample bookmarks"
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </header>
      <div className="sample-spread">
        {matches.length ? (
          <BookmarkFeed
            key={query}
            sample
            images={false}
            query={term}
            total={matches.length}
            ids={matches.map((item) => item.id)}
            items={new Map(matches.map((item) => [item.id, item]))}
            heading={
              <strong role="status">
                {matches.length} {matches.length === 1 ? 'bookmark' : 'bookmarks'}
              </strong>
            }
          />
        ) : (
          <div className="no-samples" role="status">
            No sample matches{' '}
            <button className="btn" onClick={() => setQuery('')}>
              Clear search
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

export default function Landing({ onOpenWorkspace }: { onOpenWorkspace: () => void }) {
  return (
    <div className="cover">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <nav aria-label="Main navigation">
        <a href={import.meta.env.BASE_URL} aria-label="Nestmark home">
          <Logo />
        </a>
        <a href="#sample">Try it</a>
        <a href="#how">How it works</a>
        <a href={REPO} target="_blank" rel="noopener noreferrer">
          GitHub <Icon name="external" size={15} />
        </a>
        <a href="#install" className="btn">
          <Icon name="download" size={16} />
          <span>Get extension</span>
        </a>
      </nav>
      <main id="main">
        <section className="cover-art">
          <div>
            <h1>
              A home for your{' '}
              <em>
                X bookmarks<span>.</span>
              </em>
            </h1>
            <p>
              Search, organize and reread saved posts in your browser. Export a copy whenever you
              like.
            </p>
            <button className="btn btn--primary" onClick={onOpenWorkspace}>
              Open workspace <Icon name="arrow" size={20} />
            </button>
            <small>
              <Icon name="lock" size={15} /> Stored locally · No account required
            </small>
          </div>
          <img
            src={import.meta.env.BASE_URL + 'shelf.webp'}
            width="1536"
            height="1024"
            fetchPriority="high"
            alt="An open book with a forest and a river running through its pages"
          />
        </section>
        <SampleLibrary />
        <section className="chapter" id="how">
          <h2>
            From X to
            <br /> your library
          </h2>
          <ol>
            <li id="install">
              <h3>Capture on desktop</h3>
              <p>
                Build the open-source extension and load it in Chrome or Edge. Sign in to X, open
                Bookmarks and choose Sync. Keep the tab on that page until the scan stops.
              </p>
              <a href={REPO + '#readme'}>
                Installation guide <Icon name="external" size={16} />
              </a>
              <details>
                <summary>Build instructions and permissions</summary>
                <pre>
                  git clone {REPO}.git{'\n'}cd nestmark{'\n'}npm ci{'\n'}npm run build:extension
                </pre>
                <p>
                  Enable developer mode in Extensions and load the unpacked folder{' '}
                  <code>apps/extension/.output/chrome-mv3</code>.
                </p>
                <p>
                  The extension uses storage, unlimitedStorage, downloads and access to x.com,
                  pbs.twimg.com, video.twimg.com and cdn.syndication.twimg.com.
                </p>
              </details>
            </li>
            <li>
              <h3>Open your library</h3>
              <p>
                Choose Open workspace in the extension to read your bookmarks immediately.
                To use this website on another device, export a JSON backup and import it here.
              </p>
              <button onClick={onOpenWorkspace}>
                Open workspace <Icon name="arrow" size={16} />
              </button>
            </li>
            <li>
              <h3>Find it again</h3>
              <p>
                Search by phrase, author or tag. File posts into folders yourself or review
                suggestions from your own AI provider. Export a selection as Markdown or CSV, or
                keep a full JSON backup.
              </p>
            </li>
          </ol>
        </section>
        <section className="chapter" id="faq">
          <h2>Questions</h2>
          <div>
            {questions.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <footer>
        <Logo />
        <a href={REPO}>GitHub</a>
        <a href={REPO + '/blob/main/PRIVACY.md'}>Privacy</a>
        <a href={REPO + '/blob/main/LICENSE'}>MIT license</a>
      </footer>
    </div>
  );
}
