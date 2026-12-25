// The files a browser needs, checked against the manifest and the popup.
// `bun run build` copies them to install/ for Load unpacked. `bun run pack` zips them for the Chrome Web Store.
import { copyFile, cp, mkdir, readFile, readdir, rm, stat } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';

const root = join(import.meta.dirname, '..');

/** @param {string} message */
function fail(message) {
  console.error(message);
  process.exit(1);
}

/**
 * @param {string} dir
 * @returns {Promise<string[]>}
 */
async function listFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });

  /** @type {string[]} */
  const files = [];

  for (const entry of entries) {
    const full = join(dir, entry.name);

    if (entry.isDirectory()) {
      const nested = await listFiles(full);

      for (const file of nested) files.push(file);
    } else if (entry.isFile()) {
      files.push(full);
    }
  }

  return files;
}

/**
 * @param {string} absolute
 * @returns {string}
 */
function repoPath(absolute) {
  return relative(root, absolute).split(sep).join('/');
}

/**
 * @param {string[]} files
 * @param {string} relativeDir
 * @param {(name: string) => boolean} keep
 */
async function addTree(files, relativeDir, keep) {
  const found = await listFiles(join(root, relativeDir));

  for (const file of found) {
    const name = repoPath(file).slice(relativeDir.length + 1);

    if (name.endsWith('.md') || !keep(name)) continue;

    files.push(relativeDir + '/' + name);
  }
}

async function includedFiles() {
  /** @type {string[]} */
  const files = ['manifest.json'];

  await addTree(files, 'icons/n6', () => true);
  await addTree(files, 'src', (name) => name.endsWith('.js') || name.endsWith('.css'));
  await addTree(files, 'popup', (name) => {
    if (name.endsWith('.prototype.html')) return false;

    return name.startsWith('assets/') || name.endsWith('.html') || name.endsWith('.js') || name.endsWith('.css');
  });

  return files;
}

/**
 * @param {string[]} paths
 * @param {string[]|undefined} value
 * @param {string} label
 */
function addStringList(paths, value, label) {
  if (value === undefined) return;

  if (!Array.isArray(value)) fail(`manifest.json ${label} must be an array`);

  for (const file of value) {
    if (file === null || file === undefined || file.constructor !== String) {
      fail(`manifest.json ${label} must list strings`);
    }

    paths.push(file);
  }
}

function addIcons(paths, icon, label) {
  if (icon === undefined || icon === null) fail(`manifest.json ${label} is missing`);

  if (icon.constructor === String) {
    paths.push(String(icon));

    return;
  }

  if (icon.constructor !== Object) fail(`manifest.json ${label} must be a file or a size map`);

  const values = Object.values(icon);

  if (values.length === 0) fail(`manifest.json ${label} is empty`);

  for (const file of values) {
    if (file === null || file === undefined || file.constructor !== String) {
      fail(`manifest.json ${label} must list strings`);
    }

    paths.push(String(file));
  }
}

function manifestFiles(manifest) {
  if (manifest === null || manifest === undefined || manifest.constructor !== Object) {
    fail('manifest.json must be a JSON object');
  }

  /** @type {string[]} */
  const paths = [];

  addIcons(paths, manifest.icons, 'icons');
  const scripts = manifest.content_scripts;

  if (!Array.isArray(scripts)) fail('manifest.json content_scripts must be an array');

  for (const script of scripts) {
    if (script === null || script === undefined || script.constructor !== Object) {
      fail('manifest.json content_scripts entries must be objects');
    }

    addStringList(paths, script.js, 'content_scripts js');
    addStringList(paths, script.css, 'content_scripts css');
  }

  const action = manifest.action;

  if (action === null || action === undefined || action.constructor !== Object) {
    fail('manifest.json action must be an object');
  }

  const popup = action.default_popup;

  if (popup === null || popup === undefined || popup.constructor !== String) {
    fail('manifest.json action.default_popup must be a string');
  }

  paths.push(popup);
  addIcons(paths, action.default_icon, 'action.default_icon');

  return paths;
}

/**
 * @param {string} fromFile
 * @param {string} ref
 * @returns {string}
 */
function resolveInside(fromFile, ref) {
  /** @type {string[]} */
  const parts = [];

  for (const part of dirname(fromFile).split('/')) {
    if (part !== '' && part !== '.') parts.push(part);
  }

  for (const part of ref.split('/')) {
    if (part === '' || part === '.') continue;

    if (part === '..') {
      if (parts.length === 0) return '';

      parts.pop();

      continue;
    }

    parts.push(part);
  }

  return parts.join('/');
}

/**
 * @param {string} repoFile
 * @param {Set<string>} packed
 * @param {string} label
 */
async function requirePacked(repoFile, packed, label) {
  if (repoFile === '' || repoFile.startsWith('..')) fail(`${label} resolves outside the repository`);

  try {
    const info = await stat(join(root, repoFile));

    if (!info.isFile()) fail(`${label} is not a file: ${repoFile}`);
  } catch {
    fail(`${label} is missing: ${repoFile}`);
  }

  if (!packed.has(repoFile)) fail(`${label} is not in the zip: ${repoFile}`);
}

/**
 * @param {string} html
 * @param {RegExp} pattern
 * @returns {string[]}
 */
function tagRefs(html, pattern) {
  /** @type {string[]} */
  const refs = [];

  for (const match of html.matchAll(pattern)) {
    const ref = match[1];

    if (ref) refs.push(ref);
  }

  return refs;
}

/**
 * @param {Set<string>} packed
 */
async function validatePopup(packed) {
  const htmlPath = 'popup/popup.html';
  const html = await readFile(join(root, htmlPath), 'utf8');

  for (const ref of tagRefs(html, /<script\b[^>]*\bsrc=["']([^"']+)["']/g)) {
    await requirePacked(resolveInside(htmlPath, ref), packed, `popup/popup.html script ${ref}`);
  }

  for (const ref of tagRefs(html, /<link\b[^>]*\bhref=["']([^"']+)["']/g)) {
    await requirePacked(resolveInside(htmlPath, ref), packed, `popup/popup.html link ${ref}`);
  }

  const popupFiles = await listFiles(join(root, 'popup'));
  const assetPattern = /(?<![A-Za-z0-9_./])(?:\.\.\/icons\/|assets\/)[A-Za-z0-9_./-]+\.[A-Za-z0-9]+/g;

  for (const file of popupFiles) {
    const name = repoPath(file);

    if (!name.endsWith('.html') && !name.endsWith('.js') && !name.endsWith('.css')) continue;

    if (name.endsWith('.prototype.html')) continue;

    const text = await readFile(file, 'utf8');

    for (const match of text.matchAll(assetPattern)) {
      const ref = match[0];

      await requirePacked(resolveInside(name, ref), packed, `${name} references ${ref}`);
    }
  }
}

/** @param {string[]} files */
async function writeInstall(files) {
  const folder = join(root, 'install');

  await rm(folder, { recursive: true, force: true });

  for (const file of files) await cp(join(root, file), join(folder, file));

  console.log(`${files.length} files`);
  console.log('install/');
}

async function main() {
  let parsed;

  try {
    parsed = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'));
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'invalid JSON';

    fail(`Could not read manifest.json: ${detail}`);
  }

  const version = parsed?.version;

  if (version === null || version === undefined || version.constructor !== String || !/^[\w.-]+$/.test(version)) {
    fail('manifest.json version is missing or not safe for a file name');
  }

  const files = await includedFiles();
  const packed = new Set(files);

  for (const file of manifestFiles(parsed)) {
    await requirePacked(file, packed, `manifest.json references ${file}`);
  }

  await validatePopup(packed);

  if (process.argv.includes('--install')) {
    await writeInstall(files);

    return;
  }

  const outDir = join(root, 'dist');
  const zipPath = join(outDir, `yugen-${version}.zip`);

  await mkdir(outDir, { recursive: true });
  await rm(zipPath, { force: true });

  const zip = Bun.spawn(['zip', '-q', '-X', zipPath, ...files], {
    cwd: root,
    stdout: 'pipe',
    stderr: 'pipe'
  });

  const code = await zip.exited;

  if (code !== 0) {
    const stderr = await new Response(zip.stderr).text();

    fail(stderr.trim() || `zip exited ${code}`);
  }

  // The same zip under a name that never changes, for a release's fixed download address (llms.txt).
  await copyFile(zipPath, join(outDir, 'yugen.zip'));

  const info = await stat(zipPath);

  console.log(`${files.length} files`);
  console.log(`${info.size} bytes`);
  console.log(repoPath(zipPath));
}

await main();
