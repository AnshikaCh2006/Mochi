import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
function run(name) {
  const result = spawnSync(npm, ['run', name], {
    stdio: 'inherit',
    shell: process.platform === 'win32'
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
run('build');
if (!existsSync('android/app/build.gradle')) run('android:add');
run('android:sync');
run('android:assets');
console.log('\nAndroid project prepared. Run npm run android:open to open it in Android Studio.');
