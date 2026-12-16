#!/usr/bin/env node
// ESARR build — ESTC is the canonical ExtendScript emission path.
//
//   dist/ESARR.jsx                - bannerless IIFE (COM-eval / $.evalFile safe),
//                                   defines var ESARR (the facade). ESTC build:
//                                   src/index.ts -> ES3-normalized bundle with
//                                   bundle-local esbuild helpers (no host-global
//                                   mutation, no Function.prototype.bind shim).
//   dist/vendor-esarr.js          - production drop-in: facade + installer footer
//                                   (tooling/estc-vendor-footer.js) that gap-fills
//                                   the FULL Array surface (ES3 set + ES5 set +
//                                   ES6+ set + statics) when absent (true polyfill)
//   dist/vendor-esarr-runtime.js  - slim methods-only vendor (per-eval injection),
//                                   same gap-fill footer
//   dist/ESARR-runtime.jsx        - build intermediate (bare bundle, no footer -
//                                   not standalone-loadable)
//   dist/esarr-core.esm.mjs       - ESM bundle of the core for Node harnesses
//   dist/ESARR.accel.jsx          - (--accel) self-extracting single-file bundle:
//                                   espack (ESARRArray.dll payload + the CURRENT
//                                   ESTC-built esb64 runtime + shared ESB64Native
//                                   accelerator) + ESARR facade + espack adapter
//                                   (auto native-gate enable)
//   dist/ESARR.accel.min.jsx      - (--accel) minified via the
//                                   adobe-extendscript-minification skill
//                                   (conservative config, banner preserved)
//   dist/ESARR.manifest.json      - (--accel) espack merge-spec manifest sidecar
//   dist/ESARR.facade.jsx         - (--accel) loader-free facade for espack-merge
//                                   composers
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

var ROOT = dirname(fileURLToPath(import.meta.url));
var DIST = join(ROOT, 'dist');
// ESM entry keeps the modern `with` named export (src/esm-entry.ts); the JSX
// builds use src/index.ts, whose boundary-safe `withMethod` export plus the
// facade-alias footer produce ESARR.with without a reserved export binding.
var ESM_ENTRY = join(ROOT, 'src', 'esm-entry.ts');
var ESTC = join(ROOT, '..', 'extendscript-toolchain', 'bin', 'estc.mjs');
// Composition pins: the CURRENT ESTC-built esb64 runtime (never espack's stale
// vendored copy) and the CURRENT sibling ESB64Native accelerator DLL.
var ESB64_RUNTIME = join(ROOT, '..', 'esb64', 'dist', 'vendor-esb64-runtime.js');
var ESB64_ACCEL = join(ROOT, '..', 'esb64', 'native', 'bin', 'ESB64Native.dll');

function findEsbuild() {
  if (process.env.ESBUILD_PATH && existsSync(process.env.ESBUILD_PATH)) return process.env.ESBUILD_PATH;
  var direct = join(ROOT, 'node_modules', 'esbuild', 'bin', 'esbuild');
  if (existsSync(direct)) return direct;
  var cacheDirs = [
    join(process.env.LOCALAPPDATA || '', 'npm-cache', '_npx'),
    join(process.env.USERPROFILE || '', 'AppData', 'Local', 'npm-cache', '_npx')
  ];
  for (var i = 0; i < cacheDirs.length; i++) {
    try {
      var entries = readdirSync(cacheDirs[i]);
      for (var j = 0; j < entries.length; j++) {
        var p = join(cacheDirs[i], entries[j], 'node_modules', 'esbuild', 'bin', 'esbuild');
        if (existsSync(p)) return p;
      }
    } catch (ignore) {}
  }
  return 'npx esbuild';
}

function esmBuild(entry, outfile) {
  execFileSync(process.execPath, [
    findEsbuild(), entry, '--bundle', '--outfile=' + outfile,
    '--format=esm', '--platform=node', '--target=es2019',
    '--log-level=warning'
  ], { stdio: 'inherit' });
}

function estcBuild(config) {
  execFileSync(process.execPath, [ESTC, 'build', '--config', config], {
    cwd: ROOT,
    stdio: 'inherit'
  });
}

function gitHead() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  } catch (ignore) {
    return '';
  }
}

mkdirSync(DIST, { recursive: true });

// 1. ESM core bundle (Node harnesses import this).
esmBuild(ESM_ENTRY, join(DIST, 'esarr-core.esm.mjs'));

// 2. Canonical ExtendScript facade + vendors. ESTC owns ES3 normalization and
//    keeps esbuild's helper compatibility bundle-local instead of mutating
//    host globals; the gap-fill installer footer is a checked-in source
//    (tooling/estc-vendor-footer.js) applied by the vendor builds.
estcBuild('./extendscript.estc.config.mjs');
estcBuild('./extendscript.vendor.estc.config.mjs');
estcBuild('./extendscript.runtime.estc.config.mjs');
estcBuild('./extendscript.runtime-vendor.estc.config.mjs');

// 3. Accelerated self-extracting bundle (ESARR.accel.jsx): ESPACK v2
//    composition. ESB64 and ESARR are flattened through one persistent ESPAK
//    control plane; ESARRArray.dll is a capability payload and ESB64Native is
//    the shared decoder accelerator. The native gate borrows ESPACK's lib.
//    Requires: ../espack (espack-build.mjs) + ../esb64 (runtime + accel DLL) +
//    native/bin/ESARRArray.dll (npm run native-build). Skips silently when the
//    inputs are absent.
var ACCELERATOR = [
  '',
  '(function () {',
  '  // ESARR espack adapter: ESPAK.load() materializes ESARRArray.dll (natively,',
  '  // via the shared accelerator), then the ExternalObject lane gate enables',
  '  // on the espack-provided lib. Auto-enables on eval; ESARR.useEspack() is',
  '  // the opt-in form (idempotent). ESARR.espack holds the outcome.',
  '  if (typeof ESPAK !== "object" || !ESPAK || typeof ESPAK.load !== "function") return;',
  '  if (typeof ESARR !== "object" || !ESARR || typeof ESARR.enableNativeGate !== "function") return;',
  '  var cached = null;',
  '  function useEspack() {',
  '    // Lane C (merge architecture v1): load by NAME, never load(0) - the',
  '    // merged bundle carries multiple payloads and index 0 is not ESARRArray.',
  '    var l = ESPAK.load("ESARRArray");',
  '    if (!l.ok || l.mode !== "native" || !l.lib) {',
  '      cached = { ok: false, reason: (l && l.error) || "ESPAK load failed" };',
  '      return cached;',
  '    }',
  '    var caps = ESARR.enableNativeGate({ lib: l.lib, dllPath: l.path, owned: false });',
  '    cached = { ok: caps.enabled === true, caps: caps, path: l.path };',
  '    return cached;',
  '  }',
  '  ESARR.useEspack = useEspack;',
  '  ESARR.espack = useEspack();',
  '  var g = null;',
  '  try { if (typeof $ !== "undefined" && $.global) { g = $.global; } } catch (e1) {}',
  '  if (g) {',
  '    g.ESARR = ESARR;',
  '    g.ESPAK = ESPAK;',
  '  }',
  '}());',
  ''
].join('\n');

async function buildAccel() {
  var espackBuild = join(ROOT, '..', 'espack', 'espack-build.mjs');
  var esb64Manifest = join(ROOT, '..', 'esb64', 'dist', 'ESB64.manifest.json');
  var dll = join(ROOT, 'native', 'bin', 'ESARRArray.dll');
  if (!existsSync(espackBuild)) {
    console.log('[esarr-build] accel skipped: espack repo not found at ' + join(ROOT, '..', 'espack'));
    return;
  }
  if (!existsSync(dll)) {
    console.log('[esarr-build] accel skipped: ' + dll + ' missing (run npm run native-build)');
    return;
  }
  if (!existsSync(ESB64_RUNTIME)) {
    console.log('[esarr-build] accel skipped: ESTC-built esb64 runtime not found at ' + ESB64_RUNTIME +
      ' (build ../esb64 first; stale espack vendor runtime must not be used)');
    return;
  }
  if (!existsSync(ESB64_ACCEL)) {
    console.log('[esarr-build] accel skipped: ESB64Native accelerator not found at ' + ESB64_ACCEL +
      ' (build ../esb64 native first)');
    return;
  }
  if (!existsSync(esb64Manifest)) {
    console.log('[esarr-build] accel skipped: ESB64 v2 manifest missing at ' + esb64Manifest);
    return;
  }

  var facadeText = readFileSync(join(DIST, 'ESARR.jsx'), 'utf8');
  var facadeOut = facadeText + '\n' + ACCELERATOR +
    '// ESARR.facade.jsx - loader-free facade + espack adapter (composer appends to a merged bundle; requires ESPAK on $.global)\n';
  writeFileSync(join(DIST, 'ESARR.facade.jsx'), facadeOut);

  var packageInfo = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  var esb64Package = JSON.parse(readFileSync(join(ROOT, '..', 'esb64', 'package.json'), 'utf8'));
  var espackBuildApi = await import(new URL('../espack/espack-build.mjs', import.meta.url).href);
  var espackMergeApi = await import(new URL('../espack/espack-merge.mjs', import.meta.url).href);
  var espackLibraries = await import(new URL('../espack/espack-libraries.mjs', import.meta.url).href);
  var payloadBytes = readFileSync(dll);
  var upstream = JSON.parse(readFileSync(esb64Manifest, 'utf8'));
  if (!upstream.libraries.some(l => l.id === 'esb64' && l.version === esb64Package.version) || !Buffer.from(upstream.accel.b64,'base64').equals(readFileSync(ESB64_ACCEL))) throw new Error('ESB64 dependency identity mismatch');

  var library = espackLibraries.libraryFromFile({
    id: 'esarr',
    version: packageInfo.version,
    global: 'ESARR',
    path: join(DIST, 'ESARR.facade.jsx'),
    requires: [{ id: 'esb64', range: '^' + esb64Package.version }],
    contract: [
      { name: 'forEach', type: 'function' },
      { name: 'install', type: 'function' },
      { name: 'enableNativeGate', type: 'function' }
    ],
    provenance: {
      package: packageInfo.name,
      repository: packageInfo.repository && packageInfo.repository.url,
      commit: gitHead(),
      artifact: 'dist/ESARR.facade.jsx'
    }
  });
  var ownManifest = espackBuildApi.makeManifest({
    bundleName: 'esarr',
    cacheDir: '',
    payloads: [{
      name: 'ESARRArray',
      version: '1',
      len: payloadBytes.length,
      b64: payloadBytes.toString('base64'),
      fileName: 'ESARRArray_v1.dll'
    }],
    accel: null,
    libraries: [library],
    entries: [{ id: 'esarr', range: '=' + packageInfo.version }],
    capabilities: [{
      id: 'esarr.native',
      provider: 'esarr',
      mode: 'optional',
      payloads: ['ESARRArray'],
      accel: null
    }]
  });
  var composed = espackMergeApi.merge({
    manifests: [esb64Manifest, ownManifest],
    out: join(DIST, 'ESARR.accel.jsx'),
    manifestOut: join(DIST, 'ESARR.manifest.json'),
    name: 'esarr',
    entries: [{ id: 'esarr', range: '=' + packageInfo.version }],
    deferB64: true
  });
  var accelOut = composed.text +
    '// ESARR.accel.jsx - ESPACK v2 flattened ESB64 -> ESARR composition with one loader/control plane\n';
  writeFileSync(join(DIST, 'ESARR.accel.jsx'), accelOut);
  console.log('[esarr-build] wrote ' + join(DIST, 'ESARR.accel.jsx') + ' (' + accelOut.length + ' bytes)');
  // Cross-repo COM-tool vendoring is intentionally NOT a build side effect.
  // Run `node esarr-vendor-sync.mjs` explicitly after validation.
  minifyAccel(accelOut);
}

// Minify the accelerated bundle via the adobe-extendscript-minification
// skill's conservative pipeline (UglifyJS + switch repair + directive
// restore + node --check). The espack banner (leading block comment) is
// extracted BEFORE minification and restored after - the conservative
// config strips comments, and the banner identifies the generated artifact.
function minifyAccel(accelOut) {
  var skillDir = join(ROOT, '..', 'agent-skills', 'adobe-extendscript-minification');
  var minifyScript = join(skillDir, 'scripts', 'minify-jsx.py');
  var minifyConfig = join(skillDir, 'configs', 'conservative.json');
  if (!existsSync(minifyScript) || !existsSync(minifyConfig)) {
    console.log('[esarr-build] accel minify skipped: minification skill not found at ' + skillDir);
    return;
  }
  var m = accelOut.match(/^\/\*[\s\S]*?\*\//);
  var banner = m ? m[0] : '';
  var body = m ? accelOut.substring(m[0].length) : accelOut;
  var bodyPath = join(DIST, '.esarr-accel-bundle.body.jsx');
  var minPath = join(DIST, '.esarr-accel-bundle.min.jsx');
  writeFileSync(bodyPath, body, 'utf8');
  execFileSync('python', [minifyScript, '--in', bodyPath, '--config', minifyConfig,
    '--out', minPath], { stdio: 'inherit' });
  var minBody = readFileSync(minPath, 'utf8');
  var minOut = (banner ? banner + '\n' : '') + minBody;
  var minFinal = join(DIST, 'ESARR.accel.min.jsx');
  writeFileSync(minFinal, minOut, 'utf8');
  console.log('[esarr-build] wrote ' + minFinal + ' (' + minOut.length + ' bytes, banner preserved)');
}

if (process.argv.includes('--accel')) {
  await buildAccel();
}

console.log('[esarr-build] wrote ' + join(DIST, 'ESARR.jsx') + ', ' + join(DIST, 'vendor-esarr.js') + ', ' +
  join(DIST, 'vendor-esarr-runtime.js') + ', ' + join(DIST, 'ESARR-runtime.jsx') + ' and ' + join(DIST, 'esarr-core.esm.mjs'));
