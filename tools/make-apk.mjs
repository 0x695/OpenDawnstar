// Builds the Android APK with the SDK's own tools (no Gradle, no downloads).
//   node tools/make-apk.mjs          release APK
//   node tools/make-apk.mjs --debug  debuggable APK, for testing
// Needs a JDK (JAVA_HOME) and the Android SDK (ANDROID_HOME, or Android Studio's
// default folder). Signs with the SDK's debug key unless ODS_KEYSTORE,
// ODS_KEY_ALIAS and ODS_KEYSTORE_PASSWORD name another one.
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = join(root, 'android');
const build = join(app, 'build');
const debug = process.argv.includes('--debug');
const exe = process.platform === 'win32' ? '.exe' : '';

const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT ||
  join(process.env.LOCALAPPDATA ?? join(homedir(), 'Android'), 'Android', 'Sdk');
const jdk = (name) => (process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', name + exe) : name);

// The highest-numbered folder, e.g. build-tools/36.0.0 or platforms/android-37.0.
function newest(dir) {
  const names = readdirSync(join(sdk, dir)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (!names.length) throw new Error(`nothing in ${join(sdk, dir)}`);
  return join(sdk, dir, names.at(-1));
}
const tools = newest('build-tools');
const androidJar = join(newest('platforms'), 'android.jar');
const aapt2 = join(tools, 'aapt2' + exe);

const run = (command, args) => execFileSync(command, args, { stdio: 'inherit', cwd: root });

function files(dir, ext) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path, ext);
    return name.endsWith(ext) ? [path] : [];
  });
}

rmSync(build, { recursive: true, force: true });
const assets = join(build, 'assets');
const icons = join(build, 'res', 'mipmap-xxxhdpi');
const classes = join(build, 'classes');
const dex = join(build, 'dex');
for (const dir of [assets, icons, classes, dex]) mkdirSync(dir, { recursive: true });

cpSync(join(app, 'res'), join(build, 'res'), { recursive: true });
run(process.execPath, [join(root, 'tools', 'make-dist.mjs'), join(assets, 'www')]);
copyFileSync(join(root, 'assets', 'img', 'icons', 'icon-192.png'), join(icons, 'ic_launcher.png'));

const compiled = join(build, 'res.zip');
const unaligned = join(build, 'unaligned.apk');
const aligned = join(build, 'aligned.apk');
const apk = join(build, debug ? 'OpenDawnstar-debug.apk' : 'OpenDawnstar.apk');

run(aapt2, ['compile', '--dir', join(build, 'res'), '-o', compiled]);
run(aapt2, ['link', '-o', unaligned, '-I', androidJar, '--manifest', join(app, 'AndroidManifest.xml'),
  compiled, ...(debug ? ['--debug-mode'] : [])]);
run(jdk('javac'), ['--release', '8', '-Xlint:-options', '-classpath', androidJar, '-d', classes,
  ...files(join(app, 'java'), '.java')]);
run(jdk('java'), ['-cp', join(tools, 'lib', 'd8.jar'), 'com.android.tools.r8.D8', '--min-api', '26',
  debug ? '--debug' : '--release', '--lib', androidJar, '--output', dex, ...files(classes, '.class')]);
// The assets go in with jar: aapt2 -A on Windows writes backslashes into their
// paths, and the app then cannot open them.
run(jdk('jar'), ['uf', unaligned, '-C', dex, 'classes.dex', '-C', build, 'assets']);
run(join(tools, 'zipalign' + exe), ['-f', '-p', '4', unaligned, aligned]);

const own = process.env.ODS_KEYSTORE;
const keystore = own || join(homedir(), '.android', 'debug.keystore');
if (!existsSync(keystore)) throw new Error(`no signing key at ${keystore}`);
// The password is passed through the environment so it does not show up in logs.
process.env.ODS_APK_PASS = own ? process.env.ODS_KEYSTORE_PASSWORD ?? '' : 'android';
run(jdk('java'), ['-jar', join(tools, 'lib', 'apksigner.jar'), 'sign', '--ks', keystore,
  '--ks-key-alias', own ? process.env.ODS_KEY_ALIAS ?? 'opendawnstar' : 'androiddebugkey',
  '--ks-pass', 'env:ODS_APK_PASS', '--out', apk, aligned]);
for (const path of [compiled, unaligned, aligned, `${apk}.idsig`]) rmSync(path, { force: true });
console.log(`\n${relative(root, apk)}: ${(statSync(apk).size / 1024 / 1024).toFixed(2)} MB` +
  (own ? '' : ' (signed with the debug key)'));
